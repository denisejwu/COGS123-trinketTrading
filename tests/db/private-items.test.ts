/**
 * Private items (0012): what you get in a swap goes to your Private shelf
 * first, and you choose "Up for trade" or "Showcase" from there.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createTestDb, createUser, asUser, rpc, type Db } from "./harness";

let db: Db;
let community: string;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
  const { rows } = await db.query<{ id: string }>("select id from public.communities where slug = 'blind-boxes'");
  community = rows[0].id;
});

/** Opens a pack, accepts the welcome offer and confirms: one finished swap. */
async function swapWithPracticeTrader(name: string) {
  const me = await createUser(db, { display_name: name });
  await rpc(db, me, "claim_starter_pack", { p_community_id: community });
  const { rows } = await db.query<{ id: string; sender_id: string }>(
    "select id, sender_id from public.offers where recipient_id = $1 and status = 'pending'",
    [me],
  );
  const tradeId = await rpc<string>(db, me, "accept_offer", { p_offer_id: rows[0].id });
  await rpc(db, me, "confirm_swap", { p_trade_id: tradeId });
  const moved = await db.query<{ listing_id: string; to_user: string }>(
    "select listing_id, to_user from public.listing_transfers where trade_id = $1",
    [tradeId],
  );
  const got = moved.rows.find((r) => r.to_user === me)!.listing_id;
  const gave = moved.rows.find((r) => r.to_user !== me)!.listing_id;
  return { me, bot: rows[0].sender_id, got, gave };
}

async function canSee(userId: string, listingId: string) {
  const { rows } = await asUser(db, userId, (tx) =>
    tx.query("select id from public.listings where id = $1", [listingId]),
  );
  return rows.length === 1;
}

describe("private items", () => {
  it("land on your Private shelf after a swap; practice traders re-list theirs", async () => {
    const { me, got, gave } = await swapWithPracticeTrader("Swapper");
    const stranger = await createUser(db);

    const mine = await db.query<{ is_private: boolean; for_trade: boolean }>(
      "select is_private, for_trade from public.listings where id = $1",
      [got],
    );
    expect(mine.rows[0]).toEqual({ is_private: true, for_trade: false });
    expect(await canSee(me, got)).toBe(true);
    expect(await canSee(stranger, got)).toBe(false);

    // What the practice trader got is public and up for trade again.
    const theirs = await db.query<{ is_private: boolean; for_trade: boolean }>(
      "select is_private, for_trade from public.listings where id = $1",
      [gave],
    );
    expect(theirs.rows[0]).toEqual({ is_private: false, for_trade: true });
  });

  it("the people in the trade can still see the deal", async () => {
    const { bot, got } = await swapWithPracticeTrader("Dealer");
    expect(await canSee(bot, got)).toBe(true);
  });

  it("the owner (only) moves items between private, trade and showcase", async () => {
    const { me, got } = await swapWithPracticeTrader("Organiser");
    const stranger = await createUser(db);

    await expect(rpc(db, stranger, "set_listing_visibility", { p_listing_id: got, p_mode: "trade" })).rejects.toThrow(
      /Only the owner/,
    );

    await rpc(db, me, "set_listing_visibility", { p_listing_id: got, p_mode: "trade" });
    let row = await db.query<{ is_private: boolean; for_trade: boolean }>(
      "select is_private, for_trade from public.listings where id = $1",
      [got],
    );
    expect(row.rows[0]).toEqual({ is_private: false, for_trade: true });
    expect(await canSee(stranger, got)).toBe(true);

    await rpc(db, me, "set_listing_visibility", { p_listing_id: got, p_mode: "showcase" });
    row = await db.query("select is_private, for_trade from public.listings where id = $1", [got]);
    expect(row.rows[0]).toEqual({ is_private: false, for_trade: false });

    await rpc(db, me, "set_listing_visibility", { p_listing_id: got, p_mode: "private" });
    expect(await canSee(stranger, got)).toBe(false);
  });

  it("no message still mentions the old swap room", async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosrc like '%swap room%'`,
    );
    expect(rows[0].n).toBe(0);
  });
});
