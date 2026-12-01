import Link from "next/link";
import { ArrowRight, Check, HelpCircle } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";

/** The facts from the my_next_steps() database function. */
export type NextSteps = {
  trader_level: string;
  answer_offer_id: string | null;
  answer_from: string | null;
  confirm_trade_id: string | null;
  review_trade_id: string | null;
  swaps_done: number;
  real_swaps: number;
  reviews_written: number;
  offers_made: number;
  joined_event: boolean;
  live_event_id: string | null;
  live_event_title: string | null;
  room_slug: string | null;
};

type Action = { title: string; body: string; href: string; button: string };

/**
 * Picks the ONE most useful thing to do next. Things other people are
 * waiting on come first (confirming a swap, answering an offer), then the
 * next task.
 */
function nextAction(s: NextSteps): Action {
  const room = s.room_slug ? `/c/${s.room_slug}` : "/communities";
  if (s.confirm_trade_id) {
    return {
      title: "Confirm your swap",
      body: "The other trader is ready. Tap “Confirm swap” to finish.",
      href: `/trades/${s.confirm_trade_id}`,
      button: "Confirm the swap",
    };
  }
  if (s.answer_offer_id) {
    return {
      title: `Answer ${s.answer_from ?? "your"}'s offer`,
      body: "See what you'd give and get, then Accept, Counter or Decline.",
      href: `/offers/${s.answer_offer_id}`,
      button: "See the offer",
    };
  }
  if (s.swaps_done === 0) {
    return {
      title: "Complete a trade",
      body: "Find an item you like and tap “Make an offer”. Practice traders answer instantly.",
      href: room,
      button: "Browse items",
    };
  }
  if (s.real_swaps === 0) {
    return s.live_event_id
      ? {
          title: "Swap with a real person",
          body: `Join the ${s.live_event_title ?? "live event"} and get a trade quest: someone in the room to go find.`,
          href: `/events/${s.live_event_id}`,
          button: "Join the event",
        }
      : {
          title: "Swap with a real person",
          body: "Pick an item without the “Practice trader” badge, or say hi in the room chat.",
          href: s.room_slug ? `${room}?tab=chat` : room,
          button: "Open room chat",
        };
  }
  return {
    title: "You're a Tradity pro! 🎉",
    body: "Keep trading, or check what's happening in your room.",
    href: room,
    button: "Go to your room",
  };
}

/** The four tasks for a prototype session (one of them optional). */
export function NextStepCard({ steps }: { steps: NextSteps }) {
  const tasks = [
    { label: "Open your blind box", done: true, optional: false },
    { label: "Complete a trade", done: steps.swaps_done > 0, optional: false },
    { label: "Join an event", done: steps.joined_event, optional: true },
    { label: "Swap with a real person", done: steps.real_swaps > 0, optional: false },
  ];
  const required = tasks.filter((t) => !t.optional);
  const doneCount = required.filter((t) => t.done).length;
  const action = nextAction(steps);

  return (
    <section aria-labelledby="next-step" className="space-y-4 rounded-3xl border-2 border-accent bg-card p-4 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-extrabold uppercase tracking-wide text-accent">
            Your next step · {doneCount} of {required.length} done
          </p>
          <h2 id="next-step" className="text-xl font-extrabold">
            {action.title}
          </h2>
          <p className="text-sm text-muted">{action.body}</p>
        </div>
        <Link href={action.href} className={buttonClasses("primary", "shrink-0")}>
          {action.button}
          <ArrowRight aria-hidden="true" size={18} />
        </Link>
      </div>

      <ol aria-label="Your tasks" className="flex flex-wrap gap-2">
        {tasks.map((task) => (
          <li
            key={task.label}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
              task.done ? "bg-success-soft text-success" : "bg-cream text-muted"
            }`}
          >
            {task.done ? (
              <Check aria-hidden="true" size={12} />
            ) : (
              <span aria-hidden="true" className="h-3 w-3 rounded-full border-2 border-current" />
            )}
            {task.label}
            {task.optional && <span className="font-semibold">(optional)</span>}
            <span className="sr-only">{task.done ? " (done)" : " (not yet)"}</span>
          </li>
        ))}
      </ol>

      <details className="rounded-2xl bg-cream p-3 text-sm">
        <summary className="flex cursor-pointer items-center gap-1.5 font-extrabold">
          <HelpCircle aria-hidden="true" size={16} />
          How trading works (1 minute)
        </summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>
            Find an item you like and tap <strong>Make an offer</strong>.
          </li>
          <li>
            Pick what you&apos;ll give. The <strong>balance meter</strong> tells you if it&apos;s fair. No money
            involved.
          </li>
          <li>
            Chat and <strong>counter</strong> until you agree, then one of you taps <strong>Accept</strong>.
          </li>
          <li>
            You both tap <strong>Confirm swap</strong>. The items move to each other&apos;s Private shelf.
          </li>
        </ol>
        <p className="mt-2 text-muted">
          Traders with the <strong>Practice trader</strong> badge answer instantly, so you can try it on your own.
        </p>
      </details>
    </section>
  );
}
