/**
 * supabase/reset-prototype.sql: the clean slate before a class session.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { createTestDb, createUser, asUser, rpc } from "./harness";

describe("reset-prototype.sql", () => {
  it("removes every real person and their stuff, and keeps the practice world ready", async () => {
    const db = await createTestDb({ seed: true });
    const { rows } = await db.query<{ id: string }>("select id from public.communities where slug = 'blind-boxes'");
    const bb = rows[0].id;

    // A busy session: packs, a finished swap, chat, an event and a community.
    const a = await createUser(db, { display_name: "Ava" });
    const b = await createUser(db, { display_name: "Ben" });
    await rpc(db, a, "claim_starter_pack", { p_community_id: bb });
    await rpc(db, b, "claim_starter_pack", { p_community_id: bb });
    const welcome = await db.query<{ id: string }>(
      "select id from public.offers where recipient_id = $1 and status = 'pending'",
      [a],
    );
    const tradeId = await rpc<string>(db, a, "accept_offer", { p_offer_id: welcome.rows[0].id });
    await rpc(db, a, "confirm_swap", { p_trade_id: tradeId });
    await asUser(db, a, (tx) =>
      tx.query("insert into public.room_messages (community_id, sender_id, body) values ($1, $2, 'hi all')", [bb, a]),
    );
    await asUser(db, b, (tx) =>
      tx.query(
        `insert into public.events (community_id, created_by, type, title, starts_at) values ($1, $2, 'swap_meet', 'Ben''s meetup', now())`,
        [bb, b],
      ),
    );
    await rpc(db, b, "create_community", { p_name: "Ben's Pins", p_description: "Pins!" }).catch(() => {});
    await db.query("update public.events set status = 'live' where title = 'Meet & Trade Party'");

    // Like the live site: real people with OPEN offers on each other's items
    // (deleting one person's items closes the other's offers).
    const [aItem] = await db
      .query<{ id: string }>("select id from public.listings where owner_id = $1 and for_trade and status = 'available' limit 1", [a])
      .then((r) => r.rows.map((x) => x.id));
    const [bItem] = await db
      .query<{ id: string }>("select id from public.listings where owner_id = $1 and for_trade and status = 'available' limit 1", [b])
      .then((r) => r.rows.map((x) => x.id));
    await rpc(db, a, "start_offer", { p_listing_id: bItem, p_listing_ids: [aItem] });
    await rpc(db, b, "start_offer", { p_listing_id: aItem, p_listing_ids: [bItem] });
    // ...and a finished swap between two real people.
    const c = await createUser(db, { display_name: "Cat" });
    await rpc(db, c, "claim_starter_pack", { p_community_id: bb });
    const [cItem] = await db
      .query<{ id: string }>("select id from public.listings where owner_id = $1 and for_trade and status = 'available' limit 1", [c])
      .then((r) => r.rows.map((x) => x.id));
    const realOffer = await rpc<string>(db, c, "start_offer", { p_listing_id: aItem, p_listing_ids: [cItem] });
    const realTrade = await rpc<string>(db, a, "accept_offer", { p_offer_id: realOffer });
    await rpc(db, a, "confirm_swap", { p_trade_id: realTrade });
    await rpc(db, c, "confirm_swap", { p_trade_id: realTrade });

    await db.exec(readFileSync("supabase/reset-prototype.sql", "utf8"));

    const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
    expect(await count("select count(*)::int as n from public.profiles where not is_demo")).toBe(0);
    expect(await count("select count(*)::int as n from auth.users")).toBe(0);
    expect(await count("select count(*)::int as n from public.room_messages")).toBe(0);
    expect(await count("select count(*)::int as n from public.notifications")).toBe(0);
    expect(
      await count(
        `select count(*)::int as n from public.offers o
         where not public.is_demo(o.sender_id) or not public.is_demo(o.recipient_id)`,
      ),
    ).toBe(0);
    expect(await count("select count(*)::int as n from public.events where title = 'Ben''s meetup'")).toBe(0);
    expect(await count("select count(*)::int as n from public.communities where created_by is not null")).toBe(0);
    expect(await count("select count(*)::int as n from public.communities")).toBe(6);

    // The practice world is ready: example trades, items, fresh events.
    expect(await count("select count(*)::int as n from public.profiles where is_demo")).toBe(10);
    expect(await count("select count(*)::int as n from public.trades where status = 'completed'")).toBeGreaterThanOrEqual(12);
    expect(
      await count(
        `select count(*)::int as n from public.profiles p where p.is_demo and (select count(*) from public.listings l
           where l.owner_id = p.id and l.status = 'available' and l.for_trade) < 5`,
      ),
    ).toBe(0);
    const events = await db.query<{ title: string; status: string }>(
      `select title, status::text from public.events
       where title in ('Live Swap Meet', 'Live Showcase Contest', 'Mystery Swap', 'Meet & Trade Party') order by title`,
    );
    expect(events.rows).toEqual([
      { title: "Live Showcase Contest", status: "live" },
      { title: "Live Swap Meet", status: "live" },
      { title: "Meet & Trade Party", status: "upcoming" },
      { title: "Mystery Swap", status: "upcoming" },
    ]);
  });
});
