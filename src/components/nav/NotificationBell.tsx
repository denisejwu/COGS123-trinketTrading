"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { bellTipVisible, hideBellTip, subscribeBellTip } from "./bell-tip";

/**
 * The bell in the top bar. Starts with the unread count from the server,
 * then goes up live (Supabase Realtime) whenever a new notification arrives.
 * After the starter pack it also shows a one-time tip pointing at itself.
 */
export function NotificationBell({
  userId,
  initialUnread,
}: {
  userId: string;
  initialUnread: number;
}) {
  const pathname = usePathname();
  const [extra, setExtra] = useState(0);
  // A fresh count from the server (after navigating) replaces the live extras.
  const [baseline, setBaseline] = useState(initialUnread);
  if (baseline !== initialUnread) {
    setBaseline(initialUnread);
    setExtra(0);
  }
  const unread = initialUnread + extra;
  // The tip lives in sessionStorage (browser only), so the server says "no tip".
  const tip = useSyncExternalStore(
    subscribeBellTip,
    bellTipVisible,
    () => false,
  );
  // Once you've opened an offer or your notifications, the tip has done its job.
  useEffect(() => {
    if (pathname.startsWith("/offers/") || pathname === "/notifications") hideBellTip();
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let cancelled = false;
    (async () => {
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`notifications-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `user_id=eq.${userId}`,
          },
          () => setExtra((n) => n + 1),
        )
        .subscribe();
    })();
    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId]);

  // The wrapper and the link are both flex boxes: as a plain inline link,
  // the red count badge floated above the bell instead of sitting on it.
  return (
    <span className="relative flex">
      <Link
        href="/notifications"
        onClick={hideBellTip}
        aria-label={
          unread > 0 ? `Notifications (${unread} unread)` : "Notifications"
        }
        aria-current={pathname === "/notifications" ? "page" : undefined}
        className="relative flex rounded-full p-2 text-muted hover:bg-accent-soft hover:text-navy"
      >
        <Bell aria-hidden="true" size={22} />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white ${
              tip ? "animate-bounce-slow" : ""
            }`}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Link>
      {tip && (
        <span
          role="status"
          className="animate-pop-in absolute right-0 top-full z-40 mt-3 w-60 rounded-2xl bg-navy p-3 text-left text-sm font-bold text-white shadow-xl"
        >
          {/* Little arrow pointing up at the bell */}
          <span
            aria-hidden="true"
            className="absolute -top-1.5 right-[13px] h-3 w-3 rotate-45 bg-navy"
          />
          You got an offer! 🎉 Tap the bell to see it.
          <button
            type="button"
            onClick={hideBellTip}
            className="mt-2 block rounded-full bg-white/15 px-3 py-1 text-xs font-bold hover:bg-white/25"
          >
            Got it
          </button>
        </span>
      )}
    </span>
  );
}
