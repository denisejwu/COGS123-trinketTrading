import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, CheckCircle2, Circle, History, PartyPopper, Pencil, Repeat, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Stars } from "@/components/Stars";
import { TraderBadge } from "@/components/TraderBadge";
import { FairnessMeter } from "@/components/trades/FairnessMeter";
import { OfferStatusChip } from "@/components/trades/OfferStatusChip";
import { ProposalItemCard } from "@/components/trades/ProposalItemCard";
import { ReviewForm } from "@/components/trades/ReviewForm";
import { TradeChat } from "@/components/trades/TradeChat";
import { ActionButton } from "@/components/ui/ActionButton";
import { Notice } from "@/components/ui/Notice";
import { buttonClasses } from "@/components/ui/button";
import { requireUserId } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import { UUID_PATTERN } from "@/lib/listings";
import { getNegotiation, type Negotiation } from "@/lib/negotiations";
import { reviewTagLabel } from "@/lib/review-tags";
import { getSwapState, type SwapState } from "@/lib/swaps";
import { cancelSwap, confirmSwap } from "../../trades/actions";
import { acceptOffer, cancelOffer, declineOffer } from "../actions";

export const metadata: Metadata = { title: "Trade" };

/**
 * One trade, start to finish, on a single page:
 *   - while negotiating: the latest proposal, the balance meter, and
 *     Accept / Counter / Decline underneath;
 *   - once accepted: "Confirm the swap" (no meter or accept buttons);
 *   - once swapped: reviews.
 * The live chat stays on the side the whole time.
 */
export default async function TradePage({ params }: PageProps<"/offers/[id]">) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();

  const myId = await requireUserId();
  const negotiation = await getNegotiation(id, myId);
  if (!negotiation) notFound();
  const swap = negotiation.trade ? await getSwapState(negotiation.trade.id, myId) : null;

  const { me, other, currentRound, status } = negotiation;
  const giving = currentRound?.items.filter((i) => i.giverId === me.id) ?? [];
  const getting = currentRound?.items.filter((i) => i.giverId === other.id) ?? [];
  const sentLatest = currentRound?.proposedBy === me.id;
  const pending = status === "pending";
  const earlier = negotiation.rounds.filter((r) => r.id !== currentRound?.id).reverse();
  const done = swap?.status === "completed";

  return (
    <div className="space-y-6">
      <Link href="/offers" className="text-sm font-bold text-accent hover:underline">
        ← All trades
      </Link>

      {/* ---------- Header ---------- */}
      <header className="flex flex-wrap items-center gap-4 rounded-3xl border border-line bg-card p-4 sm:p-5">
        <Avatar path={other.avatar_path} name={other.display_name} size={48} />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-xl font-extrabold md:text-2xl">
            Trading with{" "}
            <Link href={`/u/${other.username}`} className="hover:underline">
              {other.display_name}
            </Link>
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <OfferStatusChip status={status} yourMove={pending && !sentLatest} />
            <TraderBadge
              tradesCompleted={other.trades_completed}
              ratingAvg={other.rating_avg}
              ratingCount={other.rating_count}
              isDemo={other.is_demo}
              level={other.trader_level}
            />
          </div>
        </div>
      </header>

      {other.is_demo && pending && (
        <Notice tone="info">
          <strong>{other.display_name} is the practice trader</strong>, an example to try a trade with. Balanced
          offers get accepted.
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-5">
          {/* ---------- After accepting: confirm, then review ---------- */}
          {swap?.status === "planning" && <ConfirmPanel swap={swap} otherName={other.display_name} inPerson={!other.is_demo} />}
          {done && swap && <CompletedPanel swap={swap} me={me} otherName={other.display_name} />}
          {swap?.status === "cancelled" && (
            <Notice tone="info">This swap was cancelled. The items went back to being available.</Notice>
          )}
          {(status === "declined" || status === "cancelled") && (
            <Notice tone="info">
              This trade is closed{negotiation.closedReason ? `: ${negotiation.closedReason}` : "."}
            </Notice>
          )}

          {/* ---------- The proposal / the deal ---------- */}
          {currentRound && (
            <section aria-labelledby="proposal-heading" className="space-y-4 rounded-3xl border border-line bg-card p-4 sm:p-5">
              <div>
                <h2 id="proposal-heading" className="text-lg font-extrabold">
                  {status === "accepted" ? (done ? "What you swapped" : "The deal") : "Latest proposal"}
                </h2>
                {pending && (
                  <p className="text-sm text-muted">
                    Proposal {currentRound.roundNo} · sent by {sentLatest ? "you" : other.display_name}{" "}
                    {timeAgo(currentRound.createdAt)}
                  </p>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <ItemColumn tone="mine" title={done ? "You gave" : "You give"} items={giving} />
                <ItemColumn
                  tone="theirs"
                  title={done ? `@${other.username} gave` : `@${other.username} gives`}
                  items={getting}
                />
              </div>
              {pending && (
                <>
                  <FairnessMeter
                    givePoints={giving.map((i) => i.points)}
                    getPoints={getting.map((i) => i.points)}
                    otherName={other.display_name}
                  />
                  <OfferActions negotiation={negotiation} sentLatest={sentLatest} />
                </>
              )}
            </section>
          )}

          {/* ---------- Earlier proposals ---------- */}
          {pending && earlier.length > 0 && (
            <details className="rounded-3xl border border-line bg-card p-4 sm:p-5">
              <summary className="flex cursor-pointer items-center gap-2 font-extrabold">
                <History aria-hidden="true" size={18} />
                Earlier proposals ({earlier.length})
              </summary>
              <ol className="mt-3 space-y-3">
                {earlier.map((round) => {
                  const by = round.proposedBy === me.id ? "You" : other.display_name;
                  const gives = round.items.filter((i) => i.giverId === me.id).map((i) => i.title);
                  const gets = round.items.filter((i) => i.giverId === other.id).map((i) => i.title);
                  return (
                    <li key={round.id} className="break-words rounded-2xl bg-cream p-3 text-sm">
                      <p className="font-bold">
                        Proposal {round.roundNo} · {by} · {timeAgo(round.createdAt)}
                      </p>
                      <p className="text-muted">
                        You give: {gives.join(", ") || "nothing"} · @{other.username} gives:{" "}
                        {gets.join(", ") || "nothing"}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </details>
          )}
        </div>

        {/* ---------- Live chat ---------- */}
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <TradeChat
            offerId={negotiation.id}
            me={me}
            other={other}
            initialMessages={negotiation.messages}
            canSend={pending || (status === "accepted" && swap?.status !== "cancelled")}
          />
        </div>
      </div>
    </div>
  );
}

function ItemColumn({
  tone,
  title,
  items,
}: {
  tone: "mine" | "theirs";
  title: string;
  items: Negotiation["rounds"][number]["items"];
}) {
  // Blue for your side, warm yellow for theirs (same as the offer builder).
  const panel = tone === "mine" ? "border-accent bg-accent-soft" : "border-[#f5b301] bg-[#fff8e6]";
  const heading = tone === "mine" ? "text-accent" : "text-[#8a5a00]";
  return (
    <div className={`min-w-0 space-y-2 rounded-3xl border-2 p-2 sm:p-3 ${panel}`}>
      <h3 className={`truncate px-1 text-sm font-extrabold uppercase tracking-wide ${heading}`}>{title}</h3>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id}>
            <Link href={`/listings/${item.id}`} className="block rounded-2xl border border-line bg-card p-2 hover:bg-cream">
              <ProposalItemCard item={item} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Accept / Counter / Decline, right under the balance meter. */
function OfferActions({ negotiation, sentLatest }: { negotiation: Negotiation; sentLatest: boolean }) {
  const { other, id, iAmSender } = negotiation;
  return (
    <div className="space-y-3 border-t border-line pt-4">
      <p className="text-sm">
        {sentLatest ? (
          <>
            <strong>Waiting for {other.display_name}</strong> to accept or counter.
          </>
        ) : (
          <>
            <strong>Your move.</strong> Accept, or counter with a different mix of items.
          </>
        )}
      </p>
      <div className="flex flex-wrap items-start gap-2">
        {!sentLatest && (
          <ActionButton
            action={acceptOffer}
            fields={{ offer_id: id }}
            pendingText="Accepting…"
            confirmText="Accept this proposal? The items will be locked for your swap."
          >
            <Check aria-hidden="true" size={18} />
            Accept
          </ActionButton>
        )}
        <Link href={`/offers/${id}/counter`} className={buttonClasses("secondary")}>
          {sentLatest ? <Pencil aria-hidden="true" size={18} /> : <Repeat aria-hidden="true" size={18} />}
          {sentLatest ? "Change my proposal" : "Counter"}
        </Link>
        <ActionButton
          action={iAmSender ? cancelOffer : declineOffer}
          fields={{ offer_id: id }}
          variant="ghost"
          className="text-danger hover:bg-danger-soft"
          pendingText={iAmSender ? "Cancelling…" : "Declining…"}
          confirmText={iAmSender ? "Cancel this offer? The chat will close." : "Decline this offer? The chat will close."}
        >
          <X aria-hidden="true" size={18} />
          {iAmSender ? "Cancel offer" : "Decline"}
        </ActionButton>
      </div>
    </div>
  );
}

/** After accepting: both people confirm, then the items change owners. */
function ConfirmPanel({ swap, otherName, inPerson }: { swap: SwapState; otherName: string; inPerson: boolean }) {
  return (
    <section aria-labelledby="confirm-heading" className="space-y-3 rounded-3xl border-2 border-success bg-success-soft p-4 sm:p-5">
      <div>
        <h2 id="confirm-heading" className="text-lg font-extrabold text-success">
          Deal! Now confirm the swap
        </h2>
        <p className="text-sm text-navy">
          {inPerson ? `With ${otherName} nearby? Tap Confirm together. ` : ""}When you both confirm, the items move to
          each other&apos;s Private shelf.
        </p>
      </div>
      <ul className="space-y-1 text-sm">
        <ConfirmLine done={swap.iConfirmed} label="You" />
        <ConfirmLine done={swap.theyConfirmed} label={otherName} />
      </ul>
      <div className="flex flex-wrap items-start gap-2">
        {!swap.iConfirmed && (
          <ActionButton
            action={confirmSwap}
            fields={{ trade_id: swap.id }}
            pendingText="Confirming…"
            confirmText="Confirm the swap? Once you both confirm, the items change owners."
          >
            <Check aria-hidden="true" size={18} />
            Confirm swap
          </ActionButton>
        )}
        <ActionButton
          action={cancelSwap}
          fields={{ trade_id: swap.id }}
          variant="ghost"
          className="text-danger hover:bg-danger-soft"
          pendingText="Cancelling…"
          confirmText="Cancel this swap? The items will be available again."
        >
          <X aria-hidden="true" size={18} />
          Cancel swap
        </ActionButton>
      </div>
    </section>
  );
}

function ConfirmLine({ done, label }: { done: boolean; label: string }) {
  return (
    <li className={`flex items-center gap-2 font-bold ${done ? "text-success" : "text-muted"}`}>
      {done ? <CheckCircle2 aria-hidden="true" size={18} /> : <Circle aria-hidden="true" size={18} />}
      {label} {done ? "confirmed" : "hasn't confirmed yet"}
    </li>
  );
}

/** After both confirmed: celebrate, then review each other. */
function CompletedPanel({
  swap,
  me,
  otherName,
}: {
  swap: SwapState;
  me: { username: string };
  otherName: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-3xl bg-success-soft p-4 sm:p-5">
        <PartyPopper aria-hidden="true" className="shrink-0 text-success" size={28} />
        <div>
          <p className="font-extrabold text-success">Swap complete!</p>
          <p className="text-sm text-navy">
            Your new items are on your{" "}
            <Link href={`/u/${me.username}?tab=private`} className="font-bold text-accent hover:underline">
              Private shelf
            </Link>
            . Choose to put them up for trade or show them off.
          </p>
        </div>
      </div>

      <section aria-labelledby="review-heading" className="space-y-3 rounded-3xl border border-line bg-card p-4 sm:p-5">
        <h2 id="review-heading" className="text-lg font-extrabold">
          Review {otherName}
        </h2>
        {swap.myReview ? (
          <ReviewSummary review={swap.myReview} label="Your review" />
        ) : (
          <ReviewForm tradeId={swap.id} otherName={otherName} />
        )}
        {swap.theirReview && <ReviewSummary review={swap.theirReview} label={`${otherName}'s review of you`} />}
      </section>
    </div>
  );
}

function ReviewSummary({
  review,
  label,
}: {
  review: { rating: number; tags: string[]; comment: string | null };
  label: string;
}) {
  return (
    <div className="space-y-1 rounded-2xl bg-cream p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
      <Stars rating={review.rating} />
      {review.tags.length > 0 && (
        <p className="text-sm font-bold text-accent">{review.tags.map(reviewTagLabel).join(" · ")}</p>
      )}
      {review.comment && <p className="break-words text-sm">{review.comment}</p>}
    </div>
  );
}
