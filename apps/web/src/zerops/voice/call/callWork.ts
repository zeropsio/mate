/**
 * The work as a call reads it: the one picture of it (`engineWork`) with what was said in the
 * conversation, and what the head behind the voice is told of it (`hereOf`).
 */
import type { EngineWork, EngineWorkRun, EngineWorkStepKind } from "@t3tools/client-runtime/data";
import type { PendingApproval, PendingUserInput } from "@t3tools/client-runtime/pending-requests";
import { VOICE_CALL_FACT_MAX_CHARS } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import type { ChatMessage } from "~/types";
import { mateDecision } from "~/zerops/mateDecision.logic";

import type { Here } from "./callEngine";

/** What the call may be told of one text. */
const TOLD_CHARS = VOICE_CALL_FACT_MAX_CHARS;
/** What its person has to do stands at an answer's end, and is told even where the text is cut. */
const ASKED_CHARS = 600;
export const ASKED = /^> ?\[!(?:IMPORTANT|WARNING|CAUTION)\]/gmu;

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
  /** When it was written. */
  readonly at: number;
  /** It is whole: nothing more is written to it. */
  readonly closed: boolean;
  readonly card: string | null;
  readonly fromCall: boolean;
  /** The run it waits for its turn in. */
  readonly heldBy: string | null;
}

export type WorkRun = EngineWorkRun;

export interface WorkNow extends Omit<EngineWork, "holds"> {
  readonly messages: ReadonlyArray<WorkMessage>;
  readonly waits: WorkWait | null;
}

/** A conversation nobody has written in yet. */
export const NOT_BEGUN: WorkNow = {
  messages: [],
  runs: [],
  step: null,
  paused: null,
  waits: null,
};

/** The work now, or the last one there was. */
export const lastRun = (work: WorkNow): WorkRun | null => work.runs.at(-1) ?? null;

/** The last work broke off under a question that is asked again: its answer sets it going. */
export const asksAgain = ({ waits, ...work }: WorkNow): boolean => {
  const run = work.runs.at(-1);
  return (
    (waits?.kind === "question" || waits?.kind === "questions") &&
    run?.on === false &&
    (run.end?.kind === "crashed" || run.end?.kind === "cut-by-restart")
  );
};

/** Fit for the voice: no credential, and no longer than it may be told. */
export const toldText = (text: string): string =>
  maskSecrets(text).trim().slice(0, TOLD_CHARS).trim();

/** A result, and what its person has to do where that stands past the cut. */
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
  { holds, runs }: EngineWork,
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
  const optional = request?.dismissible === true && runs.at(-1)?.on === true;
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
  if (holds !== null) return { kind: "press", id: holds.on, words: toldText(holds.words) };
  return null;
}

export function workNow({
  mateName,
  messages,
  work: engine,
  approvals,
  userInputs,
}: {
  readonly mateName: string;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly work: EngineWork;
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
        at: Date.parse(message.createdAt),
        closed: !message.streaming,
        card: message.turnId ?? null,
        fromCall: message.fromCall === true,
        heldBy: message.queued === true ? (message.heldRunId ?? null) : null,
      },
    ];
  });
  const { holds: _, ...work } = engine;
  const waits = waitOf(mateName, approvals, userInputs, engine);
  const held = waits !== null && !(waits.kind === "question" && waits.optional);
  return { ...work, step: held ? null : work.step, messages: said, waits };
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

/** What the work does now, in our own words for each kind of step: nothing of the step itself. */
export const DOES: Readonly<
  Record<EngineWorkStepKind, { readonly cs: string; readonly en: string }>
> = {
  command: { cs: "běží příkaz", en: "running a command" },
  edit: { cs: "mění soubory", en: "changing files" },
  read: { cs: "čte kód", en: "reading the code" },
  search: { cs: "hledá v kódu", en: "searching the code" },
  web: { cs: "hledá na webu", en: "looking something up on the web" },
  look: { cs: "prohlíží obrázek", en: "looking at a picture" },
  helper: { cs: "část dělá pomocník", en: "a helper is working on a part of it" },
  deploy: { cs: "nasazuje", en: "deploying" },
  tool: { cs: "používá nástroj", en: "using a tool" },
  thinks: { cs: "přemýšlí nebo píše", en: "thinking or writing" },
};

/** How long something lasts, in words. */
const lasts = (since: number, now: number) => {
  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
};
export const ago = (since: number, now: number) => `${lasts(since, now)} ago`;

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
  const { step } = work;
  const does =
    step === null
      ? ""
      : `; right now ${DOES[step.kind].en}${step.since === null ? "" : `, for ${lasts(step.since, now)} already`}`;
  const stands =
    paused !== null
      ? paused.until === null
        ? "paused by the usage limit"
        : `paused by the usage limit until ${clock(paused.until, now)}`
      : run?.on === true || asksAgain(work)
        ? waits !== null && !(waits.kind !== "press" && waits.optional)
          ? "waiting for them"
          : minutes === null
            ? "working"
            : minutes < 1
              ? `working, began ${ago(run?.since ?? now, now)}`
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
        ? `${stands}${does}`
        : `not known now, the page lost touch with the work ${ago(unseenSince, now)}; then it was: ${stands}${does}`,
    last_remark: remark === undefined ? null : toldText(remark.text),
    last_remark_said: remark === undefined ? null : ago(remark.at, now),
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
