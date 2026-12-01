import { Gift, PackageOpen, Palette, Store, Trophy, type LucideIcon } from "lucide-react";
import type { Enums } from "@/lib/database.types";

export type EventType = Enums<"event_type">;
export type EventStatus = Enums<"event_status">;

/**
 * Everything the app needs to know about each kind of community event:
 * its name, icon, a one-line pitch, its 3 steps (shown as a timeline on the
 * event page), and what the "add" button says.
 */
export const EVENT_TYPES: Record<
  EventType,
  {
    label: string;
    icon: LucideIcon;
    tagline: string;
    /** One sentence per step (shown above that step's section). */
    steps: string[];
    /** Short labels for the 3 points on the event's timeline. */
    stepLabels: [string, string, string];
    addLabel: string;
    defaultTitle: string;
    usesTheme: boolean;
    color: { bg: string; fg: string };
  }
> = {
  swap_meet: {
    label: "Swap Meet",
    icon: Store,
    tagline: "Meet up and trade face to face. Everyone gets a trade quest.",
    steps: [
      "Bring an item: put something you'll trade on the table.",
      "Get your trade quest: one item to hunt for, owned by someone in the room.",
      "Find them, say hi (“Are you Maya?”) and trade face to face.",
    ],
    stepLabels: ["Bring an item", "Get your quest", "Meet & trade"],
    addLabel: "Bring an item",
    defaultTitle: "Swap Meet",
    usesTheme: false,
    color: { bg: "#e8eefb", fg: "#2448ad" },
  },
  mystery_swap: {
    label: "Mystery Swap",
    icon: Gift,
    tagline: "Everyone puts one item in a secret pool. Shuffle, reveal, surprise!",
    steps: [
      "Put ONE of your items in the secret pool.",
      "Wait for the host to tap “Shuffle & reveal”.",
      "See what you got! Nobody gets their own item back.",
    ],
    stepLabels: ["Add an item", "Shuffle", "See what you got"],
    addLabel: "Put an item in the pool",
    defaultTitle: "Mystery Swap",
    usesTheme: false,
    color: { bg: "#f1e8fb", fg: "#6b2fb3" },
  },
  unboxing_party: {
    label: "Unboxing Party",
    icon: PackageOpen,
    tagline: "Open blind boxes together and post what you pulled.",
    steps: [
      "Open your blind box.",
      "Post a photo of what you pulled.",
      "Heart your favourite pulls.",
    ],
    stepLabels: ["Open a box", "Post your pull", "Heart pulls"],
    addLabel: "Post your pull",
    defaultTitle: "Unboxing Party",
    usesTheme: false,
    color: { bg: "#fff4d6", fg: "#8a5a00" },
  },
  showcase_contest: {
    label: "Showcase Contest",
    icon: Trophy,
    tagline: "Enter your best item. Everyone gets one vote. Most votes wins.",
    steps: [
      "Enter ONE item you're proud of.",
      "Vote for your favourite. Everyone gets one vote.",
      "When the host ends it, the most votes wins the crown.",
    ],
    stepLabels: ["Enter an item", "Vote", "Winner"],
    addLabel: "Enter an item",
    defaultTitle: "Showcase Contest",
    usesTheme: true,
    color: { bg: "#fdecef", fg: "#a1264a" },
  },
  theme_day: {
    label: "Themed Trading Day",
    icon: Palette,
    tagline: "A trading day with a theme. Only matching items on the shelf.",
    steps: [
      "Check today's theme at the top.",
      "Put your items that fit the theme on the shelf.",
      "Browse the shelf and make offers.",
    ],
    stepLabels: ["Check the theme", "Add to the shelf", "Make offers"],
    addLabel: "Add to the shelf",
    defaultTitle: "Themed Trading Day",
    usesTheme: true,
    color: { bg: "#e6f4ea", fg: "#17663a" },
  },
};

export const EVENT_STATUS_LABEL: Record<EventStatus, { label: string; className: string }> = {
  upcoming: { label: "Upcoming", className: "bg-accent-soft text-accent" },
  live: { label: "Live now", className: "bg-success text-white" },
  ended: { label: "Ended", className: "bg-cream text-muted" },
};

export function isEventType(value: unknown): value is EventType {
  return typeof value === "string" && value in EVENT_TYPES;
}
