/**
 * **openTiming** times each conversation open of the page: from its start (the page's own start for
 * the conversation the page loads on, a door's press for the conversation the Mate's page hands
 * over to, else the route change) to the first paint of its messages,
 * with the Mate's ticket, its dial and the conversation's synchronized history on the way, and
 * tells each finished open once. HQ writes it as its `conversation opened` line
 * (`zeropsio/mate-hq:docs/operations/logging.md`), whose daily query gives open p50 and p90 by kind.
 *
 * `openStep` decides on literals; `openTiming` is the page's one timer the marks reach.
 */
import type { HqOpenKind } from "@t3tools/shared/hqStream";

/** What the timer is told, as it happens; the timer adds the instant. */
export type OpenMark =
  /** The page's own start, on the conversation it loads on if any: a first load or a reload. */
  | { readonly kind: "page"; readonly load: "cold" | "warm"; readonly at: OpenPlace | null }
  /** The page moved to a conversation, or away from any. */
  | { readonly kind: "route"; readonly at: OpenPlace | null }
  /** A door pressed for a Mate that is up, opening its conversation through the Mate's page. */
  | { readonly kind: "door"; readonly projectId: string }
  | { readonly kind: "ticket"; readonly environmentId: string }
  | {
      readonly kind: "connected";
      readonly environmentId: string;
      readonly orgId: string;
      readonly projectId: string;
    }
  | { readonly kind: "disconnected"; readonly environmentId: string }
  | { readonly kind: "synchronized"; readonly environmentId: string; readonly threadId: string }
  | { readonly kind: "paint"; readonly environmentId: string; readonly threadId: string }
  /** The page went out of sight: an open it was making measures no waiting person. */
  | { readonly kind: "hidden" };

export type OpenPlace = { readonly environmentId: string; readonly threadId: string };

/** One finished open, as HQ's `opened` frame carries it: each leg absent when it was not waited on. */
export type OpenRecord = {
  readonly orgId: string;
  readonly projectId: string;
  readonly kind: HqOpenKind;
  readonly ms: number;
  readonly ticketMs?: number;
  readonly dialMs?: number;
  readonly syncMs?: number;
};

type Mate = { readonly orgId: string; readonly projectId: string };

type Open = OpenPlace & {
  readonly kind: HqOpenKind;
  readonly start: number;
  readonly ticketAt?: number;
  readonly dialAt?: number;
  readonly syncAt?: number;
};

/** A press whose conversation the Mate's page names later: its start and the legs on the way. */
type Door = {
  readonly projectId: string;
  readonly kind: HqOpenKind;
  readonly start: number;
  /** Each environment's first ticket since the press: which is this Mate's shows at its dial. */
  readonly tickets: ReadonlyMap<string, number>;
  readonly dialAt?: number;
  /** The first conversation whose history synchronized since the press, which its page hands over to. */
  readonly synced?: OpenPlace & { readonly at: number };
};

export type OpenTimingState = {
  /** Where the page is: the conversation shown, or none. */
  readonly at: OpenPlace | null;
  /** The open being timed, until its paint. */
  readonly open: Open | null;
  /** The door pressed, until the page routes to a conversation or elsewhere. */
  readonly door: Door | null;
  /** Each Mate the page reached, by environment, and those linked now. */
  readonly reached: ReadonlyMap<string, Mate>;
  readonly linked: ReadonlySet<string>;
};

/** The most an open is timed: HQ takes no open longer (its `opened` frame's bound). */
export const OPEN_MAX_MS = 600_000;

export const OPEN_TIMING_START: OpenTimingState = {
  at: null,
  open: null,
  door: null,
  reached: new Map(),
  linked: new Set(),
};

const samePlace = (a: OpenPlace | null, b: OpenPlace | null) =>
  a !== null && b !== null && a.environmentId === b.environmentId && a.threadId === b.threadId;

/** An open made in the page: its Mate still linked, linked before, or never linked. */
const inPageKind = (state: OpenTimingState, environmentId: string): HqOpenKind =>
  state.linked.has(environmentId) ? "held" : state.reached.has(environmentId) ? "back" : "first";

/** The environment the page reached a project's Mate in, if it did. */
function environmentOf(state: OpenTimingState, projectId: string): string | undefined {
  for (const [environmentId, mate] of state.reached)
    if (mate.projectId === projectId) return environmentId;
  return undefined;
}

/** The open a door started, once the page reaches the conversation of the door's Mate. */
function fromDoor(state: OpenTimingState, door: Door, place: OpenPlace): Open | null {
  if (state.reached.get(place.environmentId)?.projectId !== door.projectId) return null;
  const ticketAt = door.kind === "held" ? door.start : door.tickets.get(place.environmentId);
  const dialAt = door.kind === "held" ? door.start : door.dialAt;
  const syncAt = samePlace(door.synced ?? null, place) ? door.synced?.at : undefined;
  return {
    ...place,
    kind: door.kind,
    start: door.start,
    ...(ticketAt === undefined ? {} : { ticketAt }),
    ...(dialAt === undefined ? {} : { dialAt }),
    ...(syncAt === undefined ? {} : { syncAt }),
  };
}

function begin(state: OpenTimingState, place: OpenPlace, kind: HqOpenKind, start: number): Open {
  // A Mate linked when the open starts needs no ticket or dial: both legs are 0.
  return state.linked.has(place.environmentId)
    ? { ...place, kind, start, ticketAt: start, dialAt: start }
    : { ...place, kind, start };
}

const leg = (open: Open, at: number | undefined, paint: number) =>
  at === undefined || at > paint ? undefined : Math.max(0, Math.round(at - open.start));

/** One mark at an instant (ms since the page's start): the next state and the open it finished. */
export function openStep(
  state: OpenTimingState,
  mark: OpenMark,
  now: number,
): { readonly state: OpenTimingState; readonly told: OpenRecord | null } {
  const same = { state, told: null };
  const open = state.open;
  switch (mark.kind) {
    case "page":
      return {
        state: {
          ...state,
          at: mark.at,
          open: mark.at === null ? null : begin(state, mark.at, mark.load, 0),
        },
        told: null,
      };
    case "route": {
      if (samePlace(state.at, mark.at)) return same;
      // The Mate's own page a door passes keeps the door; any conversation ends it.
      if (mark.at === null) return { state: { ...state, at: null, open: null }, told: null };
      const doored = state.door === null ? null : fromDoor(state, state.door, mark.at);
      return {
        state: {
          ...state,
          at: mark.at,
          door: null,
          open: doored ?? begin(state, mark.at, inPageKind(state, mark.at.environmentId), now),
        },
        told: null,
      };
    }
    case "door": {
      const environmentId = environmentOf(state, mark.projectId);
      const kind = environmentId === undefined ? "first" : inPageKind(state, environmentId);
      const door = { projectId: mark.projectId, kind, start: now, tickets: new Map() };
      return { state: { ...state, open: null, door }, told: null };
    }
    case "ticket": {
      const door = state.door;
      const doorTicket =
        door === null || door.tickets.has(mark.environmentId)
          ? door
          : { ...door, tickets: new Map(door.tickets).set(mark.environmentId, now) };
      if (open === null || open.environmentId !== mark.environmentId || open.ticketAt !== undefined)
        return doorTicket === door ? same : { state: { ...state, door: doorTicket }, told: null };
      return {
        state: { ...state, door: doorTicket, open: { ...open, ticketAt: now } },
        told: null,
      };
    }
    case "connected": {
      const reached = new Map(state.reached).set(mark.environmentId, {
        orgId: mark.orgId,
        projectId: mark.projectId,
      });
      const linked = new Set(state.linked).add(mark.environmentId);
      const dialed =
        open !== null && open.environmentId === mark.environmentId && open.dialAt === undefined
          ? { ...open, dialAt: now }
          : open;
      const door =
        state.door !== null &&
        state.door.projectId === mark.projectId &&
        state.door.dialAt === undefined
          ? { ...state.door, dialAt: now }
          : state.door;
      return { state: { ...state, reached, linked, open: dialed, door }, told: null };
    }
    case "disconnected": {
      if (!state.linked.has(mark.environmentId)) return same;
      const linked = new Set(state.linked);
      linked.delete(mark.environmentId);
      return { state: { ...state, linked }, told: null };
    }
    case "synchronized":
      if (state.door !== null && state.door.synced === undefined) {
        const synced = { environmentId: mark.environmentId, threadId: mark.threadId, at: now };
        return { state: { ...state, door: { ...state.door, synced } }, told: null };
      }
      if (!samePlace(open, mark) || open === null || open.syncAt !== undefined) return same;
      return { state: { ...state, open: { ...open, syncAt: now } }, told: null };
    case "paint": {
      if (!samePlace(open, mark) || open === null) return same;
      const mate = state.reached.get(open.environmentId);
      const ms = Math.round(now - open.start);
      const done = { ...state, open: null };
      // An open of no Mate the page reached names no project; a longer one HQ does not take.
      if (mate === undefined || ms > OPEN_MAX_MS) return { state: done, told: null };
      const ticketMs = leg(open, open.ticketAt, now);
      const dialMs = leg(open, open.dialAt, now);
      const syncMs = leg(open, open.syncAt, now);
      return {
        state: done,
        told: {
          ...mate,
          kind: open.kind,
          ms,
          ...(ticketMs === undefined ? {} : { ticketMs }),
          ...(dialMs === undefined ? {} : { dialMs }),
          ...(syncMs === undefined ? {} : { syncMs }),
        },
      };
    }
    case "hidden":
      return open === null && state.door === null
        ? same
        : { state: { ...state, open: null, door: null }, told: null };
  }
}

/** The opens finished while nobody listened, kept for the first listener; older ones go. */
const UNTOLD_MAX = 8;

export function makeOpenTiming(now: () => number) {
  let state = OPEN_TIMING_START;
  let listener: ((record: OpenRecord) => void) | null = null;
  const untold: OpenRecord[] = [];
  return {
    mark: (mark: OpenMark) => {
      const next = openStep(state, mark, now());
      state = next.state;
      if (next.told === null) return;
      if (listener !== null) return listener(next.told);
      untold.push(next.told);
      if (untold.length > UNTOLD_MAX) untold.shift();
    },
    /** The one listener the finished opens go to, those kept first; it returns its release. */
    tell: (to: (record: OpenRecord) => void) => {
      listener = to;
      for (const record of untold.splice(0)) to(record);
      return () => {
        if (listener === to) listener = null;
      };
    },
  };
}

/** The page's timer: instants on the page's own clock, its start at 0. */
export const openTiming = makeOpenTiming(() => performance.now());
