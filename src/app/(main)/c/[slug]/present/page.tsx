import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CalendarDays, Crown, Users } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { CopyLinkButton } from "@/components/CopyLinkButton";
import { RoomLive } from "@/components/communities/RoomLive";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { buttonClasses } from "@/components/ui/button";
import { EVENT_STATUS_LABEL } from "@/lib/event-types";
import { sortEvents } from "@/lib/events";
import { claimEventHost } from "../../../events/actions";
import { requireUserId } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Room QR code" };

/**
 * The host screen: put this on a projector. People scan the QR code,
 * type their name and they're in. The counter and names update live.
 * The person running it can also claim the room's events here, which
 * makes them the host (only hosts see the start / end buttons).
 */
export default async function PresentRoomPage({ params }: PageProps<"/c/[slug]/present">) {
  const { slug } = await params;
  const myId = await requireUserId();
  const supabase = await createClient();

  const { data: community } = await supabase.from("communities").select("id, slug, name").eq("slug", slug).maybeSingle();
  if (!community) notFound();

  const [{ count }, { data: recent }, { data: eventRows }] = await Promise.all([
    supabase.from("community_members").select("user_id", { count: "exact", head: true }).eq("community_id", community.id),
    supabase
      .from("community_members")
      .select("joined_at, profile:profiles!community_members_user_id_fkey ( display_name, avatar_path )")
      .eq("community_id", community.id)
      .order("joined_at", { ascending: false })
      .limit(24),
    supabase
      .from("events")
      .select(
        `id, title, status, starts_at, host_id, created_by,
         hoster:profiles!events_host_id_fkey ( display_name ),
         creator:profiles!events_created_by_fkey ( display_name )`,
      )
      .eq("community_id", community.id)
      .neq("status", "ended")
      .limit(20),
  ]);
  const events = sortEvents(eventRows ?? []);

  // Build the join link from the address this page was opened on, so it
  // works the same on localhost and on Vercel.
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const joinUrl = `${proto}://${host}/join/${community.slug}`;
  // The QR code is drawn as an SVG on the server (a trusted library, not user input).
  const qrSvg = await QRCode.toString(joinUrl, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

  const people = (recent ?? []).map(
    (r) => r.profile as unknown as { display_name: string; avatar_path: string | null },
  );

  return (
    <div className="space-y-6">
      <RoomLive communityId={community.id} />
      <Link href={`/c/${community.slug}`} className="text-sm font-bold text-accent hover:underline">
        ← Back to {community.name}
      </Link>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,28rem)_1fr]">
        <section className="space-y-4 rounded-3xl border border-line bg-card p-6 text-center">
          <p className="text-sm font-bold uppercase tracking-wide text-muted">Scan to join</p>
          <h1 className="text-3xl font-extrabold">{community.name}</h1>
          <div
            role="img"
            aria-label={`QR code that opens ${joinUrl}`}
            className="mx-auto w-full max-w-sm rounded-2xl bg-white p-3 [&_svg]:h-auto [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: qrSvg }}
          />
          <div className="space-y-2 rounded-2xl bg-cream p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">On a laptop? Go to</p>
            <p className="break-all text-lg font-extrabold text-accent">{joinUrl}</p>
            <CopyLinkButton url={joinUrl} />
          </div>
          <p className="text-xs text-muted">
            Phones: scan the code. Laptops: type or paste the link. Then type a name, and you&apos;re in. No email or
            password. Each browser is one person.
          </p>
        </section>

        <section aria-labelledby="people-heading" className="space-y-4 rounded-3xl border border-line bg-card p-6">
          <h2 id="people-heading" className="flex items-center gap-2 text-2xl font-extrabold" aria-live="polite">
            <Users aria-hidden="true" size={28} className="text-accent" />
            {count ?? 0} {count === 1 ? "person" : "people"} in the room
          </h2>
          <p className="text-sm text-muted">Newest first. This updates by itself as people join.</p>
          <ul className="flex flex-wrap gap-2">
            {people.map((person, index) => (
              <li
                key={`${person.display_name}-${index}`}
                className="inline-flex items-center gap-2 rounded-full bg-cream px-3 py-1.5 text-sm font-bold"
              >
                <Avatar path={person.avatar_path} name={person.display_name} size={24} />
                {person.display_name}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {events.length > 0 && (
        <section aria-labelledby="host-heading" className="space-y-3 rounded-3xl border border-line bg-card p-6">
          <div>
            <h2 id="host-heading" className="flex items-center gap-2 text-xl font-extrabold">
              <CalendarDays aria-hidden="true" size={22} className="text-accent" />
              Events in this room
            </h2>
            <p className="text-sm text-muted">
              Running the session? Host an event to get its Start / End buttons. Only the host sees them.
            </p>
          </div>
          <ul className="divide-y divide-line">
            {events.map((event) => {
              const hostId = event.host_id ?? event.created_by;
              const hostName = (event.hoster ?? event.creator)?.display_name;
              const status = EVENT_STATUS_LABEL[event.status];
              return (
                <li key={event.id} className="flex flex-wrap items-center gap-3 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span>
                  <span className="min-w-0 flex-1 font-bold">{event.title}</span>
                  {hostId === myId ? (
                    <Link href={`/events/${event.id}`} className={buttonClasses("primary")}>
                      <Crown aria-hidden="true" size={16} />
                      You host this: open
                    </Link>
                  ) : hostId ? (
                    <span className="text-sm text-muted">Hosted by {hostName ?? "someone"}</span>
                  ) : (
                    <form action={claimEventHost}>
                      <input type="hidden" name="event_id" value={event.id} />
                      <input type="hidden" name="slug" value={community.slug} />
                      <SubmitButton variant="secondary" pendingText="…">
                        Host this
                      </SubmitButton>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
