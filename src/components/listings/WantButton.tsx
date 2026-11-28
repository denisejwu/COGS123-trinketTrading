import { Heart } from "lucide-react";
import { toggleWant } from "@/app/(main)/offers/actions";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { plural } from "@/lib/format";

/**
 * The "I want this" heart that sits on the listing photo, like a
 * favourite button. Shows how many collectors want the item.
 */
export function WantButton({
  listingId,
  wanted,
  count,
  canWant,
}: {
  listingId: string;
  wanted: boolean;
  count: number;
  canWant: boolean;
}) {
  const countLabel = count > 0 ? `${plural(count, "collector")} ${count === 1 ? "wants" : "want"} this` : "";
  const badge = count > 0 && (
    <span aria-hidden="true" className="text-sm font-extrabold">
      {count}
    </span>
  );

  if (!canWant) {
    // Your own item: just show the count.
    return count > 0 ? (
      <span
        className="inline-flex items-center gap-1 rounded-full bg-card/95 px-3 py-2 text-[#a1264a] shadow-md"
        title={countLabel}
      >
        <Heart aria-hidden="true" size={20} className="fill-current" />
        {badge}
        <span className="sr-only">{countLabel}</span>
      </span>
    ) : null;
  }

  return (
    <form action={toggleWant}>
      <input type="hidden" name="listing_id" value={listingId} />
      <input type="hidden" name="wanted" value={String(wanted)} />
      <SubmitButton
        variant="secondary"
        pendingText="…"
        aria-pressed={wanted}
        aria-label={`${wanted ? "You want this" : "I want this"}${countLabel ? ` (${countLabel})` : ""}`}
        title={wanted ? "You want this. Tap to undo." : "I want this"}
        className={`!gap-1 !border-0 !px-3 !py-2 shadow-md ${wanted ? "!bg-[#fdecef] text-[#a1264a]" : "!bg-card/95 text-[#a1264a]"}`}
      >
        <Heart aria-hidden="true" size={22} className={wanted ? "fill-current" : ""} />
        {badge}
      </SubmitButton>
    </form>
  );
}
