/**
 * A Mate's stand-up: the ask that finishes a new Mate's setup.
 *
 * Adding a Mate to a project deploys the project's recipe with its services
 * empty (`startWithoutCode`) and records, in the Mate's birth at HQ, the person
 * who pressed Add as the one who asks for its stand-up. Their empty
 * conversation with the Mate asks them to "Connect your AI provider"
 * (`mateArrival.ts`) — and once they have signed an agent in, the Mate's own server sends "Stand
 * up development of the project." as them (`ZeropsSetup`), followed by a paragraph naming the
 * project variables its birth left unset where there are any. No client sends it.
 * The conversation draws that ask as a quiet line, not as their bubble
 * (`mateStandUpAskLine`).
 *
 * Pure: what the conversation shows while the stand-up is its person's. The ask's
 * words are `mateStandUpAsk` in `@t3tools/shared/userAsk`, which `isMateStandUpAsk` recognises.
 */
import {
  standUpVerdictHandsOver,
  type RunRecord,
  type StandUpRow,
  type StandUpHandedOver,
  type StandUpRowKind,
  type StandUpVerdict,
} from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";

import type { ZeropsMateIdentity } from "./mateIdentities";

/** The one way back after a creation that did not go through. */
export const MATE_STAND_UP_RETRY_LABEL = "Try again";

/** Who asked for the stand-up, as HQ's birth record names them (`ZeropsMembership.standUp`). */
type MateStandUpMarker = { readonly by: string } | undefined;

/**
 * The Mate's main conversation as read live from its Mate: nothing sent in it yet, something
 * sent, or not read yet — a cached copy is never read as empty.
 */
export type MateStandUpConversation = "empty" | "started" | "unknown";

/** What a stand-up's verdicts read of a run. */
export type MateStandUpRun = Pick<
  RunRecord,
  "principal" | "startedAt" | "end" | "state" | "summary"
>;

const WAITING_RUN_STATES: ReadonlySet<string> = new Set(["queued", "admitted", "sending"]);

/** Whether a run got to work: it reached its agent, though it failed before its first step. */
const runBegan = (run: MateStandUpRun): boolean =>
  run.startedAt !== null ||
  run.summary.items > 0 ||
  (run.end === null ? !WAITING_RUN_STATES.has(run.state) : run.end.kind !== "failed");

/**
 * Where the Mate's main conversation stands for its stand-up: started once it holds a message —
 * a copy still being read again included, since messages read are never taken back — or once the
 * stand-up's own run began, which its Mate works through without a word; empty only as read live
 * from its Mate. Any other conversation, or none, is not the stand-up's.
 */
export function mateStandUpConversation(input: {
  /** Whether it is the Mate's main conversation; null where there is no server conversation. */
  readonly main: boolean | null;
  /** Its messages as read so far. */
  readonly messageCount: number;
  /** Its runs as read so far. */
  readonly runs: ReadonlyArray<MateStandUpRun>;
  /** It is read live from its Mate, not a copy being read again. */
  readonly live: boolean;
}): MateStandUpConversation {
  if (input.main !== true) return "unknown";
  if (input.messageCount > 0) return "started";
  if (input.runs.some((run) => run.principal.kind === "standup" && runBegan(run))) return "started";
  return input.live ? "empty" : "unknown";
}

function askedOf(marker: MateStandUpMarker, viewer: string | undefined): boolean {
  return marker !== undefined && viewer !== undefined && viewer.length > 0 && marker.by === viewer;
}

/**
 * Whether a conversation is where its Mate's stand-up waits: the Mate's main conversation, or a
 * draft while the Mate is read to have no conversation yet for the ask to go into. Once one exists
 * the ask goes there, and a draft is a new chat like any other; before the Mate's conversations
 * are read, a draft waits on nothing. A Mate whose zcp stood it up itself — zcp wrote its verdict
 * — sends no ask, so no conversation waits on one.
 */
export function mateStandUpAwaitedIn(input: {
  /** zcp stood the Mate's pooled parts up itself: its verdict is known to exist. */
  readonly byZcp: boolean;
  /** The conversation on screen: the Mate's main one, another, or a draft. */
  readonly conversation: "main" | "other" | "draft";
  /** The Mate holds a conversation, as its environment's conversations read so far. */
  readonly mateHasConversation: boolean;
  /** The Mate's conversations have been read at all. */
  readonly conversationsRead: boolean;
}): boolean {
  if (input.byZcp) return false;
  if (input.conversation === "draft") return input.conversationsRead && !input.mateHasConversation;
  return input.conversation === "main";
}

/**
 * Where a draft opened before its Mate had any conversation goes once there is one, whoever
 * started it: the person's stand-up, a task given from the Board, another tab or person. What a
 * reload of the same address opens, without the reload. The person's own words keep the draft
 * (`held`), its own conversation is its own to open, and a new chat opened beside a conversation
 * that already stood stays.
 */
export function mateFirstConversationHandOver<Id extends string>({
  draft,
  openedBeforeConversation,
  held,
  main,
}: {
  /** The conversation the draft makes once its first message goes. */
  readonly draft: Id;
  /** The draft opened while its Mate was read to have no conversation. */
  readonly openedBeforeConversation: boolean;
  /** Something of the person's stands in the draft, written or on its way. */
  readonly held: boolean;
  /** The Mate's main conversation, once it has one. */
  readonly main: { readonly id: Id } | undefined;
}): Id | undefined {
  if (main === undefined || !openedBeforeConversation || held) return undefined;
  return main.id === draft ? undefined : main.id;
}

/**
 * Whether the stand-up holds the composer back: while the person who asked it waits on it, the
 * conversation's one message is the stand-up's headline, and nothing may be typed over it (the
 * owner, 2026-09-29: "textarea should be hidden"). A conversation known to be under way gives the
 * composer back, as does a failed attempt.
 */
export function mateStandUpHoldsComposer(input: {
  readonly marker: MateStandUpMarker;
  readonly viewer: string | undefined;
  readonly conversation: MateStandUpConversation;
  /** Its server reported a terminal failure: the person can write instead. */
  readonly failed?: boolean;
}): boolean {
  return !input.failed && askedOf(input.marker, input.viewer) && input.conversation !== "started";
}

/** Where the person's sign-in stands, for the empty conversation. */
type MateStandUpSignIn = "unknown" | "required" | "signed-in" | "someone-else";

/** What the empty conversation says while a stand-up is its viewer's to start. */
export type MateStandUpPhase = "sign-in" | "standing-up";

/**
 * The empty conversation's state, or `null` where it asks today's question: a Mate nobody asked
 * it of, a colleague looking (the ask is its person's, sent from their sign-in), or a conversation
 * the stand-up does not wait in — another of the Mate's chats, or a draft beside its main one.
 */
export function mateStandUpPhase(input: {
  readonly marker: MateStandUpMarker;
  readonly viewer: string | undefined;
  /** The stand-up waits in this conversation (`mateStandUpAwaitedIn`). */
  readonly awaited: boolean;
  readonly signIn: MateStandUpSignIn;
}): MateStandUpPhase | null {
  if (!askedOf(input.marker, input.viewer) || !input.awaited) return null;
  return input.signIn === "signed-in" ? "standing-up" : "sign-in";
}

/**
 * The stand-up's ask as its conversation draws it: a quiet line in nobody's voice, never a bubble
 * in the person's words — the ask is the product's, sent for them once they signed in. Its person
 * reads it as theirs; anybody else reading the conversation, as asked.
 */
export function mateStandUpAskLine(
  mate: Pick<ZeropsMateIdentity, "name" | "project" | "standUp">,
  viewer: string | undefined,
): string {
  const of = mate.project === undefined ? "the project" : mate.project;
  return askedOf(mate.standUp, viewer)
    ? `You asked ${mate.name} to stand up development of ${of}`
    : `${mate.name} was asked to stand up development of ${of}`;
}

/**
 * zcp's failed stand-up as its Mate's person reads it, once it has ended (`standUpVerdictHandsOver`)
 * and so may go to an agent: which of the Mate's copies did not come up, by part — `webstage` is
 * "the web preview", `hqpool` "the hq workspace" — and zcp's cause for each, verbatim. Null while
 * it builds, once it stood, or where zcp wrote no failure.
 */
export interface MateSetupFailure {
  /** What did not come up, as a clause: "the web preview and the hq workspace didn't come up". */
  readonly what: string | null;
  /** zcp's own cause for each failed copy, after its name: "Web preview: <cause>". */
  readonly causes: ReadonlyArray<string>;
}

/**
 * Where handing a setup's failure to an agent stands: sending; refused, no agent of the caller's
 * to take it; never reaching the Mate; or ended before it reached the agent, in the Mate's words.
 * Once it reached the agent the failure is not offered again from that view.
 */
export type MateSetupHandOver =
  | { readonly kind: "sending" | "refused" | "unreachable" }
  | { readonly kind: "failed"; readonly words: string };

const COPY_WORD: Readonly<Record<StandUpRowKind, string>> = {
  pool: "workspace",
  stage: "preview",
};

/** A pooled service as the copy of its part it is: `webstage` → "web preview". */
function copyOf(row: Pick<StandUpRow, "hostname" | "kind">): string {
  const part =
    row.hostname.endsWith(row.kind) && row.hostname.length > row.kind.length
      ? row.hostname.slice(0, -row.kind.length)
      : row.hostname;
  return `${part} ${COPY_WORD[row.kind]}`;
}

export function mateSetupFailure(verdict: StandUpVerdict | null): MateSetupFailure | null {
  if (verdict === null || !standUpVerdictHandsOver(verdict)) return null;
  const failed = verdict.rows
    .filter((row) => row.state === "failed")
    .map((row) => ({ copy: copyOf(row), cause: row.cause }));
  return {
    what:
      failed.length === 0
        ? null
        : `${listWords(failed.map(({ copy }) => `the ${copy}`))} didn't come up`,
    causes: failed.flatMap(({ copy, cause }) =>
      cause === "" ? [] : [`${copy.charAt(0).toUpperCase()}${copy.slice(1)}: ${cause}`],
    ),
  };
}

/**
 * Where the hand-over stands on every screen: the Mate says it (`record`), in any tab and after a
 * reload. A press of this tab adds only what no run says: on its way, refused, or never answered.
 */
export function mateSetupHandOver(
  record: StandUpHandedOver | null,
  pressed: MateSetupHandOver | { readonly kind: "went" } | undefined,
): MateSetupHandOver | { readonly kind: "went" } | undefined {
  if (record?.kind === "went") return record;
  if (pressed !== undefined && pressed.kind !== "went") return pressed;
  return record ?? pressed;
}

/**
 * A setup that never started: the Mate's main conversation holds nothing but its stand-up's runs,
 * each ended failed before its first step (its record holds no items, as `BrokeOff.beforeStart`
 * reads one) — an admission that refused it, a session that never opened. Not a conversation
 * yet: its view is the Mate's arrival, not the timeline.
 */
export interface MateStandUpStopped {
  /** Who it runs for, by bare Zerops user id: the person who added the Mate. */
  readonly by: string;
  /** Its attempts that ended before their first step. */
  readonly failures: number;
  /** A later attempt waits to start: the Mate is standing up. */
  readonly waiting: boolean;
}

/** From its second failure on, a retry says it tries again. */
const AGAIN_FROM_FAILURES = 2;

/**
 * The conversation's never-started setup, from its runs; null once anything else is in it — the
 * person's words, a run that began, a stand-up that has not failed yet (a first one still on its
 * way stays the timeline's).
 */
export function mateStandUpStopped(
  runs: ReadonlyArray<MateStandUpRun>,
  personWrote: boolean,
): MateStandUpStopped | null {
  if (personWrote) return null;
  let by: string | undefined;
  let failures = 0;
  let waiting = false;
  for (const run of runs) {
    if (run.principal.kind !== "standup" || runBegan(run)) return null;
    by = run.principal.startedBy;
    if (run.end === null) waiting = true;
    else failures += 1;
  }
  return by === undefined || failures === 0 ? null : { by, failures, waiting };
}

/**
 * Where its person's Try again stands: ready; sending; the Mate starting it (an attempt went, or
 * one waits to start); stopped again before its first step; refused, the Mate holding no failed
 * setup of theirs to start; or not reaching the Mate at all.
 */
export type MateSetupRetryState =
  | "ready"
  | "sending"
  | "starting"
  | "again"
  | "refused"
  | "unreachable";

/** A press of Try again in this view: its answer, and how many attempts had failed at it. */
export interface MateSetupPress {
  readonly answer: "sending" | "went" | "refused" | "unreachable";
  readonly failures: number;
}

/**
 * The Try again as drawn, from the last press in this view and the conversation: an attempt that
 * went shows the Mate starting until its run fails before its first step (another failure
 * counted) or the Mate settles the attempt without one; one waiting to start is starting, whoever
 * pressed, and more than one failure reads as stopped again.
 */
export function mateSetupRetryState(input: {
  readonly press: MateSetupPress | null;
  readonly failures: number;
  readonly waiting: boolean;
  /** A Try again of this Mate's is still in flight or unsettled (`mateActions`). */
  readonly settling: boolean;
}): MateSetupRetryState {
  if (input.waiting) return "starting";
  const { press } = input;
  // Unpressed here, it still says a second failure as one (a reload, another tab's press).
  if (press === null)
    return input.settling ? "sending" : input.failures >= AGAIN_FROM_FAILURES ? "again" : "ready";
  switch (press.answer) {
    case "sending":
      return "sending";
    case "refused":
      return "refused";
    case "unreachable":
      return "unreachable";
    case "went":
      return input.failures > press.failures || !input.settling ? "again" : "starting";
  }
}
