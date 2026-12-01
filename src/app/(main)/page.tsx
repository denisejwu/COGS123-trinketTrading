import type { NextSteps } from "@/components/NextStepCard";
import { requireProfile } from "@/lib/auth";
import { isHostAccount } from "@/lib/host";
import { EVENT_SUMMARY_SELECT, sortEvents, type EventSummary } from "@/lib/events";
import { LISTING_CARD_SELECT, type ListingCardData } from "@/lib/listings";
import { createClient } from "@/lib/supabase/server";
import { HomeView, type ActiveSwap, type CommunityFeed, type FeedPost, type TradeMatch } from "./HomeView";

/** How many of your rooms get a feed card on Home. */
const FEED_ROOMS = 3;
/** The practice trader only appears as 1 example suggested trade... */
const PRACTICE_MATCH_EXAMPLES = 1;
/** ..."New in the room" shows real people only. */
const PRACTICE_NEW_ITEM_EXAMPLES = 0;
/** ...while real people's items fill the rest, as people join. */
const MAX_REAL_MATCHES = 6;
const MAX_REAL_NEW_ITEMS = 8;

/**
 * Real people's items first (up to `maxReal`), then a few practice
 * trader items as examples (up to `maxPractice`). As more people join and
 * open their boxes, their items take over these sections.
 */
function realPeopleFirst<T>(
  items: T[],
  isPractice: (item: T) => boolean,
  maxReal: number,
  maxPractice: number,
) {
  const real = items.filter((item) => !isPractice(item)).slice(0, maxReal);
  const practice = items.filter(isPractice).slice(0, maxPractice);
  return [...real, ...practice];
}

/**
 * Home page: your next step, your swaps, what's happening in your
 * communities, and suggested trades. Loads the data, then draws HomeView.
 */
export default async function HomePage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [{ data: memberships }, { data: matchRows }, { data: swapRows }, { data: stepRows }] = await Promise.all([
    supabase
      .from("community_members")
      .select("community:communities ( id, slug, name, cover_path, community_members ( count ) )")
      .eq("user_id", profile.id)
      .order("joined_at", { ascending: false }),
    // Extra rows so there are enough real people's matches to choose from.
    supabase.rpc("get_trade_matches", { p_limit: 24 }),
    // Security rules only return swaps you're part of.
    supabase
      .from("trades")
      .select(
        `id, sender_id, sender_confirmed_at, recipient_confirmed_at,
         sender:profiles!trades_sender_id_fkey ( display_name, avatar_path ),
         recipient:profiles!trades_recipient_id_fkey ( display_name, avatar_path )`,
      )
      .eq("status", "planning")
      .order("created_at", { ascending: false })
      .limit(10),
    // "Your next step" (see 0009_demo_traders.sql).
    supabase.rpc("my_next_steps"),
  ]);

  type CommunityRow = {
    id: string;
    slug: string;
    name: string;
    cover_path: string | null;
    community_members: { count: number }[];
  };
  const communities = (memberships ?? []).map((m) => m.community).filter(Boolean) as unknown as CommunityRow[];
  const feedRooms = communities.slice(0, FEED_ROOMS);
  const feedIds = feedRooms.map((c) => c.id);

  type SwapRow = {
    id: string;
    sender_id: string;
    sender_confirmed_at: string | null;
    recipient_confirmed_at: string | null;
    sender: ActiveSwap["other"];
    recipient: ActiveSwap["other"];
  };
  const activeSwaps: ActiveSwap[] = ((swapRows ?? []) as unknown as SwapRow[]).map((row) => {
    const iAmSender = row.sender_id === profile.id;
    return {
      id: row.id,
      needsMe: !(iAmSender ? row.sender_confirmed_at : row.recipient_confirmed_at),
      other: iAmSender ? row.recipient : row.sender,
    };
  });

  // The feed for your rooms: events, discussion posts and new items.
  // (One query each for all rooms, then split up by room below.)
  const rows = matchRows ?? [];
  const [{ data: eventRows }, { data: postRows }, { data: listingRows }, { data: matchListings }] = await Promise.all([
    feedIds.length
      ? supabase
          .from("events")
          .select(`${EVENT_SUMMARY_SELECT}, community_id`)
          .in("community_id", feedIds)
          .neq("status", "ended")
          .order("starts_at", { ascending: true })
          .limit(30)
      : Promise.resolve({ data: [] }),
    feedIds.length
      ? supabase
          .from("community_posts")
          .select(
            "id, body, created_at, community_id, author:profiles!community_posts_author_id_fkey ( username, display_name, avatar_path )",
          )
          .in("community_id", feedIds)
          .is("parent_id", null)
          .order("created_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [] }),
    feedIds.length
      ? supabase
          .from("listings")
          .select(`${LISTING_CARD_SELECT}, community_id`)
          .in("community_id", feedIds)
          .eq("status", "available")
          .eq("for_trade", true)
          .neq("owner_id", profile.id)
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
    rows.length
      ? supabase
          .from("listings")
          .select(LISTING_CARD_SELECT)
          .in("id", [...new Set(rows.flatMap((r) => [r.my_listing_id, r.their_listing_id]))])
      : Promise.resolve({ data: [] }),
  ]);

  type WithRoom = { community_id: string };
  const events = sortEvents((eventRows ?? []) as unknown as (EventSummary & WithRoom)[]);
  const posts = (postRows ?? []) as unknown as (FeedPost & WithRoom)[];
  const listings = (listingRows ?? []) as unknown as (ListingCardData & WithRoom)[];
  const feeds: CommunityFeed[] = feedRooms.map((room) => ({
    id: room.id,
    slug: room.slug,
    name: room.name,
    coverPath: room.cover_path,
    memberCount: room.community_members[0]?.count ?? 0,
    events: events.filter((e) => e.community_id === room.id).slice(0, 2),
    posts: posts.filter((p) => p.community_id === room.id).slice(0, 2),
    listings: realPeopleFirst(
      listings.filter((l) => l.community_id === room.id),
      (l) => Boolean(l.owner.is_demo),
      MAX_REAL_NEW_ITEMS,
      PRACTICE_NEW_ITEM_EXAMPLES,
    ),
  }));

  const byId = new Map(((matchListings ?? []) as unknown as ListingCardData[]).map((l) => [l.id, l]));
  const allMatches: TradeMatch[] = rows.flatMap((row) => {
    const mine = byId.get(row.my_listing_id);
    const theirs = byId.get(row.their_listing_id);
    if (!mine || !theirs) return [];
    return [{ kind: row.match_kind as TradeMatch["kind"], mine, theirs }];
  });
  const matches = realPeopleFirst(
    allMatches,
    (m) => Boolean(m.theirs.owner.is_demo),
    MAX_REAL_MATCHES,
    PRACTICE_MATCH_EXAMPLES,
  );

  // Haven't opened your starter pack yet? It opens into your newest
  // community, or Blind Boxes if you haven't joined any.
  // (The HOST account runs the session, so it doesn't get one.)
  const isHost = isHostAccount(profile);
  let starterPack: { communityId: string; communityName: string; communitySlug: string } | null = null;
  if (!profile.starter_pack_claimed_at && !isHost) {
    const target =
      communities[0] ??
      (await supabase.from("communities").select("id, slug, name").eq("slug", "blind-boxes").maybeSingle()).data;
    if (target) starterPack = { communityId: target.id, communityName: target.name, communitySlug: target.slug };
  }

  return (
    <HomeView
      starterPack={starterPack}
      hostRoomSlug={isHost ? (communities[0]?.slug ?? "blind-boxes") : null}
      displayName={profile.display_name}
      myLocation={profile.location}
      feeds={feeds}
      otherCommunityCount={Math.max(0, communities.length - FEED_ROOMS)}
      matches={matches}
      activeSwaps={activeSwaps}
      nextSteps={profile.starter_pack_claimed_at ? ((stepRows?.[0] as NextSteps | undefined) ?? null) : null}
    />
  );
}
