/**
 * The one call of this window. It keeps the call's time and what its surfaces show, and gives the
 * engine the hands with which the call acts in its conversation (`callHands.ts`).
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { create } from "zustand";

import {
  type Call,
  type CallAct,
  callAfter,
  type CallLapse,
  type CallWork,
  NEW_CALL,
} from "./call.logic";
import type { CallEngine, CallEvent, CallNews, ConnectCall } from "./callEngine";
import { type CallLevels, SILENCE } from "./callFigure";
import { type CallBox, type CallConversation, callHands } from "./callHands";
import { playCallSound } from "./callSounds";

const SLOW_CONNECT_MS = 1000;
const SLOW_GREETING_MS = 2500;
const SAID_STANDS_MS = 1500;
const RESTS_MS = 20_000;
const QUIET_END_MS = 300_000;
/** While the Mate works its person stays on the line for the end of it. */
const QUIET_WORK_END_MS = 1_800_000;
const MOMENT_MS = { cut: 350, done: 1000 } as const;
/** The string runs home and the face sinks before the lane closes. */
const LEAVES_MS = 350;

/** Whose call it is and where it belongs. */
export interface CallPlace {
  readonly threadRef: ScopedThreadRef;
  readonly mateName: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly projectName: string | null;
}

export interface CallStart {
  readonly place: CallPlace;
  readonly connect: ConnectCall;
  /** Held in Czech: what it is told of the work is told so. */
  readonly czech: boolean;
  readonly box: CallBox;
  /** Its conversation, once the page has read it. */
  readonly conversation: () => CallConversation | null;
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
  readonly work: (work: CallWork) => void;
  /** What happened in the work: said or known once nobody speaks. */
  readonly tell: (news: CallNews) => void;
}

/** The call on, or the one whose ending still stands. */
export const useCallStore = create<{ readonly session: CallSession | null }>(() => ({
  session: null,
}));

type Timer = "slow" | "said" | "rests" | "quiet" | "moment" | "leaves";

/** Calls a Mate; a call already on ends first: a person has one voice. */
export function startCall(start: CallStart): void {
  const before = useCallStore.getState().session;
  before?.end();
  const timers = new Map<Timer, ReturnType<typeof setTimeout>>();
  const listeners = new Set<() => void>();
  let engine: CallEngine | null = null;

  const clear = (name: Timer) => {
    clearTimeout(timers.get(name));
    timers.delete(name);
  };
  const later = (name: Timer, ms: number, then: () => void) => {
    clear(name);
    timers.set(name, setTimeout(then, ms));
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
    engine?.end();
    apply({ kind: "ended", why });
    if (why !== "pressed" && why !== "said") return;
    playCallSound("off");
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
    switch (event.kind) {
      case "connected":
        if (!now().greeted) later("slow", SLOW_GREETING_MS, () => apply({ kind: "slow" }));
        return;
      case "you-speak":
      case "mate-says":
        if (!now().muted) clear("slow");
        if (event.kind === "mate-says") clear("said");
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
    work: (work) => {
      if (work === now().work || now().link === "ended") return;
      apply({ kind: "work", work });
      stir();
    },
    tell: (news) => engine?.tell(news),
  };
  useCallStore.setState({ session });
  later("slow", SLOW_CONNECT_MS, () => apply({ kind: "slow" }));
  const hands = callHands({
    box: start.box,
    conversation: start.conversation,
    shows: (message) => apply({ kind: "message", message }),
    tell: (news) => engine?.tell(news),
    czech: start.czech,
  });
  engine = start.connect(hear, hands, start.czech);
}

const isAt = (session: CallSession, ref: ScopedThreadRef) =>
  scopedThreadKey(session.place.threadRef) === scopedThreadKey(ref);

/** The call of this conversation, on or just over. */
export const useCallAt = (ref: ScopedThreadRef | null): CallSession | null =>
  useCallStore(({ session }) =>
    session !== null && ref !== null && isAt(session, ref) ? session : null,
  );

/** The conversation is left: its call ends with it. */
export function leaveCallAt(ref: ScopedThreadRef): void {
  const { session } = useCallStore.getState();
  if (session !== null && isAt(session, ref)) session.end();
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
