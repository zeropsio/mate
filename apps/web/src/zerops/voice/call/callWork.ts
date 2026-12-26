/**
 * The work as a call reads it: one picture of the conversation, taken from what the page already
 * holds, and what the head behind the voice is told of it (`hereOf`).
 */
import type { EngineRunCard } from "@t3tools/client-runtime/data";
import type { PendingApproval, PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import { type RunEnd, VOICE_CALL_FACT_MAX_CHARS } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import type { ChatMessage } from "~/types";
import { mateDecision } from "~/zerops/mateDecision.logic";

import type { Here } from "./callEngine";

/** What the call may be told of one text. */
const TOLD_CHARS = VOICE_CALL_FACT_MAX_CHARS;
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
      /** The work goes on without the answer. */
      readonly optional: boolean;
    }
  | {
      readonly kind: "questions";
      readonly id: string;
      readonly count: number;
      readonly optional: boolean;
    }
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
  /** The run it waits for its turn in. */
  readonly heldBy: string | null;
}

export interface WorkRun {
  readonly id: string;
  readonly card: string;
  /** Its place among the conversation's runs. */
  readonly ordinal: number;
  /** The work goes on: the run, its helpers, or the run a restart hands it to. */
  readonly on: boolean;
  readonly since: number | null;
  readonly end: RunEnd | null;
  /** The message its result stands in, once it was done: what a work cut short said last is none. */
  readonly answerId: string | null;
}

export interface WorkNow {
  readonly messages: ReadonlyArray<WorkMessage>;
  /** Oldest first. */
  readonly runs: ReadonlyArray<WorkRun>;
  /** A usage limit holds the work; until when, where it is known. */
  readonly paused: { readonly until: number | null } | null;
  readonly waits: WorkWait | null;
}

/** A conversation nobody has written in yet. */
export const NOT_BEGUN: WorkNow = {
  messages: [],
  runs: [],
  paused: null,
  waits: null,
};

/** The work now, or the last one there was. */
export const lastRun = (work: WorkNow): WorkRun | null => work.runs.at(-1) ?? null;

/** Fit for the voice: no credential, and no longer than it may be told. */
export const toldText = (text: string): string =>
  maskSecrets(text).trim().slice(0, TOLD_CHARS).trim();

/** A result, and what its person has to do where that stands past the cut: within what one text may hold. */
export function toldResult(text: string): string {
  const whole = maskSecrets(text).trim();
  const asks = [...whole.matchAll(ASKED)].at(-1)?.index;
  if (whole.length <= TOLD_CHARS || asks === undefined) return whole.slice(0, TOLD_CHARS).trim();
  const asked = `\n\n${whole.slice(asks, asks + ASKED_CHARS).trim()}`;
  return `${whole.slice(0, Math.min(TOLD_CHARS - asked.length, asks)).trim()}${asked}`;
}

/** What a message carries besides its person's own words stands under them, as the box appends it. */
const CARRIED = /^<(?:(?:terminal|data)_context>|review_comment\b)/mu;

/** Terminal output, data and code a person attached never go out: only what they wrote. */
const ownWords = (text: string): string => {
  const at = text.search(CARRIED);
  return at === -1 ? text : text.slice(0, at);
};

const NOT_THEIRS = [
  "crewCard",
  "task",
  "taskMessage",
  "mateMessage",
  "mateAnswerTo",
  "fromPanel",
] as const satisfies ReadonlyArray<keyof ChatMessage>;

export const choicesOf = ({ choices }: Extract<WorkWait, { kind: "question" }>) =>
  choices.map(({ label }, index) => `${index + 1} ${label}`);

/** A question with its choices, each by the number it may be answered by. */
export const numbered = (question: Extract<WorkWait, { kind: "question" }>): string =>
  question.choices.length === 0
    ? question.text
    : `${question.text} (${choicesOf(question).join(" / ")})`;

/** What the latest run waits on: its open request first, what stops it before the rest. */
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
  const request = userInputs.find(({ dismissible }) => !dismissible) ?? userInputs[0];
  const asked =
    request === undefined
      ? undefined
      : mateDecision({ ...read, userInputs: [request], kind: "input" });
  const optional = request?.dismissible === true;
  if (asked?.kind === "question")
    return {
      kind: "question",
      id: asked.requestId,
      questionId: asked.questionId,
      text: toldText(asked.question),
      choices: asked.choices,
      allowText: asked.allowText,
      optional,
    };
  if (asked?.kind === "questions")
    return { kind: "questions", id: request!.requestId, count: asked.count, optional };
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
}: {
  readonly mateName: string;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly cards: Readonly<Record<string, EngineRunCard>>;
  readonly approvals: ReadonlyArray<PendingApproval>;
  readonly userInputs: ReadonlyArray<PendingUserInput>;
}): WorkNow {
  const said = messages.flatMap((message): ReadonlyArray<WorkMessage> => {
    // An agent's thinking is not what it says to its person.
    if (message.role !== "user" && message.role !== "assistant") return [];
    // What stands in the chat as somebody else's words, or as what a page asked, is not theirs.
    if (NOT_THEIRS.some((key) => message[key] !== undefined)) return [];
    const text = message.role === "user" ? ownWords(message.text) : message.text;
    if (text.trim() === "") return [];
    return [
      {
        id: message.id,
        by: message.role === "user" ? "person" : "mate",
        text,
        closed: !message.streaming,
        card: message.turnId ?? null,
        fromCall: message.fromCall === true,
        heldBy: message.heldRunId ?? null,
      },
    ];
  });
  // The row's word on the conversation stands at one card alone.
  const state = Object.values(cards).find((held) => held.state !== undefined)?.state;
  const busy =
    state?.kind === "paused" ||
    Object.values(cards).some(
      ({ runs: held, waitsOn }) =>
        waitsOn !== undefined ||
        held.some((run) => run.state !== "queued" && run.state !== "ended"),
    );
  /** A message that waits for its turn, or was taken back before it had one, is no work. */
  const began = (run: EngineRunCard["runs"][number]) =>
    run.state === "queued" ? !busy : run.startedAt !== null || run.end?.kind !== "stopped";
  const runs = Object.entries(cards)
    .flatMap(([card, held]) => {
      return held.runs.filter(began).map((run, index, its): WorkRun => {
        const { end } = run;
        const goesOn =
          index === its.length - 1 && (held.atWork === true || held.waitsOn !== undefined);
        const on =
          run.state !== "ended" ||
          goesOn ||
          end?.kind === "folded" ||
          (end?.kind === "cut-by-restart" && end.continuedBy !== null);
        return {
          id: run.id,
          card,
          ordinal: run.ordinal,
          on,
          since: goesOn && held.state?.kind === "working" ? held.state.since : null,
          end: on ? null : (end ?? null),
          // While it runs, or where it was cut short, this names its newest remark, not its result.
          answerId: !on && end?.kind === "completed" ? run.summary.answerItemId : null,
        };
      });
    })
    .toSorted((a, b) => a.ordinal - b.ordinal);
  const end = runs.at(-1)?.end;
  return {
    messages: said,
    runs,
    paused:
      state?.kind === "paused"
        ? { until: end?.kind === "usage-limit" ? end.resetsAt : null }
        : null,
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

/** How long ago, in words. */
const ago = (since: number, now: number) => {
  const minutes = Math.floor((now - since) / 60_000);
  return minutes < 1 ? "just now" : `${minutes} min ago`;
};

/**
 * How the work stands, for the head. `unseenSince`: since when the page has had no word of it, so
 * that this is how it stood then.
 */
export function hereOf(work: WorkNow, now: number, unseenSince: number | null = null): Here {
  const { paused, waits } = work;
  const run = lastRun(work);
  const result =
    run === null || run.on ? undefined : work.messages.find((m) => m.id === run.answerId);
  const unfinished = run !== null && (run.on || run.end?.kind !== "completed");
  const remark = unfinished ? remarkIn(work, run.card) : undefined;
  const minutes = run?.since == null ? null : Math.floor((now - run.since) / 60_000);
  const stands =
    paused !== null
      ? paused.until === null
        ? "paused by the usage limit"
        : `paused by the usage limit until ${clock(paused.until, now)}`
      : run?.on === true
        ? waits !== null && !(waits.kind !== "press" && waits.optional)
          ? "waiting for them"
          : minutes === null
            ? "working"
            : minutes < 1
              ? "working, began just now"
              : `working since ${minutes} min`
        : run?.end?.kind === "failed" || run?.end?.kind === "crashed"
          ? // Its reason may quote what a tool gave: it stands on their screen.
            "resting, the last work failed; the reason stands on their screen"
          : run?.end?.kind === "stopped"
            ? "resting, the last work was stopped"
            : "resting";
  return {
    work:
      unseenSince === null
        ? stands
        : `not known now, the page lost touch with the work ${ago(unseenSince, now)}; then it was: ${stands}`,
    last_remark: remark === undefined ? null : toldText(remark.text),
    last_result: result === undefined ? null : toldResult(result.text),
    question:
      waits?.kind === "question"
        ? {
            text: waits.text,
            choices: choicesOf(waits),
            ...(waits.optional ? { work_goes_on_meanwhile: true } : {}),
          }
        : null,
    needs_press:
      waits?.kind === "questions"
        ? `${waits.count} questions, on the screen${waits.optional ? "; the work goes on meanwhile" : ""}`
        : waits?.kind === "press"
          ? waits.words
          : null,
    waiting: work.messages.filter(({ heldBy }) => heldBy !== null).length,
  };
}
