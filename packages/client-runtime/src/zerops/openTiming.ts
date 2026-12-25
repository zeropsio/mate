/**
 * **openTiming** times each opening of a page: from its start (the document's own start, a door's
 * press, else the route change) to the first paint of its words. A conversation's words are its
 * messages, with the Mate's ticket, its dial and the synchronized history on the way. Each finished
 * opening is told once. HQ writes it as its `conversation opened` or `page opened` line
 * (`zeropsio/mate-hq:spec/live.md`, O1).
 *
 * `openStep` decides on literals; `openTiming` is the page's one timer the marks reach.
 */
import type { HqOpenKind } from "@t3tools/shared/hqStream";

/** What the timer is told, as it happens; the timer adds the instant. */
export type OpenMark =
  /**
   * The document's own start: a first load or a reload. `start` is before 0 where the document took
   * the place of one the person already waited on.
   */
  | {
      readonly kind: "page";
      readonly load: "cold" | "warm";
      readonly at: OpenPlace;
      readonly start?: number;
    }
  | { readonly kind: "route"; readonly at: OpenPlace }
  /** The organization shown; another one than before starts an opening of the page. */
  | { readonly kind: "organization"; readonly orgId: string }
  /** The organization's first complete navigation. */
  | { readonly kind: "menu"; readonly orgId: string }
  /** The app's code ran and can draw. */
  | { readonly kind: "draw" }
  /** A door pressed for a Mate that is up, opening its conversation through the Mate's page. */
  | { readonly kind: "door"; readonly projectId: string }
  /** The person is asked to sign in: what they type is no wait of a page. */
  | { readonly kind: "sign-in" }
  /** The Mate's page shows a Mate still being born: its wait is a birth, not an opening. */
  | { readonly kind: "born" }
  | ({ readonly kind: "ticket" } & MateAt)
  | ({ readonly kind: "connected" } & MateAt)
  | { readonly kind: "disconnected"; readonly environmentId: string }
  | ({ readonly kind: "synchronized" } & Conversation)
  /** A conversation's messages were painted. */
  | ({ readonly kind: "paint" } & Conversation)
  /** Another page's words were painted; `last` names the part of it that stood last. */
  | { readonly kind: "words"; readonly route: string; readonly last?: string }
  /** Out of sight an opening measures no waiting person: none starts and none goes on. */
  | { readonly kind: "hidden" }
  | { readonly kind: "shown" };

type Mate = { readonly orgId: string; readonly projectId: string };
type MateAt = Mate & { readonly environmentId: string };
type Conversation = { readonly environmentId: string; readonly threadId: string };

export type OpenPlace = {
  /** The route's pattern, never the address with its ids. */
  readonly route: string;
  /** The address itself, which tells two pages of one route apart; it is never told. */
  readonly path?: string;
  readonly conversation?: Conversation;
  /** The route only leads to the page the person asked for, which takes its opening over. */
  readonly leads?: true;
  /** The Mate whose own page it is. */
  readonly projectId?: string;
};

/** One finished opening; a leg is absent when the opening did not wait on it. */
export type OpenRecord = {
  readonly orgId: string | null;
  readonly projectId?: string;
  readonly route: string;
  readonly kind: HqOpenKind;
  readonly ms: number;
  readonly ticketMs?: number;
  readonly dialMs?: number;
  readonly syncMs?: number;
  readonly drawMs?: number;
  readonly menuMs?: number;
  /** The part of the page that was on its way the longest, by its surface's name. */
  readonly last?: string;
};

type Open = {
  readonly place: OpenPlace;
  readonly kind: HqOpenKind;
  readonly start: number;
  readonly ticketAt?: number;
  readonly dialAt?: number;
  readonly syncAt?: number;
  /** Its words were painted before the page knew whose conversation it is. */
  readonly paintAt?: number;
};

/** An opening whose page is named later: its start and the legs on the way. */
type Way = {
  /** The Mate pressed; null where an address leads on. */
  readonly projectId: string | null;
  readonly kind: HqOpenKind;
  readonly start: number;
  /** Each environment's first ticket since the start: which is this Mate's shows with its page. */
  readonly tickets: ReadonlyMap<string, number>;
  readonly dials: ReadonlyMap<string, number>;
  /** The first conversation whose history synchronized since the start. */
  readonly synced?: Conversation & { readonly at: number };
};

export type OpenTimingState = {
  readonly at: OpenPlace | null;
  /** The opening being timed, until its words. */
  readonly open: Open | null;
  readonly way: Way | null;
  readonly hidden: boolean;
  /** Each Mate the page got a ticket for, by environment, those it linked and those linked now. */
  readonly known: ReadonlyMap<string, Mate>;
  readonly reached: ReadonlySet<string>;
  readonly linked: ReadonlySet<string>;
  /** The organization shown, and when each one's menu first stood. */
  readonly orgId: string | null;
  readonly menus: ReadonlyMap<string, number>;
  readonly drawAt: number | null;
};

/** The most an opening is timed: HQ takes none longer (its `opened` frame's bound). */
export const OPEN_MAX_MS = 600_000;

export const OPEN_TIMING_START: OpenTimingState = {
  at: null,
  open: null,
  way: null,
  hidden: false,
  known: new Map(),
  reached: new Set(),
  linked: new Set(),
  orgId: null,
  menus: new Map(),
  drawAt: null,
};

const sameConversation = (a: Conversation | undefined, b: Conversation | undefined) =>
  a !== undefined &&
  b !== undefined &&
  a.environmentId === b.environmentId &&
  a.threadId === b.threadId;

/** One conversation is one place under each of its addresses; another page is its address. */
const samePlace = (a: OpenPlace | null, b: OpenPlace) =>
  a !== null &&
  (a.conversation === undefined && b.conversation === undefined
    ? a.route === b.route && a.path === b.path
    : sameConversation(a.conversation, b.conversation));

/** An opening made in the page: its Mate still linked, linked before, or never linked. */
const mateKind = (state: OpenTimingState, environmentId: string): HqOpenKind =>
  state.linked.has(environmentId) ? "held" : state.reached.has(environmentId) ? "back" : "first";

/** For a page that is no conversation the kind speaks of its organization. */
const pageKind = (state: OpenTimingState): HqOpenKind =>
  state.orgId !== null && state.menus.has(state.orgId) ? "held" : "first";

/** The environment the page knows a project's Mate in, if it does. */
function environmentOf(state: OpenTimingState, projectId: string): string | undefined {
  for (const [environmentId, mate] of state.known)
    if (mate.projectId === projectId) return environmentId;
  return undefined;
}

const kindOfMate = (state: OpenTimingState, projectId: string): HqOpenKind => {
  const environmentId = environmentOf(state, projectId);
  return environmentId === undefined ? "first" : mateKind(state, environmentId);
};

const kindOf = (state: OpenTimingState, { conversation, projectId }: OpenPlace): HqOpenKind =>
  conversation !== undefined
    ? mateKind(state, conversation.environmentId)
    : projectId !== undefined
      ? kindOfMate(state, projectId)
      : pageKind(state);

/** A way that reaches a Mate's own page is that Mate's from then on. */
const wayThrough = (state: OpenTimingState, way: Way, { projectId }: OpenPlace): Way =>
  projectId === undefined || way.projectId !== null
    ? way
    : {
        ...way,
        projectId,
        kind: way.kind === "cold" || way.kind === "warm" ? way.kind : kindOfMate(state, projectId),
      };

function begin(
  state: OpenTimingState,
  place: OpenPlace,
  kind: HqOpenKind,
  start: number,
): Pick<OpenTimingState, "open" | "way"> {
  if (state.hidden) return { open: null, way: null };
  if (place.leads === true)
    return {
      open: null,
      way: {
        projectId: place.projectId ?? null,
        kind,
        start,
        tickets: new Map(),
        dials: new Map(),
      },
    };
  const linked =
    place.conversation !== undefined && state.linked.has(place.conversation.environmentId);
  // A Mate linked when the opening starts needs no ticket or dial: both legs are 0.
  return {
    open: { place, kind, start, ...(linked ? { ticketAt: start, dialAt: start } : {}) },
    way: null,
  };
}

/** The opening a way started, once it reaches its page; null when the page is another's. */
function fromWay(state: OpenTimingState, way: Way, place: OpenPlace): Open | null {
  const at = place.conversation;
  if (at === undefined)
    return way.projectId === null ? { place, kind: way.kind, start: way.start } : null;
  const mate = state.known.get(at.environmentId);
  if (way.projectId !== null && mate !== undefined && mate.projectId !== way.projectId) return null;
  const held = way.kind === "held";
  const ticketAt = held ? way.start : way.tickets.get(at.environmentId);
  const dialAt = held ? way.start : way.dials.get(at.environmentId);
  const syncAt = sameConversation(way.synced, at) ? way.synced?.at : undefined;
  return {
    place,
    kind: way.kind,
    start: way.start,
    ...(ticketAt === undefined ? {} : { ticketAt }),
    ...(dialAt === undefined ? {} : { dialAt }),
    ...(syncAt === undefined ? {} : { syncAt }),
  };
}

const leg = (open: Open, at: number | null | undefined, words: number) =>
  at === undefined || at === null || at > words
    ? undefined
    : Math.max(0, Math.round(at - open.start));

/** What an opening was, its words painted at `words`; null for one longer than HQ takes. */
function recordOf(
  state: OpenTimingState,
  open: Open,
  words: number,
  mate: Mate | undefined,
): OpenRecord | null {
  const ms = Math.round(words - open.start);
  if (ms > OPEN_MAX_MS) return null;
  const orgId = mate?.orgId ?? state.orgId;
  const ticketMs = leg(open, open.ticketAt, words);
  const dialMs = leg(open, open.dialAt, words);
  const syncMs = leg(open, open.syncAt, words);
  const drawMs = leg(open, state.drawAt, words);
  const menuMs = leg(open, orgId === null ? null : state.menus.get(orgId), words);
  return {
    orgId,
    ...(mate === undefined ? {} : { projectId: mate.projectId }),
    route: open.place.route,
    kind: open.kind,
    ms,
    ...(ticketMs === undefined ? {} : { ticketMs }),
    ...(dialMs === undefined ? {} : { dialMs }),
    ...(syncMs === undefined ? {} : { syncMs }),
    ...(drawMs === undefined ? {} : { drawMs }),
    ...(menuMs === undefined ? {} : { menuMs }),
  };
}

/** An opening that ends as its Mate stays unknown is told as its page's, without a project. */
const unknownMates = (state: OpenTimingState): OpenRecord | null =>
  state.open?.paintAt === undefined
    ? null
    : recordOf(state, state.open, state.open.paintAt, undefined);

const firstAt = (at: ReadonlyMap<string, number>, key: string, now: number) =>
  at.has(key) ? at : new Map(at).set(key, now);

/** One mark at an instant (ms since the document's start): the next state and the opening it ended. */
export function openStep(
  state: OpenTimingState,
  mark: OpenMark,
  now: number,
): { readonly state: OpenTimingState; readonly told: OpenRecord | null } {
  const same = { state, told: null };
  const { open, way } = state;
  switch (mark.kind) {
    case "page":
      return {
        state: { ...state, at: mark.at, ...begin(state, mark.at, mark.load, mark.start ?? 0) },
        told: null,
      };
    case "route": {
      if (samePlace(state.at, mark.at)) return same;
      const told = unknownMates(state);
      const { projectId } = mark.at;
      // The Mate's own page a press passes keeps the press; another Mate's starts its own.
      if (
        mark.at.leads === true &&
        way !== null &&
        (projectId === undefined || way.projectId === null || way.projectId === projectId)
      ) {
        const through = wayThrough(state, way, mark.at);
        return { state: { ...state, at: mark.at, open: null, way: through }, told };
      }
      const led = way === null ? null : fromWay(state, way, mark.at);
      if (led !== null) return { state: { ...state, at: mark.at, open: led, way: null }, told };
      const kind = kindOf(state, mark.at);
      return { state: { ...state, at: mark.at, ...begin(state, mark.at, kind, now) }, told };
    }
    case "organization": {
      if (state.orgId === mark.orgId) return same;
      const next = { ...state, orgId: mark.orgId };
      const page = state.at;
      if (state.orgId === null || page === null || page.conversation !== undefined)
        return { state: next, told: null };
      const kind = state.menus.has(mark.orgId) ? "back" : "first";
      return {
        state:
          open === null
            ? { ...next, ...begin(next, page, kind, now) }
            : { ...next, open: { ...open, kind } },
        told: null,
      };
    }
    case "menu":
      return state.menus.has(mark.orgId)
        ? same
        : { state: { ...state, menus: firstAt(state.menus, mark.orgId, now) }, told: null };
    case "draw":
      return { state: { ...state, drawAt: now }, told: null };
    case "door": {
      if (state.hidden) return same;
      const kind = kindOfMate(state, mark.projectId);
      const pressed: Way = {
        projectId: mark.projectId,
        kind,
        start: now,
        tickets: new Map(),
        dials: new Map(),
      };
      return { state: { ...state, open: null, way: pressed }, told: unknownMates(state) };
    }
    case "sign-in":
      return { state: { ...state, open: null, way: null }, told: null };
    case "born":
      return way === null ? same : { state: { ...state, way: null }, told: null };
    case "ticket":
    case "connected": {
      const { environmentId, orgId, projectId } = mark;
      const mate = { orgId, projectId };
      const known = new Map(state.known).set(environmentId, mate);
      const connected = mark.kind === "connected";
      const next: OpenTimingState = {
        ...state,
        known,
        ...(connected
          ? {
              reached: new Set(state.reached).add(environmentId),
              linked: new Set(state.linked).add(environmentId),
            }
          : {}),
        way:
          way === null
            ? null
            : connected
              ? { ...way, dials: firstAt(way.dials, environmentId, now) }
              : { ...way, tickets: firstAt(way.tickets, environmentId, now) },
      };
      if (open === null || open.place.conversation?.environmentId !== environmentId)
        return { state: next, told: null };
      if (open.paintAt !== undefined)
        return { state: { ...next, open: null }, told: recordOf(next, open, open.paintAt, mate) };
      const timed = connected
        ? { ...open, dialAt: open.dialAt ?? now }
        : { ...open, ticketAt: open.ticketAt ?? now };
      return { state: { ...next, open: timed }, told: null };
    }
    case "disconnected": {
      if (!state.linked.has(mark.environmentId)) return same;
      const linked = new Set(state.linked);
      linked.delete(mark.environmentId);
      return { state: { ...state, linked }, told: null };
    }
    case "synchronized":
      if (way !== null && way.synced === undefined) {
        const synced = { environmentId: mark.environmentId, threadId: mark.threadId, at: now };
        return { state: { ...state, way: { ...way, synced } }, told: null };
      }
      if (open === null || !sameConversation(open.place.conversation, mark)) return same;
      if (open.syncAt !== undefined) return same;
      return { state: { ...state, open: { ...open, syncAt: now } }, told: null };
    case "paint": {
      if (open === null || open.paintAt !== undefined) return same;
      if (!sameConversation(open.place.conversation, mark)) return same;
      const mate = state.known.get(mark.environmentId);
      if (mate === undefined)
        return { state: { ...state, open: { ...open, paintAt: now } }, told: null };
      return { state: { ...state, open: null }, told: recordOf(state, open, now, mate) };
    }
    case "words": {
      if (open === null || open.place.conversation !== undefined) return same;
      if (open.place.route !== mark.route) return same;
      const record = recordOf(state, open, now, undefined);
      return {
        state: { ...state, open: null },
        told: record === null || mark.last === undefined ? record : { ...record, last: mark.last },
      };
    }
    case "hidden":
      return {
        state: { ...state, hidden: true, open: null, way: null },
        told: unknownMates(state),
      };
    case "shown":
      return state.hidden ? { state: { ...state, hidden: false }, told: null } : same;
  }
}

/** Whom an opening asks: HQ, Zerops, a Mate, or the web for one of its files. */
export type OpenAsked = "hq" | "zerops" | "mate" | "file";

/** What an opening asked before its words, as HQ's `opened` frame names it. */
export type OpenAsks = {
  readonly hqAsks: number;
  readonly zeropsAsks: number;
  readonly mateAsks: number;
  readonly files: number;
};

/** The openings finished while nobody listened, kept for the first listener; older ones go. */
const UNTOLD_MAX = 8;
/** The questions kept for an opening's count; older ones go. */
const ASKS_MAX = 4_000;
/** The most HQ takes of one count (its `opened` frame's bound): above it HQ closes the socket. */
const COUNT_MAX = 100_000;
/** A request is known to the browser's list once answered: the count waits this long for the last ones. */
const COUNT_AFTER_MS = 1_000;

export function makeOpenTiming(
  now: () => number,
  // @effect-diagnostics-next-line globalTimers:off -- the page's own clock, no Effect runtime.
  later: (then: () => void, ms: number) => void = (then, ms) => void setTimeout(then, ms),
) {
  let state = OPEN_TIMING_START;
  let listener: ((record: OpenRecord & OpenAsks) => void) | null = null;
  const untold: Array<OpenRecord & OpenAsks> = [];
  let asks: Array<{ readonly who: OpenAsked; readonly at: number; readonly times: number }> = [];
  const countOf = (who: OpenAsked, from: number, to: number) =>
    asks.reduce(
      (sum, ask) =>
        ask.who === who && ask.at >= from && ask.at <= to
          ? Math.min(sum + ask.times, COUNT_MAX)
          : sum,
      0,
    );
  const tell = (record: OpenRecord, words: number) => {
    const from = words - record.ms - 1;
    const counted = {
      ...record,
      hqAsks: countOf("hq", from, words),
      zeropsAsks: countOf("zerops", from, words),
      mateAsks: countOf("mate", from, words),
      files: countOf("file", from, words),
    };
    if (listener !== null) return listener(counted);
    untold.push(counted);
    if (untold.length > UNTOLD_MAX) untold.shift();
  };
  return {
    mark: (mark: OpenMark) => {
      const at = now();
      const words = state.open?.paintAt ?? at;
      const next = openStep(state, mark, at);
      state = next.state;
      const { told } = next;
      if (told === null) return;
      // A page going away has no later.
      if (mark.kind === "hidden") tell(told, words);
      else later(() => tell(told, words), COUNT_AFTER_MS);
    },
    /** Questions the page asked at an instant of its own clock, now by default. */
    asked: (who: OpenAsked, times = 1, at = now()) => {
      asks.push({ who, at, times });
      if (asks.length > ASKS_MAX) asks = asks.slice(-ASKS_MAX / 2);
    },
    /** The route whose words the timer waits for; null while it waits for none of a page's. */
    waitsFor: (): string | null =>
      state.open === null || state.open.place.conversation !== undefined
        ? null
        : state.open.place.route,
    /** The one listener the finished openings go to, those kept first; it returns its release. */
    tell: (to: (record: OpenRecord & OpenAsks) => void) => {
      listener = to;
      for (const record of untold.splice(0)) to(record);
      return () => {
        if (listener === to) listener = null;
      };
    },
  };
}

/** The page's timer: instants on the document's own clock, its start at 0. */
export const openTiming = makeOpenTiming(() => performance.now());
