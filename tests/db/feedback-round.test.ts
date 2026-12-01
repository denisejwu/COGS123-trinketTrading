/**
 * Feedback round (0010, 0011): Tradity rename, the HOST account, in-person
 * trade quests, real-people-first matches and "swaps like this".
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createTestDb, createUser, asUser, rpc, type Db } from "./harness";

let db: Db;
let blindBoxes: string;
let pins: string;
let plushies: string;

beforeAll(async () => {
  db = await createTestDb({ seed: true });
  const { rows } = await db.query<{ id: string; slug: string }>("select id, slug from public.communities");
  const bySlug = Object.fromEntries(rows.map((r) => [r.slug, r.id]));
  blindBoxes = bySlug["blind-boxes"];
  pins = bySlug["enamel-pins"];
  plushies = bySlug["plushies"];
});

async function memberOf(community: string, name = "Tester", location?: string) {
  const id = await createUser(db, { display_name: name, location });
  await db.query("insert into public.community_members (community_id, user_id) values ($1, $2)", [community, id]);
  return id;
}

async function listing(userId: string, community: string, title: string, lookingFor = "") {
  return rpc<string>(db, userId, "create_listing", {
    p_community_id: community,
    p_title: title,
    p_description: "",
    p_condition: "like_new",
    p_rarity: "common",
    p_size: "",
    p_looking_for: lookingFor,
    p_for_trade: true,
    p_image_paths: [`${userId}/${title.replace(/\W/g, "")}.jpg`],
  });
}

async function liveSwapMeet(community: string, title: string) {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.events (community_id, type, title, starts_at, status)
     values ($1, 'swap_meet', $2, now(), 'live') returning id`,
    [community, title],
  );
  return rows[0].id;
}

async function ownerOf(listingId: string) {
  const { rows } = await db.query<{ owner_id: string; is_demo: boolean }>(
    "select l.owner_id, p.is_demo from public.listings l join public.profiles p on p.id = l.owner_id where l.id = $1",
    [listingId],
  );
  return rows[0];
}

describe("Tradity rename", () => {
  it("leaves no 'PopSwap' in database functions, new bios or welcome offers", async () => {
    const fns = await db.query<{ n: number }>(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosrc like '%PopSwap%'`,
    );
    expect(fns.rows[0].n).toBe(0);

    const me = await createUser(db, { display_name: "Newbie" });
    const bio = await db.query<{ bio: string }>("select bio from public.profiles where id = $1", [me]);
    expect(bio.rows[0].bio).toContain("Tradity");

    await rpc(db, me, "claim_starter_pack", { p_community_id: blindBoxes });
    const welcome = await db.query<{ body: string }>(
      `select m.body from public.trade_messages m join public.offers o on o.id = m.offer_id
       where o.recipient_id = $1 and o.status = 'pending' and m.kind = 'proposal'`,
      [me],
    );
    expect(welcome.rows[0].body).toContain("welcome to Tradity");
  });
});

describe("the HOST account (0011)", () => {
  it("only HOST with no school can run the starter events", async () => {
    const host = await memberOf(blindBoxes, "HOST");
    const fakeHost = await memberOf(blindBoxes, "HOST", "UC San Diego"); // has a school, so not the host
    const lower = await memberOf(blindBoxes, "host"); // must be capital letters
    const guest = await memberOf(blindBoxes, "Guest");
    const { rows } = await db.query<{ id: string }>(
      "select id from public.events where community_id = $1 and title = 'Meet & Trade Party'",
      [blindBoxes],
    );
    const eventId = rows[0].id;

    for (const someone of [fakeHost, lower, guest]) {
      expect(await rpc<boolean>(db, someone, "can_host_event", { p_event_id: eventId })).toBe(false);
      await expect(rpc(db, someone, "set_event_status", { p_event_id: eventId, p_status: "live" })).rejects.toThrow(
        /Only the host/,
      );
    }
    expect(await rpc<boolean>(db, host, "is_host_account")).toBe(true);
    expect(await rpc<boolean>(db, host, "can_host_event", { p_event_id: eventId })).toBe(true);

    await rpc(db, host, "set_event_status", { p_event_id: eventId, p_status: "live" });
    await rpc(db, host, "set_event_status", { p_event_id: eventId, p_status: "ended" });
    const ev = await db.query<{ status: string }>("select status::text from public.events where id = $1", [eventId]);
    expect(ev.rows[0].status).toBe("ended");
  });

  it("still lets people run events they created", async () => {
    const maker = await memberOf(blindBoxes, "Maker");
    const { rows } = await asUser(db, maker, (tx) =>
      tx.query<{ id: string }>(
        `insert into public.events (community_id, created_by, type, title, starts_at)
         values ($1, $2, 'swap_meet', 'My own meetup', now()) returning id`,
        [blindBoxes, maker],
      ),
    );
    expect(await rpc<boolean>(db, maker, "can_host_event", { p_event_id: rows[0].id })).toBe(true);
  });
});

describe("trade quests (in-person trading)", () => {
  it("send you to a real person in the room, never a practice trader", async () => {
    // Practice traders also have items in this room.
    await db.query("select public.add_demo_activity($1)", [pins]);
    const eventId = await liveSwapMeet(pins, "Quest test");
    const ava = await memberOf(pins, "Ava");
    const ben = await memberOf(pins, "Ben");
    const cat = await memberOf(pins, "Cat");
    const avaItem = await listing(ava, pins, "Ava's Frog pin");
    const benItem = await listing(ben, pins, "Ben's Bunny pin");

    const catQuest = await rpc<string>(db, cat, "get_trade_quest", { p_event_id: eventId });
    expect([avaItem, benItem]).toContain(catQuest);
    expect((await ownerOf(catQuest)).is_demo).toBe(false);
    // Asking again gives the same quest.
    expect(await rpc<string>(db, cat, "get_trade_quest", { p_event_id: eventId })).toBe(catQuest);

    // Ava's only option is Ben (the other real person with an item).
    expect(await rpc<string>(db, ava, "get_trade_quest", { p_event_id: eventId })).toBe(benItem);

    // Getting a quest counts as going.
    const going = await db.query<{ n: number }>(
      "select count(*)::int as n from public.event_rsvps where event_id = $1 and user_id = $2",
      [eventId, cat],
    );
    expect(going.rows[0].n).toBe(1);

    // Everyone in the room can see who's hunting whose item.
    const visible = await asUser(db, ben, (tx) =>
      tx.query<{ user_id: string }>("select user_id from public.event_quests where event_id = $1", [eventId]),
    );
    expect(visible.rows.map((r) => r.user_id).sort()).toEqual([ava, cat].sort());
  });

  it("are only handed out at a live swap meet, and wait for other people", async () => {
    const solo = await memberOf(plushies, "Solo");
    await listing(solo, plushies, "Solo's plush");
    const eventId = await liveSwapMeet(plushies, "Lonely meet");
    expect(await rpc<string | null>(db, solo, "get_trade_quest", { p_event_id: eventId })).toBeNull();

    await db.query("update public.events set status = 'upcoming' where id = $1", [eventId]);
    await expect(rpc(db, solo, "get_trade_quest", { p_event_id: eventId })).rejects.toThrow(/live/);
  });
});

describe("trade matches", () => {
  it("show real people (and people near you) before practice traders, one card per item", async () => {
    const me = await memberOf(blindBoxes, "Matcher", "UC San Diego");
    await listing(me, blindBoxes, "My spare keychain", "Frog");
    await listing(me, blindBoxes, "My other spare", "Frog");
    const far = await memberOf(blindBoxes, "Far", "Somewhere else");
    const near = await memberOf(blindBoxes, "Near", "uc san diego");
    const farFrog = await listing(far, blindBoxes, "Rainbow Frog keychain");
    const nearFrog = await listing(near, blindBoxes, "Lucky Frog keychain");

    const { rows } = await asUser(db, me, (tx) =>
      tx.query<{ their_listing_id: string }>("select * from public.get_trade_matches(50)"),
    );
    const ids = rows.map((r) => r.their_listing_id);
    expect(ids[0]).toBe(nearFrog); // same location comes first
    expect(new Set(ids).size).toBe(ids.length); // one card per item
    // Every real person's item comes before any practice trader's.
    const demo: boolean[] = [];
    for (const id of ids) demo.push((await ownerOf(id)).is_demo);
    expect(demo.indexOf(true)).toBeGreaterThan(ids.indexOf(farFrog));
    expect(demo.slice(demo.indexOf(true)).every(Boolean)).toBe(true);
  });
});

describe("swaps like this", () => {
  it("finds finished trades that included the same item first", async () => {
    const me = await createUser(db);
    await rpc(db, me, "claim_starter_pack", { p_community_id: blindBoxes });
    const welcome = await db.query<{ id: string }>(
      "select id from public.offers where recipient_id = $1 and status = 'pending'",
      [me],
    );
    const tradeId = await rpc<string>(db, me, "accept_offer", { p_offer_id: welcome.rows[0].id });
    await rpc(db, me, "confirm_swap", { p_trade_id: tradeId });
    const { rows } = await db.query<{ listing_id: string; trade_id: string }>(
      "select listing_id, trade_id from public.listing_transfers where trade_id = $1 limit 1",
      [tradeId],
    );
    const { rows: swaps } = await asUser(db, me, (tx) =>
      tx.query<{ trade_id: string }>("select * from public.swaps_like($1, 4)", [rows[0].listing_id]),
    );
    expect(swaps.length).toBeGreaterThan(0);
    expect(swaps.map((s) => s.trade_id)).toContain(rows[0].trade_id);
  });
});
