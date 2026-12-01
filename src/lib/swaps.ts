import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { TradeStatus } from "@/lib/types";

/**
 * The swap part of an accepted offer: who has confirmed, and the reviews
 * once it's complete. (The deal itself and the chat come from
 * getNegotiation.) Returns null if the trade doesn't exist or isn't yours.
 */
export async function getSwapState(tradeId: string, myId: string) {
  const supabase = await createClient();
  const [{ data: trade }, { data: reviewRows }] = await Promise.all([
    supabase
      .from("trades")
      .select("id, status, sender_id, sender_confirmed_at, recipient_confirmed_at")
      .eq("id", tradeId)
      .maybeSingle(),
    supabase.from("reviews").select("reviewer_id, rating, tags, comment").eq("trade_id", tradeId),
  ]);
  if (!trade) return null;

  const iAmSender = trade.sender_id === myId;
  return {
    id: trade.id,
    status: trade.status as TradeStatus,
    iConfirmed: Boolean(iAmSender ? trade.sender_confirmed_at : trade.recipient_confirmed_at),
    theyConfirmed: Boolean(iAmSender ? trade.recipient_confirmed_at : trade.sender_confirmed_at),
    myReview: reviewRows?.find((r) => r.reviewer_id === myId) ?? null,
    theirReview: reviewRows?.find((r) => r.reviewer_id !== myId) ?? null,
  };
}

export type SwapState = NonNullable<Awaited<ReturnType<typeof getSwapState>>>;
