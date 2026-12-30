/**
 * A question a run carries: answered with the run, reopened when the run ends without it, asked again by message.
 *
 * @module engine/domain/decide.carried
 */
import { requestId as deriveRequestId, type RunEnd } from "@t3tools/contracts";

import {
  isAskedAgainByMessage,
  isRecordKeptAsk,
  type ConversationState,
  type OpenRequest,
  type RunRecord,
} from "./state.ts";
import type { StepBuilder } from "./decide.step.ts";

/** The answer a run's message carries. */
export const answerCarried = (b: StepBuilder, run: RunRecord): OpenRequest | undefined =>
  b.state.answering[run.id];

/** The message carrying an answer never reached the agent: the person answers again. */
export const reopenCarried = (b: StepBuilder, carried: OpenRequest, reason: string): void => {
  b.emit({
    _tag: "RequestReopened",
    runId: carried.runId,
    requestId: carried.id,
    key: carried.key,
    principal: carried.principal,
    reason,
    answers: carried.answers,
  });
};

/**
 * The answers to `run`'s questions whose agent never said it took them, as its session ends: each
 * question is open again, so it is asked again as one never answered is.
 */
export const reopenUntaken = (b: StepBuilder, run: RunRecord): ReadonlyArray<OpenRequest> => {
  // One answered by message goes on with that message.
  const untaken = Object.values(b.state.answering).filter(
    (request) =>
      request.runId === run.id && request.dismissible !== true && isAskedAgainByMessage(request),
  );
  for (const request of untaken)
    reopenCarried(b, request, "The session ended before the agent took the answer.");
  return untaken;
};

/** The ends that take the session a question waits in, not the person's or the agent's choice. */
export const SESSION_ENDS: ReadonlySet<RunEnd["kind"]> = new Set(["cut-by-restart", "crashed"]);

/** What a question asked again after its session ended carries in its key: the driver asked it once. */
const CUT_KEY = "/by-message";

/** Whether `request` is a question its session's end cut (`askAgainByMessage`). */
export const wasCut = (request: Pick<OpenRequest, "key">): boolean => request.key.endsWith(CUT_KEY);

/**
 * The answer to a cut question as the agent reads it: its session saw the call end without an
 * answer, which reads as a person who declined it.
 */
export const afterCut = (answer: string): string =>
  `Your session restarted while your question waited; the person did not decline it. Their answer:\n\n${answer}`;

export const endRunRequests = (b: StepBuilder, run: RunRecord, end: RunEnd): void => {
  if (SESSION_ENDS.has(end.kind)) reopenUntaken(b, run);
  for (const request of Object.values(b.state.requests)) {
    if (request.runId !== run.id || request.byHelper === true || isRecordKeptAsk(request)) continue;
    b.emit({ _tag: "RequestClosed", runId: run.id, requestId: request.id, state: "lapsed" });
    askAgainByMessage(b, run, request, end);
  }
};

/**
 * A question whose turn waited on it, cut with its session (a restart, a crash): the session
 * that would take the answer is gone, so the question is asked again by message, for every
 * driver alike. It stays on the person's screen, and their answer reaches the agent as their
 * message (`answerByMessage`) — never lost with the turn, never typed again from memory.
 */
const askAgainByMessage = (
  b: StepBuilder,
  run: RunRecord,
  request: OpenRequest,
  end: RunEnd,
): void => {
  if (!SESSION_ENDS.has(end.kind) || !isAskedAgainByMessage(request)) return;
  b.emit({
    _tag: "RequestOpened",
    runId: run.id,
    requestId: deriveRequestId(run.id, b.run(run.id).nextRequestOrdinal),
    key: `${request.key}${CUT_KEY}`,
    ask: { kind: "question", questions: [...request.asked], dismissible: true },
    answerable: true,
    principal: request.principal,
  });
};

/** Whether the run waits on a question a session's end asks again by message. */
export const waitsOnQuestion = (state: ConversationState, run: RunRecord): boolean =>
  run.state === "waiting" &&
  Object.values(state.requests).some(
    (request) => request.runId === run.id && isAskedAgainByMessage(request),
  );
