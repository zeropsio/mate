/**
 * The work as a call reads it: one picture of the conversation, taken from what the page already
 * holds, and what the head behind the voice is told of it (`hereOf`).
 */
import type { EngineRunCard } from "@t3tools/client-runtime/data";
import type { PendingApproval, PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import type { RunEnd } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import type { ChatMessage } from "~/types";
import { mateDecision } from "~/zerops/mateDecision.logic";

import type { Here } from "./callEngine";

/** What the call may be told of one text. */
const TOLD_CHARS = 1400;
/** What its person has to do stands at an answer's end, and is told even where the text is cut. */
const ASKED_CHARS = 600;
const ASKED = /^> ?\[!(?:IMPORTANT|WARNING|CAUTION)\]/gmu;

/** What the work waits on from its person. */
export type WorkWait =
  | {
      readonly kind: "question";
      readonly id: string;
      readonly questionId: string;
      readonly text: string;
      readonly choices: ReadonlyArray<{ readonly label: string; readonly value: string }>;
      readonly allowText: boolean;
    }
  | { readonly kind: "questions"; readonly id: string; readonly count: number }
  /** Settled by a press on the screen, never by voice. */
  | { readonly kind: "press"; readonly id: string; readonly words: string };

export interface WorkMessage {
  readonly id: string;
  readonly by: "person" | "mate";
  readonly text: string;
  /** It is whole: nothing more is written to it. */
  readonly closed: boolean;
  readonly card: string | null;
  readonly fromCall: boolean;
  /** Its agent moved it behind the running work: its words wait there as another message. */
  readonly movedBehind: boolean;
  /** It waits for its turn, and may be taken back from this run. */
  readonly heldBy: string | null;
}

export interface WorkRun {
  readonly id: string;
  readonly card: string;
  /** Its place among the conversation's runs. */
  readonly ordinal: number;
  /** The person's message that began the work of its card. */
  readonly openedBy: string | null;
  /** The work goes on: the run, its helpers, or the run a restart hands it to. */
  readonly on: boolean;
  /** The run its work goes on as, after a restart or together with the messages after it. */
  readonly goesOnAs: string | null;
  readonly since: number | null;
  readonly end: RunEnd | null;
  /** The message its result stands in, once it ended. */
  readonly answerId: string | null;
}

export interface WorkNow {
  readonly messages: ReadonlyArray<WorkMessage>;
  /** Oldest first. */
  readonly runs: ReadonlyArray<WorkRun>;
  /** A usage limit holds the work; until when, where it is known. */
  readonly paused: { readonly until: number | null } | null;
  readonly doing: string | null;
  readonly waits: WorkWait | null;
}

/** A conversation nobody has written in yet. */
export const NOT_BEGUN: WorkNow = {
  messages: [],
  runs: [],
  paused: null,
  doing: null,
  waits: null,
};

/** The work now, or the last one there was. */
export const lastRun = (work: WorkNow): WorkRun | null => work.runs.at(-1) ?? null;

/** Fit for the voice: no credential, and no longer than it may be told. */
export const toldText = (text: string): string =>
  maskSecrets(text).trim().slice(0, TOLD_CHARS).trim();

/** A result, and what its person has to do where that stands past the cut. */
export function toldResult(text: string): string {
  const whole = maskSecrets(text).trim();
  const asks = [...whole.matchAll(ASKED)].at(-1)?.index;
  if (whole.length <= TOLD_CHARS || asks === undefined) return whole.slice(0, TOLD_CHARS).trim();
  const start = whole.slice(0, Math.min(TOLD_CHARS, asks)).trim();
  return `${start}\n\n${whole.slice(asks, asks + ASKED_CHARS).trim()}`;
}

export const choicesOf = ({ choices }: Extract<WorkWait, { kind: "question" }>) =>
  choices.map(({ label }, index) => `${index + 1} ${label}`);

/** A question with its choices, each by the number it may be answered by. */
export const numbered = (question: Extract<WorkWait, { kind: "question" }>): string =>
  question.choices.length === 0
    ? question.text
    : `${question.text} (${choicesOf(question).join(" / ")})`;

/** What the latest run waits on: its open request first, then what its row says. */
function waitOf(
  name: string,
  approvals: ReadonlyArray<PendingApproval>,
  userInputs: ReadonlyArray<PendingUserInput>,
  state: EngineRunCard["state"],
): WorkWait | null {
  const read = { name, read: true, approvals, userInputs, failure: undefined } as const;
  const approval = mateDecision({ ...read, kind: "approval" });
  if (approval?.kind === "approval")
    return {
      kind: "press",
      id: approval.requestId,
      // Its detail is the command itself: that is read on the screen.
      words: toldText(approval.title),
    };
  const asked = mateDecision({ ...read, kind: "input" });
  if (asked?.kind === "question")
    return {
      kind: "question",
      id: asked.requestId,
      questionId: asked.questionId,
      text: toldText(asked.question),
      choices: asked.choices,
      allowText: asked.allowText,
    };
  if (asked?.kind === "questions")
    return { kind: "questions", id: userInputs[0]!.requestId, count: asked.count };
  if (state?.kind === "waiting" && state.on !== "question" && state.on !== "approval")
    return { kind: "press", id: state.on, words: toldText(state.words ?? "") };
  return null;
}

export function workNow({
  mateName,
  messages,
  cards,
  approvals,
  userInputs,
  doing,
}: {
  readonly mateName: string;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly cards: Readonly<Record<string, EngineRunCard>>;
  readonly approvals: ReadonlyArray<PendingApproval>;
  readonly userInputs: ReadonlyArray<PendingUserInput>;
  readonly doing: string | null;
}): WorkNow {
  const said = messages.flatMap((message): ReadonlyArray<WorkMessage> => {
    // An agent's thinking is not what it says to its person.
    if (message.role !== "user" && message.role !== "assistant") return [];
    if (message.text.trim() === "") return [];
    return [
      {
        id: message.id,
        by: message.role === "user" ? "person" : "mate",
        text: message.text,
        closed: !message.streaming,
        card: message.turnId ?? null,
        fromCall: message.fromCall === true,
        movedBehind: message.movedBehind === true,
        heldBy: message.heldRunId ?? null,
      },
    ];
  });
  const runs = Object.entries(cards)
    .flatMap(([card, held]) => {
      const openedBy =
        held.openerMessageId ??
        said.find((message) => message.by === "person" && message.card === card)?.id ??
        null;
      return held.runs.map((run, index): WorkRun => {
        const { end } = run;
        const goesOn =
          index === held.runs.length - 1 && (held.atWork === true || held.waitsOn !== undefined);
        const on =
          run.state !== "ended" ||
          goesOn ||
          end?.kind === "folded" ||
          (end?.kind === "cut-by-restart" && end.continuedBy !== null);
        return {
          id: run.id,
          card,
          ordinal: run.ordinal,
          openedBy,
          on,
          goesOnAs:
            end?.kind === "folded"
              ? end.into
              : end?.kind === "cut-by-restart"
                ? end.continuedBy
                : null,
          since: goesOn && held.state?.kind === "working" ? held.state.since : null,
          end: on ? null : (end ?? null),
          // While it runs this names its newest remark, not its result.
          answerId: on ? null : run.summary.answerItemId,
        };
      });
    })
    .toSorted((a, b) => a.ordinal - b.ordinal);
  const last = runs.at(-1);
  const held = last === undefined ? undefined : cards[last.card];
  const end = held?.runs.at(-1)?.end;
  const state = held?.state;
  return {
    messages: said,
    runs,
    paused:
      state?.kind === "paused"
        ? { until: end?.kind === "usage-limit" ? end.resetsAt : null }
        : null,
    doing: last?.on === true ? doing : null,
    waits: waitOf(mateName, approvals, userInputs, state),
  };
}

/** "15:00", or the day too where it is another. */
export function clock(at: number, now: number): string {
  const time = new Date(at);
  const hour = `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}`;
  return at - now < 86_400_000 && time.getDate() === new Date(now).getDate()
    ? hour
    : `${time.getDate()}. ${time.getMonth() + 1}. ${hour}`;
}

const remarkIn = (work: WorkNow, card: string | null) =>
  work.messages.findLast(
    ({ by, closed, card: of }) => by === "mate" && closed && (card === null || of === card),
  );

/** How the work stands, for the head. */
export function hereOf(work: WorkNow, now: number): Here {
  const { paused, waits } = work;
  const run = lastRun(work);
  const result =
    run === null || run.on ? undefined : work.messages.find((m) => m.id === run.answerId);
  const remark = run?.on === true ? remarkIn(work, run.card) : undefined;
  const minutes = run?.since == null ? null : Math.floor((now - run.since) / 60_000);
  return {
    work:
      paused !== null
        ? paused.until === null
          ? "paused by the usage limit"
          : `paused by the usage limit until ${clock(paused.until, now)}`
        : run?.on === true
          ? waits !== null
            ? "waiting for them"
            : minutes === null
              ? "working"
              : minutes < 1
                ? "working, began just now"
                : `working since ${minutes} min`
          : run?.end?.kind === "failed" || run?.end?.kind === "crashed"
            ? `resting, the last work failed: ${toldText(run.end.reason)}`
            : run?.end?.kind === "stopped"
              ? "resting, the last work was stopped"
              : "resting",
    doing: work.doing,
    last_remark: remark === undefined ? null : toldText(remark.text),
    last_result: result === undefined ? null : toldResult(result.text),
    question: waits?.kind === "question" ? { text: waits.text, choices: choicesOf(waits) } : null,
    needs_press:
      waits?.kind === "questions"
        ? `${waits.count} questions, on the screen`
        : waits?.kind === "press"
          ? waits.words
          : null,
    waiting: work.messages.filter(({ heldBy }) => heldBy !== null).length,
  };
}
