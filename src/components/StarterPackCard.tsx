"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ArrowRight, Gift, Target } from "lucide-react";
import { openStarterPack, type PackResult } from "@/app/(main)/starter-pack/actions";
import { RarityChip } from "@/components/listings/RarityChip";
import { Notice } from "@/components/ui/Notice";
import { buttonClasses } from "@/components/ui/button";
import { showBellTip } from "@/components/nav/bell-tip";
import { publicImageUrl } from "@/lib/storage";

/** A big, friendly mystery box drawing (no text, so it works anywhere). */
function MysteryBox({ shaking }: { shaking: boolean }) {
  return (
    <svg
      viewBox="0 0 200 200"
      aria-hidden="true"
      className={`h-48 w-48 drop-shadow-xl sm:h-64 sm:w-64 ${shaking ? "animate-wiggle" : "animate-bounce-slow"}`}
    >
      <rect x="30" y="80" width="140" height="100" rx="14" fill="#ffd34d" />
      <rect x="20" y="58" width="160" height="34" rx="10" fill="#ffbf1f" />
      <rect x="88" y="58" width="24" height="122" fill="#ff5c8a" />
      <path d="M100 58 C 70 20, 40 40, 70 58 Z" fill="#ff5c8a" />
      <path d="M100 58 C 130 20, 160 40, 130 58 Z" fill="#ff5c8a" />
      <text x="100" y="150" textAnchor="middle" fontSize="44" fontWeight="800" fill="#1d2a4d" opacity="0.85">
        ?
      </text>
    </svg>
  );
}

/**
 * The starter pack, as a full-screen moment:
 *   1. A big mystery box with one button: "Open my box".
 *   2. The 4 trinkets pop out, one by one.
 *   3. "Your collecting goal" pops up, big and clear.
 *   4. "See trades" takes you to items from your goal, and a little tip
 *      points at the notification bell (where your first offer is waiting).
 */
export function StarterPackCard({
  communityId,
  communityName,
  communitySlug,
}: {
  communityId: string;
  communityName: string;
  communitySlug: string;
}) {
  const router = useRouter();
  const [result, setResult] = useState<PackResult | null>(null);
  const [step, setStep] = useState<"box" | "items" | "goal">("box");
  const [later, setLater] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, startOpening] = useTransition();

  function open() {
    setError(null);
    startOpening(async () => {
      const res = await openStarterPack(communityId);
      if (res.error) {
        setError(res.error);
      } else {
        setResult(res);
        setStep("items");
      }
    });
  }

  const items = result?.items ?? [];
  const goal = items.find((i) => i.goal)?.goal ?? null;

  function seeTrades() {
    if (result?.welcome) showBellTip();
    router.push(goal ? `/c/${communitySlug}?q=${encodeURIComponent(goal)}` : `/c/${communitySlug}`);
    router.refresh();
  }

  // "Maybe later": a small reminder instead of the full screen.
  if (later && step === "box") {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-accent-soft p-4">
        <Gift aria-hidden="true" size={28} className="text-accent" />
        <p className="flex-1 font-extrabold">Your mystery box is waiting!</p>
        <button type="button" onClick={() => setLater(false)} className={buttonClasses("primary")}>
          Open it
        </button>
      </section>
    );
  }

  // !m-0: the page puts gaps between its sections, which would shrink a
  // fixed full-screen box, so we switch that margin off.
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pack-heading"
      className="fixed inset-0 z-[60] !m-0 overflow-y-auto bg-gradient-to-b from-accent to-navy text-white"
    >
      <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center gap-6 px-5 py-10 text-center">
        {step === "box" && (
          <>
            <h2 id="pack-heading" className="text-3xl font-extrabold sm:text-4xl">
              Your mystery box is here!
            </h2>
            <MysteryBox shaking={opening} />
            <button
              type="button"
              onClick={open}
              disabled={opening}
              className="rounded-full bg-white px-10 py-4 text-xl font-extrabold text-accent shadow-lg transition hover:scale-105 disabled:opacity-80"
            >
              {opening ? "Opening…" : "Open my box"}
            </button>
            {error && <Notice tone="error">{error}</Notice>}
            <button type="button" onClick={() => setLater(true)} className="text-sm font-bold text-white/80 underline">
              Maybe later
            </button>
          </>
        )}

        {step === "items" && (
          <>
            <h2 id="pack-heading" className="text-3xl font-extrabold sm:text-4xl">
              You got {items.length} trinkets!
            </h2>
            <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">
              {items.map((item, index) => (
                <li
                  key={item.id}
                  className="animate-pop-in space-y-1 rounded-3xl bg-white p-3 text-navy"
                  style={{ animationDelay: `${index * 350}ms` }}
                >
                  {item.image && (
                    <Image
                      src={publicImageUrl("listing-images", item.image)}
                      alt=""
                      width={160}
                      height={160}
                      className="mx-auto h-auto w-full max-w-36"
                    />
                  )}
                  <p className="text-sm font-bold">{item.title.split(" · ")[0]}</p>
                  <RarityChip rarity={item.rarity} />
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => (goal ? setStep("goal") : seeTrades())}
              className="animate-pop-in inline-flex items-center gap-2 rounded-full bg-white px-8 py-4 text-lg font-extrabold text-accent shadow-lg"
              style={{ animationDelay: `${items.length * 350}ms` }}
            >
              Start trading
              <ArrowRight aria-hidden="true" size={22} />
            </button>
          </>
        )}

        {step === "goal" && goal && (
          <div className="animate-pop-in w-full space-y-5 rounded-3xl bg-white p-6 text-navy shadow-xl">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-sm font-extrabold">
              <Target aria-hidden="true" size={16} />
              Your collecting goal
            </p>
            <h2 id="pack-heading" className="text-4xl font-extrabold text-accent sm:text-5xl">
              {goal}
            </h2>
            {result?.goalImages && result.goalImages.length > 0 && (
              <ul className="flex justify-center gap-2" aria-label={`Some ${goal} to collect`}>
                {result.goalImages.map((path) => (
                  <li key={path} className="rounded-2xl bg-cream p-1">
                    <Image src={publicImageUrl("listing-images", path)} alt="" width={72} height={72} />
                  </li>
                ))}
              </ul>
            )}
            <p className="text-muted">Trade with people in {communityName} to collect them.</p>
            <button
              type="button"
              onClick={seeTrades}
              className={buttonClasses("primary", "!px-8 !py-4 text-lg")}
            >
              See trades
              <ArrowRight aria-hidden="true" size={22} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
