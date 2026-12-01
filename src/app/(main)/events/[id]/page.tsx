import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, CheckCircle2, Crown, Gift, MapPin, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { LocalTime } from "@/components/LocalTime";
import { AddEntryForm } from "@/components/events/AddEntryForm";
import { EventLive } from "@/components/events/EventLive";
import { TradeQuest } from "@/components/events/TradeQuest";
import { VoteButton } from "@/components/events/VoteButton";
import { ListingCard } from "@/components/listings/ListingCard";
import { ListingTile } from "@/components/listings/ListingTile";
import { ActionButton } from "@/components/ui/ActionButton";
import { Notice } from "@/components/ui/Notice";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { buttonClasses } from "@/components/ui/button";
import { requireProfile } from "@/lib/auth";
import { EVENT_STATUS_LABEL, EVENT_TYPES } from "@/lib/event-types";
import { getEvent, type EventDetail } from "@/lib/events";
import { UUID_PATTERN } from "@/lib/listings";
import { getTradeableItems } from "@/lib/negotiations";
import { realPeopleFirst } from "@/lib/practice";
import { publicImageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { joinCommunity } from "../../c/[slug]/actions";
import { deleteEvent, removeEntry, revealMysterySwap, setEventStatus, toggleRsvp } from "../actions";

export async function generateMetadata({ params }: PageProps<"/events/[id]">): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return { title: "Event" };
  const supabase = await createClient();
  const { data } = await supabase.from("events").select("title").eq("id", id).maybeSingle();
  return { title: data?.title ?? "Event" };
}

export default async function EventPage({ params, searchParams }: PageProps<"/events/[id]">) {
  const { id } = await params;
  const { quest, step } = await searchParams;
  if (!UUID_PATTERN.test(id)) notFound();
  const me = await requireProfile();
  const myId = me.id;
  const event = await getEvent(id, myId);
  if (!event) notFound();

  const meta = EVENT_TYPES[event.type];
  const Icon = meta.icon;
  const status = EVENT_STATUS_LABEL[event.status];
  const myEntries = event.entries.filter((e) => e.user_id === myId);
  const asked = Number(step);
  const activeStep: 1 | 2 | 3 =
    asked === 1 || asked === 2 || asked === 3 ? asked : defaultStep(event, myEntries.length > 0);

  return (
    <div className="space-y-6">
      <EventLive eventId={event.id} />

      <Link href={`/c/${event.community.slug}?tab=events`} className="text-sm font-bold text-accent hover:underline">
        ← {event.community.name} events
      </Link>

      {/* ---------- Header ---------- */}
      <header className="space-y-4 rounded-3xl border border-line bg-card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: meta.color.bg, color: meta.color.fg }}
          >
            <Icon size={28} />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span>
              <span className="text-sm font-bold text-muted">{meta.label}</span>
            </div>
            <h1 className="text-2xl font-extrabold md:text-3xl">{event.title}</h1>
            {event.theme && (
              <p className="font-bold" style={{ color: meta.color.fg }}>
                Theme: {event.theme}
              </p>
            )}
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              <span className="inline-flex items-center gap-1">
                <CalendarDays aria-hidden="true" size={16} />
                <LocalTime iso={event.startsAt} />
              </span>
              <span className="inline-flex items-center gap-1">
                <MapPin aria-hidden="true" size={16} />
                {event.place}
              </span>
              <span>{event.host ? `Hosted by ${event.host.display_name}` : "Run by the HOST"}</span>
            </p>
          </div>
        </div>
        {event.description && <p className="max-w-prose whitespace-pre-line">{event.description}</p>}

        {/* RSVP + who's going */}
        <div className="flex flex-wrap items-center gap-3">
          {event.isMember && event.status !== "ended" && (
            <form action={toggleRsvp}>
              <input type="hidden" name="event_id" value={event.id} />
              <input type="hidden" name="going" value={String(event.imGoing)} />
              <SubmitButton variant={event.imGoing ? "secondary" : "primary"} pendingText="…">
                {event.imGoing ? "✓ You're going" : "I'm going"}
              </SubmitButton>
            </form>
          )}
          <div className="flex items-center gap-2 text-sm">
            <div className="flex -space-x-2">
              {event.going.slice(0, 8).map((p) => (
                <span key={p.userId} className="rounded-full ring-2 ring-card">
                  <Avatar path={p.avatar_path} name={p.display_name} size={28} />
                </span>
              ))}
            </div>
            <span className="inline-flex items-center gap-1 font-bold">
              <Users aria-hidden="true" size={16} />
              {event.going.length} going
            </span>
          </div>
        </div>

        {/* Host controls */}
        {event.canHost && event.status !== "ended" && <HostControls event={event} />}
        {event.isCreator && (
          <ActionButton
            action={deleteEvent}
            fields={{ event_id: event.id, slug: event.community.slug }}
            variant="ghost"
            className="text-danger hover:bg-danger-soft"
            pendingText="Deleting…"
            confirmText="Delete this event for everyone? This can't be undone."
          >
            Delete event
          </ActionButton>
        )}
      </header>

      {/* ---------- Not in the room yet? ---------- */}
      {!event.isMember && event.status !== "ended" && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl bg-accent-soft p-4 sm:p-5">
          <p className="flex-1 text-sm">
            Join <strong>{event.community.name}</strong> to take part in this event.
          </p>
          <form action={joinCommunity}>
            <input type="hidden" name="community_id" value={event.community.id} />
            <input type="hidden" name="slug" value={event.community.slug} />
            <SubmitButton pendingText="Joining…">Join community</SubmitButton>
          </form>
        </div>
      )}

      {/* ---------- The 3 steps: a timeline you tap through ---------- */}
      <StepTimeline eventId={event.id} labels={meta.stepLabels} active={activeStep} color={meta.color} />
      <section
        aria-labelledby="step-heading"
        className="space-y-4 rounded-3xl border-2 bg-card p-4 sm:p-5"
        style={{ borderColor: meta.color.fg }}
      >
        <div>
          <h2 id="step-heading" className="text-lg font-extrabold">
            Step {activeStep} · {meta.stepLabels[activeStep - 1]}
          </h2>
          <p className="text-sm text-muted">{meta.steps[activeStep - 1]}</p>
        </div>
        <StepContent
          event={event}
          step={activeStep}
          me={{ id: me.id, display_name: me.display_name, avatar_path: me.avatar_path, location: me.location }}
          myEntries={myEntries}
          noQuestYet={quest === "none"}
        />
      </section>
    </div>
  );
}

// ===========================================================================
/** The step that matters most right now (when the URL doesn't pick one). */
function defaultStep(event: EventDetail, entered: boolean): 1 | 2 | 3 {
  switch (event.type) {
    case "swap_meet":
      return event.status === "ended" ? 3 : event.status === "live" ? 2 : 1;
    case "mystery_swap":
      return event.revealedAt ? 3 : entered ? 2 : 1;
    case "showcase_contest":
      return event.status === "ended" ? 3 : entered ? 2 : 1;
    default:
      return entered ? 3 : 1;
  }
}

/**
 * The event's 3 steps as points on a line. Each point is a tab: tapping
 * it shows only that step's section underneath.
 */
function StepTimeline({
  eventId,
  labels,
  active,
  color,
}: {
  eventId: string;
  labels: [string, string, string];
  active: number;
  color: { bg: string; fg: string };
}) {
  return (
    <nav aria-label="Event steps">
      <ol className="flex items-start">
        {labels.map((label, index) => {
          const n = index + 1;
          const isActive = n === active;
          const isPast = n < active;
          return (
            <li key={label} className="relative flex min-w-0 flex-1 flex-col items-center">
              {/* The line from the previous point to this one */}
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1/2 top-5 h-1 w-full -translate-y-1/2"
                  style={{ background: n <= active ? color.fg : "var(--color-line)" }}
                />
              )}
              <Link
                href={`/events/${eventId}?step=${n}`}
                scroll={false}
                aria-current={isActive ? "step" : undefined}
                className="relative z-10 flex min-w-0 flex-col items-center gap-1 rounded-2xl px-1 text-center"
              >
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-full border-4 text-base font-extrabold ${
                    isActive ? "scale-110 text-white shadow-md" : ""
                  }`}
                  style={
                    isActive
                      ? { background: color.fg, borderColor: color.bg }
                      : isPast
                        ? { background: color.bg, borderColor: color.bg, color: color.fg }
                        : { background: "var(--color-card)", borderColor: "var(--color-line)", color: "var(--color-muted)" }
                  }
                >
                  {n}
                </span>
                <span className={`text-xs font-bold sm:text-sm ${isActive ? "text-navy" : "text-muted"}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** Only what's needed for one step: a form, a gallery, or a short note. */
function StepContent({
  event,
  step,
  me,
  myEntries,
  noQuestYet,
}: {
  event: EventDetail;
  step: 1 | 2 | 3;
  me: { id: string; display_name: string; avatar_path: string | null; location: string | null };
  myEntries: EventDetail["entries"];
  noQuestYet: boolean;
}) {
  const ended = event.status === "ended";
  const live = event.status === "live";
  const note = (text: string, tone: "info" | "success" = "info") => <Notice tone={tone}>{text}</Notice>;
  const addSomething =
    event.isMember && !ended ? (
      <div className="space-y-3">
        <MyEntries event={event} entries={myEntries} />
        <TakePart event={event} myId={me.id} myEntryCount={myEntries.length} />
      </div>
    ) : (
      note(ended ? "This event has ended." : "Join the community to take part.")
    );

  switch (event.type) {
    case "swap_meet":
      if (step === 1) return addSomething;
      if (step === 2) {
        if (ended) return note("This swap meet has ended.");
        if (!live) return note("Trade quests open when the HOST starts the swap meet.");
        return event.isMember ? <TradeQuest eventId={event.id} me={me} noneAvailable={noQuestYet} /> : addSomething;
      }
      return <ItemTable event={event} myId={me.id} />;
    case "mystery_swap":
      if (step === 1) return event.revealedAt ? note("The pool is closed. See step 3!") : addSomething;
      if (step === 2) {
        return event.revealedAt ? (
          note("The HOST shuffled! See what you got in step 3.", "success")
        ) : (
          <MysteryPool event={event} myId={me.id} />
        );
      }
      return event.revealedAt ? (
        <MysteryPool event={event} myId={me.id} />
      ) : (
        note("Nothing yet. Your surprise shows up here after the HOST shuffles.")
      );
    case "unboxing_party":
      if (step === 1) {
        return (
          <p className="rounded-2xl bg-cream p-4 text-sm">
            Open your blind box together with everyone. Then go to step 2 and post what you got!
          </p>
        );
      }
      if (step === 2) return addSomething;
      return <UnboxingFeed event={event} myId={me.id} />;
    case "showcase_contest":
      if (step === 1) return addSomething;
      if (step === 2) return <ContestBoard event={event} myId={me.id} />;
      return ended ? (
        <ContestBoard event={event} myId={me.id} />
      ) : (
        note("The winner is crowned when the HOST ends the contest. Keep voting in step 2!")
      );
    case "theme_day":
      if (step === 1) {
        return (
          <p
            className="rounded-2xl p-5 text-center text-2xl font-extrabold"
            style={{ background: EVENT_TYPES.theme_day.color.bg, color: EVENT_TYPES.theme_day.color.fg }}
          >
            Today&apos;s theme: {event.theme ?? "anything goes"}
          </p>
        );
      }
      if (step === 2) return addSomething;
      return <ItemTable event={event} myId={me.id} />;
  }
}

/** What you've already added to this event (with a Remove button). */
function MyEntries({ event, entries }: { event: EventDetail; entries: EventDetail["entries"] }) {
  if (entries.length === 0) return null;
  return (
    <ul className="space-y-2">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-center gap-2 rounded-2xl bg-success-soft p-3 text-sm">
          <CheckCircle2 aria-hidden="true" size={18} className="shrink-0 text-success" />
          <span className="min-w-0 flex-1 break-words">
            You added <strong>{entry.listing?.title ?? "a photo"}</strong>
          </span>
          <RemoveButton event={event} entryId={entry.id} />
        </li>
      ))}
    </ul>
  );
}

// ===========================================================================
function HostControls({ event }: { event: EventDetail }) {
  return (
    <div className="flex flex-wrap items-start gap-2 rounded-2xl bg-cream p-3">
      <p className="w-full text-xs font-bold uppercase tracking-wide text-muted">Host controls</p>
      {event.status === "upcoming" && (
        <ActionButton action={setEventStatus} fields={{ event_id: event.id, status: "live" }} pendingText="Starting…">
          Start event (go live)
        </ActionButton>
      )}
      {event.type === "mystery_swap" ? (
        <ActionButton
          action={revealMysterySwap}
          fields={{ event_id: event.id }}
          pendingText="Shuffling…"
          confirmText="Shuffle & reveal now? Every item in the pool goes to someone new, and the pool closes."
        >
          <Gift aria-hidden="true" size={18} />
          Shuffle &amp; reveal ({event.entries.length} items)
        </ActionButton>
      ) : (
        event.status === "live" && (
          <ActionButton
            action={setEventStatus}
            fields={{ event_id: event.id, status: "ended" }}
            variant="secondary"
            pendingText="Ending…"
            confirmText={event.type === "showcase_contest" ? "End the contest and crown the winner?" : "End this event?"}
          >
            {event.type === "showcase_contest" ? "End contest & crown winner" : "End event"}
          </ActionButton>
        )
      )}
    </div>
  );
}

// ===========================================================================
async function TakePart({ event, myId, myEntryCount }: { event: EventDetail; myId: string; myEntryCount: number }) {
  const meta = EVENT_TYPES[event.type];
  const onePerPerson = event.type === "mystery_swap" || event.type === "showcase_contest";
  if (onePerPerson && myEntryCount > 0) return null;
  if (!onePerPerson && myEntryCount >= 5) return null;

  let items: { id: string; title: string }[] = [];
  if (event.type === "showcase_contest") {
    // Any item you own can be entered in the contest.
    const supabase = await createClient();
    const { data } = await supabase
      .from("listings")
      .select("id, title")
      .eq("owner_id", myId)
      .neq("status", "traded")
      .order("created_at", { ascending: false });
    items = data ?? [];
  } else if (event.type !== "unboxing_party") {
    items = (await getTradeableItems(myId)).map((i) => ({ id: i.id, title: i.title }));
  }
  const entered = new Set(event.entries.map((e) => e.listing_id));
  items = items.filter((i) => !entered.has(i.id));

  return (
    <section aria-labelledby="take-part-heading" className="space-y-3">
      <h3 id="take-part-heading" className="font-extrabold">
        {meta.addLabel}
      </h3>
      {event.type === "theme_day" && event.theme && (
        <p className="text-sm text-muted">Only add items that fit the theme: {event.theme}.</p>
      )}
      {event.type === "mystery_swap" && (
        <p className="text-sm text-muted">Your item stays locked (no other offers) until the reveal.</p>
      )}
      <AddEntryForm
        eventId={event.id}
        userId={myId}
        mode={event.type === "unboxing_party" ? "photo" : "listing"}
        items={items}
        submitLabel={meta.addLabel}
        emptyHint={
          event.type === "showcase_contest"
            ? "You don't have any items yet."
            : "You need an item that's up for trade and available."
        }
      />
    </section>
  );
}

function RemoveButton({ event, entryId }: { event: EventDetail; entryId: string }) {
  if (event.status === "ended") return null;
  return (
    <ActionButton
      action={removeEntry}
      fields={{ event_id: event.id, entry_id: entryId }}
      variant="ghost"
      className="!px-3 !py-1.5 text-xs"
      pendingText="…"
    >
      Remove
    </ActionButton>
  );
}

function EntryOwner({ owner }: { owner: { username: string; display_name: string; avatar_path: string | null } }) {
  return (
    <Link href={`/u/${owner.username}`} className="flex items-center gap-1.5 text-xs font-bold hover:underline">
      <Avatar path={owner.avatar_path} name={owner.display_name} size={20} />
      {owner.display_name}
    </Link>
  );
}

// ===========================================================================
// Mystery swap: the pool stays secret until the reveal.
function MysteryPool({ event, myId }: { event: EventDetail; myId: string }) {
  const revealed = event.status === "ended" && event.revealedAt;

  if (!revealed) {
    const mine = event.entries.find((e) => e.user_id === myId);
    return (
      <section aria-labelledby="pool-heading" className="space-y-4 rounded-3xl border border-line bg-card p-5">
        <h2 id="pool-heading" className="flex items-center gap-2 text-lg font-extrabold">
          <Gift aria-hidden="true" size={20} />
          The pool: {event.entries.length} {event.entries.length === 1 ? "item" : "items"}
        </h2>
        <p className="text-sm text-muted">The items stay secret until the host reveals them.</p>
        <div className="flex flex-wrap gap-2">
          {event.entries.map((entry) => (
            <span key={entry.id} className="inline-flex items-center gap-1.5 rounded-full bg-cream px-2.5 py-1 text-xs font-bold">
              <Avatar path={entry.owner.avatar_path} name={entry.owner.display_name} size={20} />
              {entry.owner.display_name}
            </span>
          ))}
        </div>
        {mine?.listing && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-accent-soft p-3 text-sm">
            <span>
              You put in <strong>{mine.listing.title}</strong>.
            </span>
            <RemoveButton event={event} entryId={mine.id} />
          </div>
        )}
      </section>
    );
  }

  const gotMine = event.entries.find((e) => e.receiver_id === myId);
  return (
    <section aria-labelledby="reveal-heading" className="space-y-4">
      <h2 id="reveal-heading" className="text-lg font-extrabold">
        The reveal
      </h2>
      {gotMine?.listing && (
        <div className="space-y-3 rounded-3xl border-2 border-accent bg-card p-5">
          <p className="text-lg font-extrabold">
            🎁 You got {gotMine.listing.title} from {gotMine.owner.display_name}!
          </p>
          {gotMine.caption && <p className="text-sm italic">Their note: &ldquo;{gotMine.caption}&rdquo;</p>}
          <ListingCard listing={gotMine.listing} />
        </div>
      )}
      <ul className="space-y-2">
        {event.entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-3 text-sm">
            <EntryOwner owner={entry.owner} />
            <span className="text-muted">gave</span>
            {entry.listing ? (
              <Link href={`/listings/${entry.listing.id}`} className="font-bold text-accent hover:underline">
                {entry.listing.title}
              </Link>
            ) : (
              <span className="text-muted">an item</span>
            )}
            <span className="text-muted">to</span>
            {entry.receiver ? <EntryOwner owner={entry.receiver} /> : <span className="text-muted">someone</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ===========================================================================
// Showcase contest: a leaderboard with one vote per person.
function ContestBoard({ event, myId }: { event: EventDetail; myId: string }) {
  // The practice trader's entry is only an example: it isn't ranked and can't win.
  const ranked = event.entries.filter((e) => !isExample(e)).sort((a, b) => b.votes - a.votes);
  const examples = event.entries.filter(isExample).slice(0, 1);
  const top = ranked[0]?.votes ?? 0;

  return (
    <section aria-labelledby="board-heading" className="space-y-3">
      <div>
        <h2 id="board-heading" className="text-lg font-extrabold">
          {event.status === "ended" ? "Final results" : "Leaderboard"}
        </h2>
        <p className="text-sm text-muted">
          {event.status === "upcoming"
            ? "Voting opens when the host starts the contest."
            : event.status === "live"
              ? "You have one vote. Tap another entry to move it."
              : "Voting is closed."}
        </p>
      </div>
      {ranked.length === 0 ? (
        <Notice tone="info">No entries yet. Be the first!</Notice>
      ) : (
        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ranked.map((entry, index) => {
            const winner = event.status === "ended" && top > 0 && entry.votes === top;
            return (
              <li
                key={entry.id}
                className={`space-y-2 rounded-3xl border bg-card p-3 ${winner ? "border-[#f5b301] ring-2 ring-[#f5b301]" : "border-line"}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-extrabold text-muted">#{index + 1}</span>
                  {winner && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4d6] px-2 py-0.5 text-xs font-extrabold text-[#8a5a00]">
                      <Crown aria-hidden="true" size={14} />
                      Winner
                    </span>
                  )}
                </div>
                {entry.listing && <ListingTile listing={entry.listing} />}
                {entry.caption && <p className="text-sm">{entry.caption}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EntryOwner owner={entry.owner} />
                  {entry.user_id === myId ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">{entry.votes} votes</span>
                      <RemoveButton event={event} entryId={entry.id} />
                    </div>
                  ) : (
                    <VoteButton
                      eventId={event.id}
                      entryId={entry.id}
                      count={entry.votes}
                      voted={entry.iVoted}
                      kind="vote"
                      disabled={event.status !== "live"}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {examples.map((entry) => (
        <ExampleEntry key={entry.id} entry={entry} />
      ))}
    </section>
  );
}

/** Is this entry the practice trader's example item? */
function isExample(entry: EventDetail["entries"][number]) {
  return Boolean(entry.listing?.owner.is_demo);
}

/** The practice trader's example: shown so people see what an entry looks like. */
function ExampleEntry({ entry }: { entry: EventDetail["entries"][number] }) {
  return (
    <div className="flex items-center gap-3 rounded-3xl border border-dashed border-line bg-card p-3">
      <div className="w-24 shrink-0">{entry.listing && <ListingTile listing={entry.listing} />}</div>
      <div className="min-w-0 space-y-1">
        <span className="inline-block rounded-full bg-cream px-2 py-0.5 text-xs font-extrabold text-muted">Example</span>
        <p className="text-sm text-muted">
          From the practice trader, just to show what an entry looks like. It stays with them and can&apos;t win.
        </p>
      </div>
    </div>
  );
}

// ===========================================================================
// Unboxing party: a photo feed with hearts.
function UnboxingFeed({ event, myId }: { event: EventDetail; myId: string }) {
  return (
    <section aria-labelledby="feed-heading" className="space-y-3">
      <h2 id="feed-heading" className="text-lg font-extrabold">
        Pulls ({event.entries.length})
      </h2>
      {event.entries.length === 0 ? (
        <Notice tone="info">No pulls posted yet. Open a box and post yours!</Notice>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...event.entries].reverse().map((entry) => (
            <li key={entry.id} className="overflow-hidden rounded-3xl border border-line bg-card">
              {entry.photo_path && (
                <div className="relative aspect-square bg-accent-soft">
                  <Image
                    src={publicImageUrl("listing-images", entry.photo_path)}
                    alt={entry.caption ?? `${entry.owner.display_name}'s pull`}
                    fill
                    sizes="(min-width: 1024px) 320px, (min-width: 640px) 50vw, 100vw"
                    className="object-cover"
                  />
                </div>
              )}
              <div className="space-y-2 p-3">
                {entry.caption && <p className="text-sm">{entry.caption}</p>}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <EntryOwner owner={entry.owner} />
                  {entry.user_id === myId ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold">♥ {entry.votes}</span>
                      <RemoveButton event={event} entryId={entry.id} />
                    </div>
                  ) : (
                    <VoteButton eventId={event.id} entryId={entry.id} count={entry.votes} voted={entry.iVoted} kind="heart" disabled={event.status === "ended"} />
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ===========================================================================
// Swap meet / themed day: the shared table of items to trade.
function ItemTable({ event, myId }: { event: EventDetail; myId: string }) {
  const title = event.type === "theme_day" ? "The themed shelf" : "On the table";
  // Real people's items first; the practice trader's example at most once.
  const entries = realPeopleFirst(event.entries, isExample);
  const realCount = entries.filter((e) => !isExample(e)).length;
  return (
    <section aria-labelledby="table-heading" className="space-y-3">
      <h2 id="table-heading" className="text-lg font-extrabold">
        {title} ({realCount})
      </h2>
      {realCount === 0 && <Notice tone="info">Nothing here yet. Add one of your tradeable items!</Notice>}
      {entries.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {entries.map((entry) => {
            const example = isExample(entry);
            // The example stays with the practice trader: no offers on it here.
            const canOffer =
              !example &&
              entry.user_id !== myId &&
              entry.listing &&
              entry.listing.status === "available" &&
              entry.listing.for_trade;
            return (
              <li key={entry.id} className="space-y-2">
                {entry.listing && <ListingTile listing={entry.listing} />}
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <EntryOwner owner={entry.owner} />
                  {entry.user_id === myId ? (
                    <RemoveButton event={event} entryId={entry.id} />
                  ) : (
                    <VoteButton eventId={event.id} entryId={entry.id} count={entry.votes} voted={entry.iVoted} kind="heart" disabled={event.status === "ended"} />
                  )}
                </div>
                {canOffer && entry.listing && (
                  <Link href={`/listings/${entry.listing.id}/offer`} className={buttonClasses("primary", "w-full !py-2 text-xs")}>
                    Make an offer
                  </Link>
                )}
                {example && (
                  <p className="rounded-full bg-cream px-2 py-1 text-center text-xs font-bold text-muted">
                    Example · stays with the practice trader
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
