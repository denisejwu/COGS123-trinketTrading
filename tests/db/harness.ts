/**
 * Test harness: spins up an in-memory Postgres (PGlite), loads a small
 * Supabase imitation, then runs every file in supabase/migrations in order.
 *
 * That means the tests exercise the exact same SQL you run on Supabase,
 * including Row Level Security, without needing Docker, network or keys.
 */
import { PGlite, type Transaction } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const migrationsDir = join(root, "supabase", "migrations");

export type Db = PGlite;

/** Create a fresh database with the shim + all migrations applied. */
export async function createTestDb(options: { seed?: boolean } = {}): Promise<Db> {
  const db = new PGlite();
  await db.exec(readFileSync(join(__dirname, "supabase-shim.sql"), "utf8"));

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(migrationsDir, file), "utf8"));
    } catch (error) {
      throw new Error(`Migration ${file} failed: ${(error as Error).message}`);
    }
  }

  if (options.seed) {
    await db.exec(readFileSync(join(root, "supabase", "seed.sql"), "utf8"));
  }
  return db;
}

let counter = 0;

/** Sign up a fake user (like Supabase Auth would) and return their id. */
export async function createUser(
  db: Db,
  meta: { username?: string; display_name?: string; location?: string } = {},
): Promise<string> {
  counter += 1;
  const username = meta.username ?? `tester${counter}`;
  const result = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data)
     values ($1, $2) returning id`,
    [`${username}@example.com`, JSON.stringify({ username, display_name: meta.display_name ?? username })],
  );
  const id = result.rows[0].id;
  if (meta.location) {
    await db.query(`update public.profiles set location = $1 where id = $2`, [meta.location, id]);
  }
  return id;
}

/**
 * Run some queries *as a logged-in user*, exactly like a request from the
 * app would: role = authenticated, auth.uid() = userId, RLS enforced.
 * Everything runs in a transaction that is rolled back if it throws.
 */
export async function asUser<T>(
  db: Db,
  userId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role authenticated");
    await tx.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    return fn(tx);
  });
}

/** Call a Postgres function (RPC) as a user, e.g. rpc(db, alice, 'accept_offer', { p_offer_id }). */
export async function rpc<T = unknown>(
  db: Db,
  userId: string,
  fnName: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const names = Object.keys(args);
  const params = names.map((name, i) => `${name} => $${i + 1}`).join(", ");
  return asUser(db, userId, async (tx) => {
    const result = await tx.query<{ result: T }>(
      `select public.${fnName}(${params}) as result`,
      names.map((n) => args[n]),
    );
    return result.rows[0]?.result as T;
  });
}

/**
 * A finished swap between a person and the practice trader. The PERSON
 * starts it (the practice trader never does): they offer one of their items
 * for the practice trader's one item, made even so it gets accepted. Opens
 * a starter pack first if the person has nothing to trade.
 */
export async function swapWithPracticeTrader(db: Db, userId: string, communityId: string) {
  const mineSql = `select id, rarity::text as rarity, condition::text as condition from public.listings
                   where owner_id = $1 and for_trade and status = 'available' order by created_at limit 1`;
  let mine = (await db.query<{ id: string; rarity: string; condition: string }>(mineSql, [userId])).rows[0];
  if (!mine) {
    await rpc(db, userId, "claim_starter_pack", { p_community_id: communityId });
    mine = (await db.query<{ id: string; rarity: string; condition: string }>(mineSql, [userId])).rows[0];
  }
  const bot = (
    await db.query<{ id: string; owner_id: string }>(
      `select l.id, l.owner_id from public.listings l join public.profiles p on p.id = l.owner_id
       where p.is_demo and l.status = 'available' and l.for_trade and not l.is_private
       order by l.created_at desc limit 1`,
    )
  ).rows[0];
  // Make it an even swap so the practice trader accepts it.
  await db.query(
    "update public.listings set rarity = $1::public.listing_rarity, condition = $2::public.listing_condition where id = $3",
    [mine.rarity, mine.condition, bot.id],
  );
  const offerId = await rpc<string>(db, userId, "start_offer", { p_listing_id: bot.id, p_listing_ids: [mine.id] });
  const tradeId = (await db.query<{ id: string }>("select id from public.trades where offer_id = $1", [offerId])).rows[0].id;
  await rpc(db, userId, "confirm_swap", { p_trade_id: tradeId });
  return { offerId, tradeId, bot: bot.owner_id, got: bot.id, gave: mine.id };
}
