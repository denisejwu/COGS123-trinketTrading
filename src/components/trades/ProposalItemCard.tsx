import Image from "next/image";
import { ImageOff, Users } from "lucide-react";
import { RarityChip } from "@/components/listings/RarityChip";
import { conditionLabel } from "@/lib/listings";
import type { ProposalItem } from "@/lib/negotiations";
import { publicImageUrl } from "@/lib/storage";

/**
 * Compact item row used in proposals: photo, title, condition, rarity,
 * points. Smaller on phones so two of these never push the page sideways.
 */
export function ProposalItemCard({ item, note }: { item: ProposalItem; note?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 sm:gap-3">
      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-accent-soft sm:h-14 sm:w-14 sm:rounded-xl">
        {item.coverPath ? (
          <Image
            src={publicImageUrl("listing-images", item.coverPath)}
            alt=""
            fill
            sizes="(min-width: 640px) 56px, 40px"
            className="object-cover"
          />
        ) : (
          <ImageOff aria-hidden="true" size={18} className="absolute inset-0 m-auto text-muted" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold sm:text-sm">{item.title}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] font-bold sm:text-[11px]">
          <span className="rounded-full bg-cream px-1.5 py-0.5 text-navy sm:px-2">{conditionLabel(item.condition)}</span>
          <RarityChip rarity={item.rarity} showUnsure />
          {item.rarityFromCommunity && (
            <span className="inline-flex items-center gap-0.5 text-muted" title="Rarity picked by community votes">
              <Users aria-hidden="true" size={11} />
              voted
            </span>
          )}
        </div>
        {note && <p className="mt-0.5 text-[11px] text-muted">{note}</p>}
      </div>
      <span className="shrink-0 rounded-full bg-accent-soft px-1.5 py-0.5 text-[11px] font-extrabold text-accent sm:px-2 sm:text-xs">
        {item.points} pts
      </span>
    </div>
  );
}
