import { ArrowLeftRight, Eye, Lock } from "lucide-react";
import { setListingVisibility } from "@/app/(main)/listings/actions";
import { SubmitButton } from "@/components/ui/SubmitButton";

const MODES = [
  { mode: "trade", label: "Put up for trade", icon: ArrowLeftRight },
  { mode: "showcase", label: "Add to showcase", icon: Eye },
  { mode: "private", label: "Make private", icon: Lock },
] as const;

/**
 * For the owner: move an item between "up for trade", "showcase" and
 * "private" (only you can see it). Shows the two options it isn't yet.
 */
export function VisibilityButtons({
  listingId,
  forTrade,
  isPrivate,
  small = false,
}: {
  listingId: string;
  forTrade: boolean;
  isPrivate: boolean;
  /** Compact buttons for grids. */
  small?: boolean;
}) {
  const current = isPrivate ? "private" : forTrade ? "trade" : "showcase";
  return (
    <div className="flex flex-wrap gap-2">
      {MODES.filter((m) => m.mode !== current).map(({ mode, label, icon: Icon }) => (
        <form key={mode} action={setListingVisibility}>
          <input type="hidden" name="listing_id" value={listingId} />
          <input type="hidden" name="mode" value={mode} />
          <SubmitButton
            variant={mode === "trade" ? "primary" : "secondary"}
            pendingText="…"
            className={small ? "!px-3 !py-1.5 text-xs" : ""}
          >
            <Icon aria-hidden="true" size={small ? 14 : 16} />
            {label}
          </SubmitButton>
        </form>
      ))}
    </div>
  );
}
