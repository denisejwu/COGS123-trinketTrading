"use client";

import { useState } from "react";
import { IdCard, MapPin } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { buttonClasses } from "@/components/ui/button";

/**
 * "Show my name card": fills the screen with your picture and name in big
 * letters, so the person hunting for you can spot you across the room.
 */
export function NameCardButton({
  name,
  avatarPath,
  location,
}: {
  name: string;
  avatarPath: string | null;
  location: string | null;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClasses("secondary")}>
        <IdCard aria-hidden="true" size={18} />
        Show my name card
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Name card: ${name}`}
          className="fixed inset-0 z-[60] !m-0 flex flex-col items-center justify-center gap-6 bg-accent p-6 text-center text-white"
          onClick={() => setOpen(false)}
        >
          <span className="rounded-full bg-white p-2">
            <Avatar path={avatarPath} name={name} size={160} />
          </span>
          <p className="break-words text-6xl font-extrabold sm:text-8xl">{name}</p>
          {location && (
            <p className="inline-flex items-center gap-2 text-2xl font-bold text-white/90">
              <MapPin aria-hidden="true" size={24} />
              {location}
            </p>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-full bg-white/20 px-6 py-3 text-lg font-bold hover:bg-white/30"
          >
            Close
          </button>
        </div>
      )}
    </>
  );
}
