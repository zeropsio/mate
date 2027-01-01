/** Whether this device rings by itself or leaves it to HQ, and what a load keeps, pure (`bellDevice.ts`). */
import type { CrewAttentionKind } from "@t3tools/contracts";
import type { HqBellView } from "@t3tools/shared/hqIntake";

import type { BellAbility } from "./bellRingers";
import type { openCrewWait } from "./waitingOpens";

/**
 * Whether HQ's ring is heard on the device kept under `kept`: a browser shows none without its
 * person's leave, while the iPhone app (`permission` null) rings through the phone. `view` is HQ's own
 * list, where it is read: a device removed in another place rings no more, whatever is kept here.
 */
export const ringHeard = (
  kept: string | null,
  permission: NotificationPermission | null,
  view: { readonly devices: ReadonlyArray<{ readonly id: string }> } | undefined,
): boolean =>
  kept !== null &&
  (permission === null || permission === "granted") &&
  (view === undefined || view.devices.some(({ id }) => id === kept));

/**
 * Whether this device's notifications are on, for Settings and the menu alike, and what stops them:
 * `blocked` by the person in the device's own settings, `unable` where it has none to show.
 */
export function deviceBell({
  ability,
  permission,
  alerts,
  heard,
}: {
  readonly ability: BellAbility;
  /** What this window may show by itself, `null` where it shows none. */
  readonly permission: NotificationPermission | null;
  /** The person chose this window's own notifications. */
  readonly alerts: boolean;
  /** HQ's ring is heard here (`ringHeard`). */
  readonly heard: boolean;
}) {
  // A window with no worker (the desktop app) rings by itself, for as long as it is open.
  const byWindow = ability === "none" && permission !== null;
  const stopped =
    ability === "blocked" || (byWindow && permission === "denied")
      ? "blocked"
      : ability === "none" && !byWindow
        ? "unable"
        : null;
  // The browser shows nothing it was refused, whatever HQ still lists.
  return { byWindow, stopped, on: stopped === null && (heard || alerts) } as const;
}

/** HQ forgets a device not seen for this long (mate-hq `spec/bell.md`). */
const DEVICE_LIFE_MS = 60 * 24 * 60 * 60_000;

/**
 * `keep`: HQ hears of the device again, with a new address where the device dropped the old one. `removed`: its address still stands and HQ no longer lists it, so the person removed it in
 * another place, and a load must not bring it back. A device both signed out here and removed there
 * rings again once its person signs in on it: HQ drops a dead address the same way, so the two look
 * alike.
 */
export function bellUpkeep(input: {
  readonly kept: { readonly id: string; readonly keptAtEpochMs: number };
  readonly ringing: boolean;
  readonly view: HqBellView;
  readonly nowEpochMs: number;
}): "keep" | "removed" {
  const { kept, ringing, view, nowEpochMs } = input;
  const listed = view.devices.some((device) => device.id === kept.id);
  const forgotten = nowEpochMs - kept.keptAtEpochMs >= DEVICE_LIFE_MS;
  return ringing && !listed && !forgotten ? "removed" : "keep";
}

/** The crew asks HQ rings for (mate-hq `spec/bell.md`). */
const crewPush: Readonly<Record<string, boolean>> = {
  "usage-limit": false,
  plan: true,
  question: true,
  chat: true,
  "show-on-dev": false,
  "ready-to-land": false,
  "review-wait": true,
  "landing-wait": true,
  parked: true,
  "agent-refused": true,
  "cant-start": true,
  conflict: true,
  "check-failed": true,
  "sent-back": true,
  stalled: true,
  "dependency-gone": true,
  "dependency-elsewhere": false,
  "nothing-planned": true,
  "stands-still": true,
  "finish-left": true,
  interrupted: true,
  "delivery-failed": false,
  "copy-missing": true,
  "conversation-copy": true,
  "deploy-unreadable": true,
  "draft-refused": false,
  "draft-follow-refused": true,
  "draft-copy-behind": false,
} satisfies Record<CrewAttentionKind | "agent-refused" | "chat", boolean>;

/** What rings: a crew's ask, or a chat's question or finished turn. */
type Ringing =
  | { readonly kind: "crew"; readonly wait: Parameters<typeof openCrewWait>[1] }
  | { readonly kind: "input" | "completion" };

export function localAlert(
  ring: Ringing,
  {
    foreground,
    sameThread,
    ringsHere,
    inApp,
    desktop,
    permitted,
    sound,
  }: {
    foreground: boolean;
    sameThread: boolean;
    ringsHere: boolean;
    inApp: boolean;
    desktop: boolean;
    permitted: boolean;
    sound: boolean;
  },
) {
  const need = ring.kind === "crew" ? ring.wait.need : undefined;
  const covered =
    need !== undefined && crewPush[need.kind === "row" ? need.row : need.kind] === true;
  const alerts = ringsHere ? ring.kind === "crew" && !covered : desktop;
  const notice = foreground
    ? inApp && !sameThread
      ? "inApp"
      : null
    : alerts && ring.kind !== "completion" && permitted
      ? "desktop"
      : null;
  // HQ rings once for all that a crew asks, and a phone may refuse to show it: what the person set
  // for an open Mate holds in front, and only a page behind leaves the sound to HQ (`ringsNow`).
  const own = foreground || !covered || !ringsHere || notice !== null;
  return { notice, sound: sound && (own || ("unlessRung" as const)) };
}
