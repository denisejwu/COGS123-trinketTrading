import Link from "next/link";
import { ArrowLeftRight, CheckCircle2, Eye, MapPin, Target } from "lucide-react";
import { getTradeQuest } from "@/app/(main)/events/actions";
import { Avatar } from "@/components/Avatar";
import { ListingTile } from "@/components/listings/ListingTile";
import { Notice } from "@/components/ui/Notice";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { buttonClasses } from "@/components/ui/button";
import { LISTING_CARD_SELECT, type ListingCardData } from "@/lib/listings";
import { createClient } from "@/lib/supabase/server";
import { NameCardButton } from "./NameCardButton";

type Person = { username: string; display_name: string; avatar_path: string | null };

/**
 * The in-person part of a live Swap Meet: "Your trade quest". You get one
 * item to hunt for, owned by a real person in the room. Find them, say hi,
 * and trade face to face. It also shows who is hunting for YOUR items.
 */
export async function TradeQuest({
  eventId,
  me,
  noneAvailable,
}: {
  eventId: string;
  me: { id: string; display_name: string; avatar_path: string | null; location: string | null };
  /** True right after asking for a quest when nobody had an item yet. */
  noneAvailable: boolean;
}) {
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("event_quests")
    .select("listing_id")
    .eq("event_id", eventId)
    .eq("user_id", me.id)
    .maybeSingle();

  // Refresh the quest: it stays the same unless someone else got the item first.
  let questId: string | null = null;
  if (existing) {
    const { data } = await supabase.rpc("get_trade_quest", { p_event_id: eventId });
    questId = data ?? null;
  }

  const [{ data: questRow }, { data: hunterRows }] = await Promise.all([
    questId
      ? supabase.from("listings").select(LISTING_CARD_SELECT).eq("id", questId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("event_quests")
      .select(
        `user_id, hunter:profiles!event_quests_user_id_fkey ( username, display_name, avatar_path ),
         listing:listings!event_quests_listing_id_fkey ( title, owner_id )`,
      )
      .eq("event_id", eventId)
      .eq("target_owner_id", me.id),
  ]);
  const quest = questRow as unknown as ListingCardData | null;
  const done = quest?.owner.id === me.id;
  const hunters = ((hunterRows ?? []) as unknown as { user_id: string; hunter: Person; listing: { title: string; owner_id: string } }[])
    // Still hunting (the item is still yours).
    .filter((h) => h.listing.owner_id === me.id);

  return (
    <section aria-labelledby="quest-heading" className="space-y-4 rounded-3xl border-2 border-accent bg-card p-5">
      <h2 id="quest-heading" className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-sm font-extrabold text-white">
        <Target aria-hidden="true" size={16} />
        Your trade quest
      </h2>

      {!quest ? (
        <div className="space-y-3">
          <p className="text-lg font-extrabold">Get one item to hunt for in the room.</p>
          <p className="text-sm text-muted">
            We&apos;ll pick something from a real person here, ideally from your collecting goal.
          </p>
          {noneAvailable && (
            <Notice tone="warning">
              Nobody else here has an item to trade yet. Ask people to open their box, then try again.
            </Notice>
          )}
          <form action={getTradeQuest}>
            <input type="hidden" name="event_id" value={eventId} />
            <SubmitButton pendingText="Finding…">
              <Target aria-hidden="true" size={18} />
              Get my trade quest
            </SubmitButton>
          </form>
        </div>
      ) : done ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="w-40 shrink-0">
            <ListingTile listing={quest} />
          </div>
          <p className="flex items-center gap-2 text-xl font-extrabold text-success">
            <CheckCircle2 aria-hidden="true" size={28} />
            Quest complete! The {quest.title.split(" · ")[0]} is yours.
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-[12rem_1fr]">
          <ListingTile listing={quest} />
          <div className="space-y-4">
            <p className="text-2xl font-extrabold">Trade for the {quest.title.split(" · ")[0]}</p>
            <div className="space-y-1">
              <p className="text-xs font-extrabold uppercase tracking-wide text-muted">It belongs to</p>
              <Link href={`/u/${quest.owner.username}`} className="flex items-center gap-3 hover:underline">
                <Avatar path={quest.owner.avatar_path} name={quest.owner.display_name} size={56} />
                <span>
                  <span className="block text-xl font-extrabold">{quest.owner.display_name}</span>
                  {quest.owner.location && (
                    <span className="flex items-center gap-1 text-sm text-muted">
                      <MapPin aria-hidden="true" size={14} />
                      {quest.owner.location}
                    </span>
                  )}
                </span>
              </Link>
            </div>
            <p className="rounded-2xl bg-cream p-3 text-sm">
              Find them in the room and ask <strong>“Are you {quest.owner.display_name}?”</strong> Then make the
              offer together and both tap Confirm swap.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/listings/${quest.id}/offer`} className={buttonClasses("primary")}>
                <ArrowLeftRight aria-hidden="true" size={18} />
                Make an offer
              </Link>
              <NameCardButton name={me.display_name} avatarPath={me.avatar_path} location={me.location} />
            </div>
          </div>
        </div>
      )}

      {hunters.length > 0 && (
        <div className="space-y-2 rounded-2xl bg-warning-soft p-3">
          <p className="flex items-center gap-1.5 text-sm font-extrabold">
            <Eye aria-hidden="true" size={16} />
            Looking for you
          </p>
          <ul className="space-y-1.5">
            {hunters.map((h) => (
              <li key={h.user_id} className="flex items-center gap-2 text-sm">
                <Avatar path={h.hunter.avatar_path} name={h.hunter.display_name} size={28} />
                <span>
                  <strong>{h.hunter.display_name}</strong> wants your {h.listing.title.split(" · ")[0]}. Wave hi!
                </span>
              </li>
            ))}
          </ul>
          {!quest && <NameCardButton name={me.display_name} avatarPath={me.avatar_path} location={me.location} />}
        </div>
      )}
    </section>
  );
}
