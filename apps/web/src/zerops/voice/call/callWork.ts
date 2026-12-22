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
  /** It waits for its turn, and may be taken back from this run. */
  readonly heldBy: string | null;
}

export interface WorkRun {
  readonly id: string;
  readonly card: string;
  /** The work goes on: the run, its helpers, or the run a restart hands it to. */
  readonly on: boolean;
  readonly since: number | null;
  readonly end: RunEnd | null;
  /** The message its result stands in, once it ended. */
  readonly answerId: string | null;
}

export interface WorkNow {
  readonly messages: ReadonlyArray<WorkMessage>;
  readonly run: WorkRun | null;
  /** The person's message that began the work of the last card. */
  readonly openedBy: string | null;
  /** A usage limit holds the work; until when, where it is known. */
  readonly paused: { readonly until: number | null } | null;
  readonly doing: string | null;
  readonly waits: WorkWait | null;
}

/** Fit for the voice: no credential, and no longer than it may be told. */
export const toldText = (text: string): string =>
  maskSecrets(text).trim().slice(0, TOLD_CHARS).trim();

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
      words: toldText([approval.title, approval.detail ?? ""].join(": ")),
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
  const last = Object.entries(cards)
    .flatMap(([card, held]) => held.runs.map((run) => ({ card, held, run })))
    .reduce<{ card: string; held: EngineRunCard; run: EngineRunCard["runs"][number] } | null>(
      (latest, entry) =>
        latest === null || entry.run.ordinal > latest.run.ordinal ? entry : latest,
      null,
    );
  const state = last?.held.state;
  const end = last?.run.end ?? null;
  const on =
    last !== null &&
    (last.run.state !== "ended" ||
      last.held.atWork === true ||
      last.held.waitsOn !== undefined ||
      end?.kind === "folded" ||
      (end?.kind === "cut-by-restart" && end.continuedBy !== null));
  const said = messages.flatMap((message): ReadonlyArray<WorkMessage> => {
    if (message.role === "system" || message.text.trim() === "") return [];
    return [
      {
        id: message.id,
        by: message.role === "user" ? "person" : "mate",
        text: message.text,
        closed: !message.streaming,
        card: message.turnId ?? null,
        fromCall: message.fromCall === true,
        heldBy: message.heldRunId ?? null,
      },
    ];
  });
  return {
    messages: said,
    run:
      last === null
        ? null
        : {
            id: last.run.id,
            card: last.card,
            on,
            since: state?.kind === "working" ? state.since : null,
            end: on ? null : end,
            // While it runs this names its newest remark, not its result.
            answerId: on ? null : last.run.summary.answerItemId,
          },
    openedBy:
      last === null
        ? null
        : (last.held.openerMessageId ??
          said.find(({ by, card }) => by === "person" && card === last.card)?.id ??
          null),
    paused:
      state?.kind === "paused"
        ? { until: end?.kind === "usage-limit" ? end.resetsAt : null }
        : null,
    doing: on ? doing : null,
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
export function hereOf(work: WorkNow, inBox: string, now: number): Here {
  const { run, paused, waits } = work;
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
    last_result: result === undefined ? null : toldText(result.text),
    question:
      waits?.kind === "question"
        ? { text: waits.text, choices: waits.choices.map(({ label }) => label) }
        : null,
    needs_press:
      waits?.kind === "questions"
        ? `${waits.count} questions, on the screen`
        : waits?.kind === "press"
          ? waits.words
          : null,
    waiting: work.messages.filter(({ heldBy }) => heldBy !== null).length,
    in_box: inBox.trim() === "" ? null : toldText(inBox),
  };
}
