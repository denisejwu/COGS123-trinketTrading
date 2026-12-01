import { notFound, redirect } from "next/navigation";
import { requireUserId } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/listings";
import { createClient } from "@/lib/supabase/server";

/**
 * Old "swap room" links (notifications, bookmarks) now open the offer
 * page, where confirming the swap happens.
 */
export default async function SwapRoomRedirect({ params }: PageProps<"/trades/[id]">) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  await requireUserId();

  const supabase = await createClient();
  const { data } = await supabase.from("trades").select("offer_id").eq("id", id).maybeSingle();
  if (!data) notFound();
  redirect(`/offers/${data.offer_id}`);
}
