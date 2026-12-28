/**
 * The one call of this window. It keeps the call's time and what its surfaces show, and gives the
 * engine the hands with which the call acts in its conversation (`callHands.ts`).
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import { attend } from "~/zerops/browserSignals";

import {
  type Call,
  type CallAct,
  callAfter,
  type CallLapse,
  type CallWork,
  NEW_CALL,
} from "./call.logic";
import { type CallAround, changesTold, stillTrue } from "./callChanges";
import type { CallEnding, CallEngine, CallEvent, CallNews, ConnectCall } from "./callEngine";
import { BROWSER_CLOCK, type CallClock } from "./callClock";
import { type CallLevels, SILENCE } from "./callFigure";
import { callHands } from "./callHands";
import { newsOf, NOTHING_TOLD, standsNews } from "./callNews";
import { playCallSound } from "./callSounds";
import { asItStands, type CallStand } from "./callStand";
import { lastRun, type WorkNow } from "./callWork";

const SLOW_CONNECT_MS = 1000;
const SAID_STANDS_MS = 1500;
const RESTS_MS = 20_000;
const QUIET_END_MS = 300_000;
/** While the Mate works its person stays on the line for the end of it. */
const QUIET_WORK_END_MS = 1_800_000;
/** A window shared and forgotten: without a word of theirs for this long it is let go. */
const SHARED_QUIET_MS = 300_000;
const MOMENT_MS = { cut: 350, done: 1000 } as const;
/** The marks go home and the face sinks before the lane closes. */
const LEAVES_MS = 350;
/** Another view of the same conversation takes the call over within this. */
const MOVES_MS = 600;

/** Whose call it is and where it belongs. */
export interface CallPlace {
  readonly threadRef: ScopedThreadRef;
  readonly mateName: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly projectName: string | null;
}

export interface CallStart extends CallStand {
  readonly place: CallPlace;
  readonly connect: ConnectCall;
  /** Held in Czech: what it is told of the work is told so. */
  readonly czech: boolean;
  /** Where on the page the press stood: the face runs from there. */
  readonly from: number | null;
}

export interface CallSession extends CallStart {
  readonly call: Call;
  readonly levels: () => CallLevels;
  /** Tells when a voice can be heard. */
  readonly onSound: (listener: () => void) => () => void;
  readonly mute: (muted: boolean) => void;
  readonly end: () => void;
  readonly letSpeak: () => void;
  /** In a press: a window is shown to the Mate, or no more. */
  readonly share: (on: boolean) => void;
  readonly work: (work: CallWork) => void;
  /** The conversation as the page has it now: what is new in it is told. */
  readonly sees: (work: WorkNow) => void;
  /** What stands around the call now: told where it changed, and what became of a change said once. */
  readonly looks: (around: CallAround) => void;
  /** Another view draws its conversation now. */
  readonly movesTo: (stand: CallStand) => void;
  /** What happened in the work: said or known once nobody speaks. */
  readonly tell: (news: CallNews) => void;
}

/** The call on, or the one whose ending still stands. */
export const useCallStore = create<{
  readonly session: CallSession | null;
  /** Ended, with an order of its person still on its way out: its conversation is still read. */
  readonly finishing: CallSession | null;
}>(() => ({ session: null, finishing: null }));

/** Beside an order that did not leave, how the call ended matters less. */
const LOST_FIRST: ReadonlySet<CallEnding> = new Set([
  "pressed",
  "said",
  "not-restored",
  "quiet",
  "locked",
  "longest",
]);

type Timer = "shared" | "slow" | "said" | "rests" | "quiet" | "moment" | "leaves";

/** Calls a Mate; a call already on ends first: a person has one voice. */
export function startCall(start: CallStart, clock: CallClock = BROWSER_CLOCK): void {
  const before = useCallStore.getState().session;
  before?.end();
  /** Each takes its timer back. */
  const timers = new Map<Timer, () => void>();
  const listeners = new Set<() => void>();
  let engine: CallEngine | null = null;
  let stand: CallStand = start;
  let seen: WorkNow | null = null;
  let told = NOTHING_TOLD;
  /** What stands around, and what the voice was told of it: nothing at first. */
  let around: CallAround | null = null;
  let looked: string | null = null;
  const becameOf = changesTold(start.czech);
  /** The work its opening told it of; `null`: the page had not read it by then. */
  let openedWith: WorkNow | null = null;
  /** Until its last order has left: the link and the reading of the work go on in a hidden tab. */
  const wentAway = attend();

  const clear = (name: Timer) => {
    timers.get(name)?.();
    timers.delete(name);
  };
  const later = (name: Timer, ms: number, then: () => void) => {
    clear(name);
    timers.set(name, clock.after(ms, then));
  };
  const now = () => session.call;
  const apply = (change: CallEvent | CallLapse | CallAct) => {
    const call = callAfter(session.call, change);
    if (call === session.call) return;
    const was = session.call;
    session = { ...session, call };
    if (useCallStore.getState().session?.place === start.place) useCallStore.setState({ session });
    if (was.link === "connecting" && call.link === "live") playCallSound("on");
    if (was.message?.phase !== "sent" && call.message?.phase === "sent") playCallSound("sent");
    if (call.moment !== null && call.moment !== was.moment)
      later("moment", MOMENT_MS[call.moment], () => apply({ kind: "moment-over" }));
  };

  /** Somebody spoke or something moved: the quiet starts anew. */
  const stir = () => {
    later("rests", RESTS_MS, () => apply({ kind: "rests" }));
    later("quiet", QUIET_END_MS, () => {
      if (now().work === "none") return over("quiet");
      later("quiet", QUIET_WORK_END_MS - QUIET_END_MS, () => over("quiet"));
    });
  };

  const over = (why: Extract<CallEvent, { kind: "ended" }>["why"]) => {
    if (now().link === "ended") return;
    for (const name of timers.keys()) clear(name);
    const mine = ({ place }: CallSession) => place === start.place;
    const finishing = session;
    useCallStore.setState({ finishing });
    const byPerson = why === "pressed" || why === "said";
    void (engine?.end(why) ?? Promise.resolve(false)).finally(wentAway).then((lost) => {
      const { session: shown, finishing: last } = useCallStore.getState();
      if (last === finishing) useCallStore.setState({ finishing: null });
      if (!lost || !LOST_FIRST.has(why) || (shown !== null && !mine(shown))) return;
      clear("leaves");
      session = { ...session, call: { ...NEW_CALL, link: "ended", ending: "not-left" } };
      useCallStore.setState({ session });
    });
    apply({ kind: "ended", why });
    // The panel can lie over the bar that says why.
    playCallSound("off");
    if (!byPerson) return;
    later("leaves", LEAVES_MS, () => dismissCall(start));
  };

  const hear = (event: CallEvent) => {
    if (now().link === "ended") return;
    if (event.kind === "sound") {
      for (const listener of listeners) listener();
      return;
    }
    if (event.kind === "ended") return over(event.why);
    apply(event);
    stir();
    // Opened again after a lost line, a window keeps the time it was given.
    if (now().sight !== "on" && now().sight !== "opening") clear("shared");
    else if (event.kind === "you-speak" || !timers.has("shared"))
      later("shared", SHARED_QUIET_MS, () => engine?.share(false));
    switch (event.kind) {
      case "connected":
        clear("slow");
        standsNow();
        tellAround();
        return;
      case "mate-says":
        clear("said");
        return;
      case "mate-said": {
        const id = now().said?.id;
        if (id !== undefined)
          later("said", SAID_STANDS_MS, () => apply({ kind: "said-quiet", id }));
        return;
      }
      default:
        return;
    }
  };

  /** While the line is down nothing is compared: what came meanwhile is told once it is back. */
  const tellAround = () => {
    if (around === null || now().link !== "live") return;
    const { app, changes, text } = around;
    const still = changes === null ? {} : { still: stillTrue(app, changes) };
    const shown = JSON.stringify([text, still]);
    if (shown !== looked) {
      looked = shown;
      engine?.tell({ kind: "know", picture: true, text, ...still });
    }
    for (const news of changes === null ? [] : becameOf(app, changes)) engine?.tell(news);
  };

  /** Begun before the work was read, it is told how it stands once it is. */
  const standsNow = () => {
    if (openedWith !== null || seen === null) return;
    openedWith = seen;
    for (const news of standsNews(seen, { czech: start.czech, at: clock.now() }))
      engine?.tell(news);
  };

  let session: CallSession = {
    ...start,
    call: NEW_CALL,
    levels: () => engine?.levels() ?? SILENCE,
    onSound: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mute: (muted) => {
      engine?.mute(muted);
      apply({ kind: "mute", muted });
    },
    end: () => over("pressed"),
    letSpeak: () => {
      engine?.letSpeak();
      apply({ kind: "sound-out" });
    },
    share: (on) => engine?.share(on),
    work: (work) => {
      if (work === now().work || now().link === "ended") return;
      apply({ kind: "work", work });
      stir();
    },
    sees: (work) => {
      const before = seen;
      seen = work;
      session.work(work.waits !== null ? "asks" : lastRun(work)?.on === true ? "works" : "none");
      // The first picture is what the call was told as it began, its question too.
      if (before === null) {
        if (openedWith !== null && work.waits?.kind === "question") hands.told(work.waits.id);
        if (now().link === "live") standsNow();
        return;
      }
      const after = newsOf(before, work, told, { czech: start.czech, at: clock.now() });
      told = after.told;
      for (const news of after.news) engine?.tell(news);
    },
    looks: (stands) => {
      around = stands;
      tellAround();
    },
    movesTo: (to) => {
      stand = to;
      session = { ...session, box: to.box, conversation: to.conversation, panel: to.panel };
      if (useCallStore.getState().session?.place === start.place)
        useCallStore.setState({ session });
    },
    tell: (news) => engine?.tell(news),
  };
  useCallStore.setState({ session });
  later("slow", SLOW_CONNECT_MS, () => apply({ kind: "slow" }));
  const stood = asItStands(() => stand);
  const hands = callHands({
    ...stood,
    shows: (message) => apply({ kind: "message", message }),
    tell: (news) => engine?.tell(news),
    czech: start.czech,
    around: () => around?.head() ?? null,
  });
  try {
    engine = start.connect(hear, hands, start.czech, () => {
      const page = stood.conversation();
      return page === null ? null : { ...page, now: () => (openedWith = page.now()) };
    });
  } catch (cause) {
    console.error("The call could not begin.", cause);
    over("unreachable");
  }
}

const isAt = (session: CallSession, ref: ScopedThreadRef) =>
  scopedThreadKey(session.place.threadRef) === scopedThreadKey(ref);

/** The call of this conversation, on or just over. */
export const useCallAt = (ref: ScopedThreadRef | null): CallSession | null =>
  useCallStore(({ session }) =>
    session !== null && ref !== null && isAt(session, ref) ? session : null,
  );

/** The call of this conversation that is over, while its last order still leaves. */
export const useFinishingAt = (ref: ScopedThreadRef | null): CallSession | null =>
  useCallStore(({ finishing }) =>
    finishing !== null && ref !== null && isAt(finishing, ref) ? finishing : null,
  );

const leaving = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * A view of this conversation serves its call. Once the view is left the call ends, unless another
 * view of the same conversation serves it by then.
 */
export function standAtCall(ref: ScopedThreadRef, stand: CallStand): () => void {
  const key = scopedThreadKey(ref);
  const sessionHere = () => {
    const { session } = useCallStore.getState();
    return session !== null && isAt(session, ref) ? session : null;
  };
  clearTimeout(leaving.get(key));
  leaving.delete(key);
  const here = sessionHere();
  if (here !== null && here.box !== stand.box) here.movesTo(stand);
  return () => {
    if (sessionHere()?.box !== stand.box) return;
    leaving.set(
      key,
      setTimeout(() => {
        leaving.delete(key);
        sessionHere()?.end();
      }, MOVES_MS),
    );
  };
}

/** Calls the same Mate again from the same conversation. */
export function callAgain(): void {
  const session = useCallStore.getState().session;
  if (session !== null) startCall({ ...session, place: { ...session.place }, from: null });
}

/** The ending has been read: a press or a message came after it. */
export function dismissCall(of?: CallStart): void {
  const session = useCallStore.getState().session;
  if (session === null || session.call.link !== "ended") return;
  if (of === undefined || session.place === of.place) useCallStore.setState({ session: null });
}
