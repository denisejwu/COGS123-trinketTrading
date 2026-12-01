/**
 * The practice trader (0009, 0013-0015): ONE fake trader with ONE item, as
 * an example. It never starts anything (no welcome offers, chat replies,
 * reviews, event entries or fake history); it only answers when a real
 * person makes an offer on its item. Plus: experienced-trader stats, the
 * live events (empty), "next step" facts, and members are real people.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createTestDb, createUser, asUser, rpc, swapWithPracticeTrader, type Db } from "./harness";

let db: Db;
let community: string;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
  const { rows } = await db.query<{ id: string }>("select id from public.communities where slug = 'blind-boxes'");
  community = rows[0].id;
});

type Steps = {
  has_pack: boolean;
  answer_offer_id: string | null;
  confirm_trade_id: string | null;
  swaps_done: number;
  real_swaps: number;
  live_event_id: string | null;
  room_slug: string | null;
};

async function steps(user: string) {
  const { rows } = await asUser(db, user, (tx) => tx.query<Steps>("select * from public.my_next_steps()"));
  return rows[0];
}

async function member(name = "Tester") {
  const id = await createUser(db, { display_name: name });
  await db.query("insert into public.community_members (community_id, user_id) values ($1, $2)", [community, id]);
  return id;
}

async function listing(userId: string, title: string, rarity: string, condition = "like_new") {
  return rpc<string>(db, userId, "create_listing", {
    p_community_id: community,
    p_title: title,
    p_description: "",
    p_condition: condition,
    p_rarity: rarity,
    p_size: "",
    p_looking_for: "",
    p_for_trade: true,
    p_image_paths: [`${userId}/${title.replace(/\W/g, "")}.jpg`],
  });
}

/** A fresh practice-trader item with this rarity/condition (for testing how it reacts). */
async function practiceItem(rarity: string, condition = "sealed") {
  const made = await db.query<{ id: string }>(
    "select public._demo_listing((select id from public.profiles where is_demo limit 1), $1, 'common', true) as id",
    [community],
  );
  const id = made.rows[0].id;
  await db.query("update public.listings set rarity = $1, condition = $2 where id = $3", [rarity, condition, id]);
  const { rows } = await db.query<{ id: string; owner_id: string }>("select id, owner_id from public.listings where id = $1", [id]);
  return rows[0];
}

async function messages(offerId: string) {
  const { rows } = await db.query<{ sender_id: string | null; kind: string; body: string }>(
    "select sender_id, kind, body from public.trade_messages where offer_id = $1 order by created_at",
    [offerId],
  );
  return rows;
}

async function visiblePracticeItems() {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.listings l join public.profiles p on p.id = l.owner_id
     where p.is_demo and not l.is_private`,
  );
  return rows[0].n;
}

describe("one fake trader, one fake item", () => {
  it("there is ONE practice trader, Mochi, with exactly ONE item", async () => {
    const { rows } = await db.query<{ username: string; items: number }>(
      `select p.username, (select count(*) from public.listings l where l.owner_id = p.id)::int as items
       from public.profiles p where p.is_demo`,
    );
    expect(rows).toEqual([{ username: "mochi_trades", items: 1 }]);
  });

  it("opening your box creates NO offers and NO notifications (30 people at once)", async () => {
    const people: string[] = [];
    for (let i = 0; i < 30; i++) {
      const id = await createUser(db, { display_name: `Crowd ${i}` });
      await rpc(db, id, "claim_starter_pack", { p_community_id: community });
      people.push(id);
    }
    const offers = await db.query<{ n: number }>(
      "select count(*)::int as n from public.offers where recipient_id = any ($1) or sender_id = any ($1)",
      [people],
    );
    expect(offers.rows[0].n).toBe(0);
    const notes = await db.query<{ n: number }>("select count(*)::int as n from public.notifications where user_id = any ($1)", [
      people,
    ]);
    expect(notes.rows[0].n).toBe(0);

    const s = await steps(people[0]);
    expect(s.has_pack).toBe(true);
    expect(s.answer_offer_id).toBeNull();
    expect(await visiblePracticeItems()).toBe(1);
  });

  it("the live events have only the practice example (Swap Meet + Contest), nobody fake 'going'", async () => {
    const { rows } = await db.query<{ type: string; status: string; examples: number; going: number }>(
      `select e.type::text as type, e.status::text as status,
              (select count(*) from public.event_entries x where x.event_id = e.id)::int as examples,
              (select count(*) from public.event_rsvps x where x.event_id = e.id)::int as going
       from public.events e
       where e.community_id = $1 and e.title in ('Live Swap Meet', 'Live Showcase Contest', 'Mystery Swap')
       order by 1`,
      [community],
    );
    expect(rows).toEqual([
      { type: "mystery_swap", status: "upcoming", examples: 0, going: 0 },
      { type: "showcase_contest", status: "live", examples: 1, going: 0 },
      { type: "swap_meet", status: "live", examples: 1, going: 0 },
    ]);
    // ...and that example IS the practice trader's one item.
    const same = await db.query<{ n: number }>(
      `select count(distinct x.listing_id)::int as n from public.event_entries x
       join public.listings l on l.id = x.listing_id join public.profiles p on p.id = l.owner_id
       where p.is_demo and x.user_id = p.id`,
    );
    expect(same.rows[0].n).toBe(1);
  });

  it("the practice trader isn't a member of any room", async () => {
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from public.community_members m join public.profiles p on p.id = m.user_id where p.is_demo",
    );
    expect(rows[0].n).toBe(0);
  });
});

describe("when a real person offers on the practice item", () => {
  it("a balanced offer is accepted and confirmed quietly, with no review; Mochi still shows ONE item", async () => {
    const me = await member("Trier");
    const { offerId, tradeId, got, gave } = await swapWithPracticeTrader(db, me, community);

    const trade = await db.query<{ status: string }>("select status::text from public.trades where id = $1", [tradeId]);
    expect(trade.rows[0].status).toBe("completed");
    // No chatter: only the person's proposal and system lines.
    expect((await messages(offerId)).filter((m) => m.kind === "text")).toEqual([]);
    const reviews = await db.query<{ n: number }>("select count(*)::int as n from public.reviews where trade_id = $1", [tradeId]);
    expect(reviews.rows[0].n).toBe(0);

    // What Mochi got is now its one visible item; what I got is on my Private shelf.
    expect(await visiblePracticeItems()).toBe(1);
    // The events' example follows it, so the example is always Mochi's.
    const examples = await db.query<{ listing_id: string }>(
      `select distinct x.listing_id from public.event_entries x join public.profiles p on p.id = x.user_id where p.is_demo`,
    );
    expect(examples.rows.map((r) => r.listing_id)).toEqual([gave]);
    const theirs = await db.query<{ is_private: boolean; for_trade: boolean }>(
      "select is_private, for_trade from public.listings where id = $1",
      [gave],
    );
    expect(theirs.rows[0]).toEqual({ is_private: false, for_trade: true });
    const mine = await db.query<{ owner_id: string; is_private: boolean }>("select owner_id, is_private from public.listings where id = $1", [
      got,
    ]);
    expect(mine.rows[0]).toEqual({ owner_id: me, is_private: true });

    const s = await steps(me);
    expect(s.swaps_done).toBe(1);
    expect(s.real_swaps).toBe(0); // that was the practice trader
  });

  it("a lopsided offer gets a counter asking for more of your items", async () => {
    const me = await member();
    const theirs = await practiceItem("rare", "sealed"); // 4 points
    const mine = await listing(me, "Lopsided A", "common", "like_new"); // 0.9 each
    for (const name of ["Lopsided B", "Lopsided C", "Lopsided D"]) await listing(me, name, "common", "like_new");

    const offerId = await rpc<string>(db, me, "start_offer", { p_listing_id: theirs.id, p_listing_ids: [mine] });
    const { rows } = await db.query<{ status: string; proposed_by: string; items: number }>(
      `select o.status::text as status, r.proposed_by,
              (select count(*) from public.offer_items oi where oi.round_id = r.id)::int as items
       from public.offers o join public.offer_rounds r on r.id = o.current_round_id where o.id = $1`,
      [offerId],
    );
    expect(rows[0]).toEqual({ status: "pending", proposed_by: theirs.owner_id, items: 5 });
  });

  it("an offer that can't be balanced is turned down with a short reason", async () => {
    const me = await member();
    const theirs = await practiceItem("secret", "sealed"); // 8 points
    const mine = await listing(me, "Only item", "common", "well_loved"); // 0.5, nothing else to add
    const offerId = await rpc<string>(db, me, "start_offer", { p_listing_id: theirs.id, p_listing_ids: [mine] });
    const offer = await db.query<{ status: string; closed_reason: string }>(
      "select status::text, closed_reason from public.offers where id = $1",
      [offerId],
    );
    expect(offer.rows[0].status).toBe("declined");
    expect(offer.rows[0].closed_reason).toMatch(/too uneven/);
  });

  it("never replies in trade chats or direct messages", async () => {
    const me = await member();
    const theirs = await practiceItem("common", "sealed");
    const mine = await listing(me, "Chatty item", "common", "sealed"); // even, so the chat stays open
    const offerId = await rpc<string>(db, me, "start_offer", { p_listing_id: theirs.id, p_listing_ids: [mine] });
    await asUser(db, me, (tx) =>
      tx.query("insert into public.trade_messages (offer_id, sender_id, body) values ($1, $2, 'Hi!')", [offerId, me]),
    );
    expect((await messages(offerId)).filter((m) => m.sender_id === theirs.owner_id && m.kind === "text")).toEqual([]);

    const thread = await rpc<string>(db, me, "start_direct_chat", { p_other: theirs.owner_id });
    await asUser(db, me, (tx) =>
      tx.query("insert into public.direct_messages (thread_id, sender_id, body) values ($1, $2, 'Hello')", [thread, me]),
    );
    const dms = await db.query<{ sender_id: string }>("select sender_id from public.direct_messages where thread_id = $1", [thread]);
    expect(dms.rows.map((r) => r.sender_id)).toEqual([me]);
  });
});

describe("experienced traders", () => {
  it("get the badge and stats, but no fake trades, reviews or notifications", async () => {
    const me = await member("Expert");
    await db.query("select public._give_trading_history($1, $2)", [me, community]);

    const { rows } = await db.query<{ trader_level: string; trades_completed: number; bio: string }>(
      "select trader_level, trades_completed, bio from public.profiles where id = $1",
      [me],
    );
    expect(rows[0].trader_level).toBe("experienced");
    expect(rows[0].trades_completed).toBeGreaterThanOrEqual(6);
    expect(rows[0].bio).toContain("Experienced");

    const count = async (sql: string) => (await db.query<{ n: number }>(sql, [me])).rows[0].n;
    expect(await count("select count(*)::int as n from public.trades where sender_id = $1 or recipient_id = $1")).toBe(0);
    expect(await count("select count(*)::int as n from public.reviews where reviewee_id = $1")).toBe(0);
    expect(await count("select count(*)::int as n from public.notifications where user_id = $1")).toBe(0);
  });
});

describe("adding the live events to another room", () => {
  it("adds 3 events once, with only the practice example and no new fake items", async () => {
    const me = await createUser(db);
    const { rows } = await db.query<{ id: string }>("select id from public.communities where slug = 'enamel-pins'");
    const pins = rows[0].id;

    await expect(rpc(db, me, "add_demo_activity", { p_community_id: pins })).rejects.toThrow(/Join the community/);
    await db.query("insert into public.community_members (community_id, user_id) values ($1, $2)", [pins, me]);

    const before = await visiblePracticeItems();
    expect(await rpc<number>(db, me, "add_demo_activity", { p_community_id: pins })).toBe(3);
    expect(await rpc<number>(db, me, "add_demo_activity", { p_community_id: pins })).toBe(0);
    expect(await visiblePracticeItems()).toBe(before);

    const ev = await db.query<{ live: number; entries: number }>(
      `select count(*) filter (where status = 'live')::int as live,
              (select count(*) from public.event_entries x join public.events e2 on e2.id = x.event_id where e2.community_id = $1)::int as entries
       from public.events where community_id = $1`,
      [pins],
    );
    expect(ev.rows[0]).toEqual({ live: 2, entries: 2 }); // the example in the Swap Meet and the Contest
    const members = await db.query<{ user_id: string }>("select user_id from public.community_members where community_id = $1", [
      pins,
    ]);
    expect(members.rows.map((r) => r.user_id)).toEqual([me]);
  });

  it("keeps the act-as-someone-else functions away from app users", async () => {
    const me = await createUser(db);
    for (const sql of [
      "select public._accept_offer_as(gen_random_uuid(), gen_random_uuid())",
      "select public._confirm_swap_as(gen_random_uuid(), gen_random_uuid())",
      "select public._give_trading_history(gen_random_uuid(), gen_random_uuid())",
      "select public._reset_practice_items()",
      "select public.seed_demo_history()",
    ]) {
      await expect(asUser(db, me, (tx) => tx.query(sql))).rejects.toThrow(/permission denied/);
    }
  });
});
