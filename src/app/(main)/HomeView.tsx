import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Crown, MapPin, MessageSquare, QrCode, Sparkles, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { NextStepCard, type NextSteps } from "@/components/NextStepCard";
import { StarterPackCard } from "@/components/StarterPackCard";
import { CommunityCover } from "@/components/communities/CommunityCover";
import { ListingCard } from "@/components/listings/ListingCard";
import { ListingTile } from "@/components/listings/ListingTile";
import { EmptyState } from "@/components/ui/EmptyState";
import { buttonClasses } from "@/components/ui/button";
import { EVENT_TYPES } from "@/lib/event-types";
import type { EventSummary } from "@/lib/events";
import { plural, timeAgo } from "@/lib/format";
import { coverPhoto, type ListingCardData } from "@/lib/listings";
import { publicImageUrl } from "@/lib/storage";

/** A swap that's been agreed but not yet confirmed by both people. */
export type ActiveSwap = {
  id: string;
  needsMe: boolean;
  other: { display_name: string; avatar_path: string | null };
};

/** A suggested trade, found from "Looking for" notes. */
export type TradeMatch = {
  kind: "perfect" | "they_have" | "you_have";
  mine: ListingCardData;
  theirs: ListingCardData;
};

export type FeedPost = {
  id: string;
  body: string;
  created_at: string;
  author: { username: string; display_name: string; avatar_path: string | null };
};

/** What's happening in one of your rooms. */
export type CommunityFeed = {
  id: string;
  slug: string;
  name: string;
  coverPath: string | null;
  memberCount: number;
  events: EventSummary[];
  posts: FeedPost[];
  listings: ListingCardData[];
};

function sameLocation(a: string | null | undefined, b: string | null | undefined) {
  return Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());
}

/**
 * What the home page looks like: your next step, your swaps, a feed for
 * each of your communities, and suggested trades.
 */
export function HomeView({
  displayName,
  myLocation,
  feeds,
  otherCommunityCount,
  matches,
  activeSwaps,
  starterPack,
  nextSteps,
  hostRoomSlug,
}: {
  displayName: string;
  myLocation: string | null;
  feeds: CommunityFeed[];
  /** Rooms you're in that don't get a feed card. */
  otherCommunityCount: number;
  matches: TradeMatch[];
  activeSwaps: ActiveSwap[];
  /** Set when you haven't opened your starter pack yet. */
  starterPack?: { communityId: string; communityName: string; communitySlug: string } | null;
  /** The guide card (once your pack is open). */
  nextSteps?: NextSteps | null;
  /** Set for the HOST account: the room whose QR screen it runs. */
  hostRoomSlug?: string | null;
}) {
  return (
    <div className="space-y-10">
      <h1 className="text-2xl font-extrabold md:text-3xl">Hi, {displayName}!</h1>

      {starterPack && (
        <StarterPackCard
          communityId={starterPack.communityId}
          communityName={starterPack.communityName}
          communitySlug={starterPack.communitySlug}
        />
      )}

      {hostRoomSlug && (
        <section className="flex flex-col gap-4 rounded-3xl border-2 border-[#f5b301] bg-[#fff8e6] p-5 sm:flex-row sm:items-center">
          <Crown aria-hidden="true" size={36} className="shrink-0 text-[#8a5a00]" />
          <div className="flex-1 space-y-1">
            <h2 className="text-xl font-extrabold">You&apos;re the HOST</h2>
            <p className="text-sm text-navy">
              You can start and end every event. Put the QR screen on the projector: it has the join code and a
              Start / End button for each event.
            </p>
          </div>
          <Link href={`/c/${hostRoomSlug}/present`} className={buttonClasses("primary", "shrink-0")}>
            <QrCode aria-hidden="true" size={18} />
            Open the QR screen
          </Link>
        </section>
      )}

      {nextSteps && <NextStepCard steps={nextSteps} />}

      {activeSwaps.length > 0 && (
        <section aria-labelledby="your-swaps" className="space-y-3">
          <h2 id="your-swaps" className="text-lg font-extrabold">
            Your swaps
          </h2>
          <ul className="space-y-2">
            {activeSwaps.map((swap) => (
              <li key={swap.id}>
                <Link
                  href={`/trades/${swap.id}`}
                  className="flex items-center gap-3 rounded-3xl border border-accent bg-card p-4 hover:shadow-md"
                >
                  <Avatar path={swap.other.avatar_path} name={swap.other.display_name} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold">Swap with {swap.other.display_name}</span>
                    <span className="block text-xs text-muted">
                      {swap.needsMe ? "Waiting for you to confirm" : "Waiting for them to confirm"}
                    </span>
                  </span>
                  <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-white">Open</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---------- Your communities ---------- */}
      <section aria-labelledby="my-communities" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="my-communities" className="flex items-center gap-1.5 text-lg font-extrabold">
            <Users aria-hidden="true" size={20} className="text-accent" />
            Your communities
          </h2>
          <Link href="/communities" className="text-sm font-bold text-accent hover:underline">
            {otherCommunityCount > 0 ? `+${otherCommunityCount} more` : "Browse all"}
          </Link>
        </div>
        {feeds.length === 0 ? (
          <EmptyState
            icon={<Users size={22} />}
            title="You haven't joined any communities yet"
            action={
              <Link href="/communities" className={buttonClasses("primary")}>
                Browse communities
              </Link>
            }
          >
            Communities are groups for each kind of collectible, like Blind Boxes or Enamel Pins.
          </EmptyState>
        ) : (
          <ul className="space-y-4">
            {feeds.map((feed) => (
              <li key={feed.id}>
                <CommunityFeedCard feed={feed} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------- Suggested trades ---------- */}
      {matches.length > 0 && (
        <section aria-labelledby="matches" className="space-y-3">
          <div>
            <h2 id="matches" className="flex items-center gap-1.5 text-lg font-extrabold">
              <Sparkles aria-hidden="true" size={20} className="text-accent" />
              Suggested trades
            </h2>
            <p className="text-sm text-muted">
              {matches.some((m) => !m.theirs.owner.is_demo)
                ? "Active listings that fit what you and they are collecting. People near you first."
                : "Two examples from practice traders for now. Matches with real people show up here as they join."}
            </p>
          </div>
          <ul className="grid gap-4 md:grid-cols-2">
            {matches.map((match) => (
              <li key={match.theirs.id} className="space-y-3 rounded-3xl border border-line bg-card p-4">
                <ListingCard listing={match.theirs} />
                <MatchMine match={match} nearby={sameLocation(myLocation, match.theirs.owner.location)} />
                <Link
                  href={`/listings/${match.theirs.id}/offer?give=${match.mine.id}`}
                  className={buttonClasses("primary", "w-full")}
                >
                  Offer your {match.mine.title.split(" · ")[0]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** The small card under a suggestion: which of YOUR items is involved. */
function MatchMine({ match, nearby }: { match: TradeMatch; nearby: boolean }) {
  const photo = coverPhoto(match.mine.listing_images);
  const name = match.theirs.owner.display_name;
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-accent-soft p-2">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-card">
        {photo && (
          <Image src={publicImageUrl("listing-images", photo)} alt="" width={48} height={48} className="h-12 w-12 object-cover" />
        )}
      </span>
      <p className="min-w-0 flex-1 text-sm">
        <span className="block text-xs font-bold text-muted">
          {match.kind === "they_have" ? "You're collecting this. Trade your" : `${name} is looking for your`}
        </span>
        <span className="block truncate font-extrabold">{match.mine.title.split(" · ")[0]}</span>
      </p>
      {nearby && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-bold text-success">
          <MapPin aria-hidden="true" size={12} />
          Near you
        </span>
      )}
    </div>
  );
}

/** One room on Home: what's live, the latest talk, and new items. */
function CommunityFeedCard({ feed }: { feed: CommunityFeed }) {
  return (
    <article className="overflow-hidden rounded-3xl border border-line bg-card">
      <Link href={`/c/${feed.slug}`} className="flex items-center gap-3 p-3 hover:bg-cream">
        <CommunityCover slug={feed.slug} coverPath={feed.coverPath} className="h-12 w-12 shrink-0 rounded-2xl" iconSize={24} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-lg font-extrabold">{feed.name}</span>
          <span className="block text-xs text-muted">{plural(feed.memberCount, "member")}</span>
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-bold text-accent">
          Open
          <ArrowRight aria-hidden="true" size={16} />
        </span>
      </Link>

      <div className="space-y-4 border-t border-line p-3">
        {/* Events */}
        {feed.events.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {feed.events.map((event) => {
              const Icon = EVENT_TYPES[event.type].icon;
              const live = event.status === "live";
              return (
                <li key={event.id}>
                  <Link
                    href={`/events/${event.id}`}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${
                      live ? "bg-navy text-white" : "bg-cream text-navy"
                    }`}
                  >
                    {live && <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-danger" />}
                    <Icon aria-hidden="true" size={14} />
                    {live ? "Live: " : ""}
                    {event.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {/* Discussion */}
        {feed.posts.length > 0 && (
          <ul className="space-y-2">
            {feed.posts.map((post) => (
              <li key={post.id}>
                <Link
                  href={`/c/${feed.slug}?tab=discussion`}
                  className="flex items-start gap-2 rounded-2xl bg-cream p-2 text-sm hover:bg-accent-soft"
                >
                  <Avatar path={post.author.avatar_path} name={post.author.display_name} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{post.author.display_name}</span>{" "}
                    <span className="text-xs text-muted">{timeAgo(post.created_at)}</span>
                    <span className="block truncate">{post.body}</span>
                  </span>
                  <MessageSquare aria-hidden="true" size={16} className="mt-1 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}

        {/* New items */}
        {feed.listings.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted">New in the room</p>
            {feed.listings.every((l) => l.owner.is_demo) && (
              <p className="text-xs text-muted">Examples from practice traders. New people&apos;s items appear here as they join.</p>
            )}
            <ul className="-mx-3 flex gap-3 overflow-x-auto px-3 pb-1">
              {feed.listings.map((listing) => (
                <li key={listing.id} className="w-36 shrink-0">
                  <ListingTile listing={listing} />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted">No items up for trade here yet.</p>
        )}
      </div>
    </article>
  );
}
