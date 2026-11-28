/**
 * A one-time tip that points at the notification bell ("You got an
 * offer! Tap the bell."). The starter pack turns it on; the bell shows it
 * until it's tapped. Stored in sessionStorage, so it lasts for this visit.
 */
const KEY = "tradity:bell-tip";
const EVENT = "tradity:bell-tip";

export function showBellTip() {
  sessionStorage.setItem(KEY, "1");
  window.dispatchEvent(new Event(EVENT));
}

export function hideBellTip() {
  sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

/** For useSyncExternalStore: re-check when the tip is turned on or off. */
export function subscribeBellTip(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function bellTipVisible() {
  return sessionStorage.getItem(KEY) === "1";
}
