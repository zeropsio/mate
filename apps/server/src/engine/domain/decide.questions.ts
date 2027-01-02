/**
 * An agent's question: answered on its card or by a message, dismissed, and the run resumed.
 *
 * @module engine/domain/decide.questions
 */
import {
  runId as deriveRunId,
  isCardAsk,
  type EffectOutcome,
  type ProviderUserInputAnswers,
  type RequestId,
  type RunId,
  type UserInputAttachments,
} from "@t3tools/contracts";

import type { Command, EventDraft, ProviderSignal } from "./command.ts";
import { isRecordKeptAsk, type ConversationState, type OpenRequest } from "./state.ts";
import { Rejected, type StepBuilder } from "./decide.step.ts";
import { admitNext, markResumed, markWaiting } from "./decide.runs.ts";
import { afterCut, reopenCarried, wasCut } from "./decide.carried.ts";
import { steerInto } from "./decide.steer.ts";
import { send } from "./decide.send.ts";
import { saidOnCall } from "./told.ts";
import {
  answerBoard,
  answerVault,
  answerSecret,
  answerOrigin,
  answerGithubSend,
  answerMirror,
  answerStart,
} from "./decide.asks.ts";

type AnswerState = Pick<ConversationState, "activeRunId" | "session" | "answering"> & {
  readonly effects: Readonly<Record<string, unknown>>;
};
type AnswerFate =
  | { readonly word: "pending" | "not-known" | "settled" }
  | { readonly word: "expired"; readonly request: OpenRequest }
  | { readonly word: "reopen"; readonly request: OpenRequest; readonly reason: string };

/** A driver's callback lives with its turn or, for a helper, its session. */
const answerFate = (
  state: AnswerState,
  id: string,
  outcome?: EffectOutcome | "session-ended",
): AnswerFate => {
  const request = state.answering[id];
  // A successful effect or an earlier close already removed the answer.
  if (request === undefined) return { word: "settled" };
  // Only the steer or send can settle an answer by message.
  if (request.dismissible === true) return { word: "pending" };
  if (outcome === "session-ended") return { word: "expired", request };
  if (outcome?.kind === "cut") return { word: "expired", request };
  if (state.effects[id] !== undefined) return { word: "pending" };
  const waiting = request.byHelper === true || request.runId === state.activeRunId;
  if (!waiting || state.session === null) return { word: "expired", request };
  if (outcome?.kind === "failed") {
    return outcome.refused === true
      ? { word: "expired", request }
      : { word: "reopen", request, reason: outcome.reason };
  }
  // A timeout leaves delivery unknown until the driver closes the request.
  return { word: "not-known" };
};

/** An idle conversation may have no further events after the driver went away. */
export const hasPendingAnswer = (state: AnswerState): boolean =>
  Object.keys(state.answering).some((id) => {
    const { word } = answerFate(state, id);
    return word === "pending" || word === "not-known";
  });

export const settleDriverAnswer = (
  b: StepBuilder,
  id: string,
  outcome?: EffectOutcome | "session-ended",
): void => {
  const fate = answerFate(b.state, id, outcome);
  switch (fate.word) {
    case "settled":
    case "pending":
    case "not-known":
      return;
    case "expired":
      b.emit({
        _tag: "RequestClosed",
        runId: fate.request.runId,
        requestId: fate.request.id,
        state: "expired",
      });
      return;
    case "reopen": {
      const { request } = fate;
      reopenCarried(b, request, fate.reason);
      const run = b.state.runs[request.runId];
      if (run?.state === "running") markWaiting(b, run, request.id);
    }
  }
};

export const expireLostAnswers = (b: StepBuilder, before: ConversationState): void => {
  const gone =
    before.session?.id !== b.state.session?.id || b.envelope.command._tag === "Recovered";
  if (!gone && before.activeRunId === b.state.activeRunId) return;
  for (const id of Object.keys(b.state.answering)) {
    settleDriverAnswer(b, id, gone ? "session-ended" : undefined);
  }
};

export const closeDriverRequest = (
  b: StepBuilder,
  signal: Extract<ProviderSignal, { kind: "request-closed" }>,
): void => {
  const request =
    Object.values(b.state.requests).find((open) => open.key === signal.key) ??
    Object.values(b.state.answering).find(
      (request) => request.dismissible !== true && request.key === signal.key,
    );
  if (request === undefined) return;
  b.emit({
    _tag: "RequestClosed",
    runId: request.runId,
    requestId: request.id,
    state: signal.state,
  });
  resumeIfAnswered(b, request.runId);
  admitNext(b);
};

/** A turn that ended waits on nothing: a filed turn's ask can belong to a run that ended before it. */
export const lapseParked = (b: StepBuilder, turn: string): void => {
  for (const request of Object.values(b.state.requests)) {
    if (request.byHelper !== true || request.parks !== turn) continue;
    b.emit({
      _tag: "RequestClosed",
      runId: request.runId,
      requestId: request.id,
      state: "lapsed",
    });
    resumeIfAnswered(b, request.runId);
  }
};

export const hasCardChoice = (request: OpenRequest): boolean => {
  switch (request.kind) {
    case "start":
      return request.start !== undefined && request.start.places?.length !== 0;
    case "board-plan":
      return request.boardPlan !== undefined;
    case "board":
    case "vault":
    case "secret":
    case "origin":
    case "mirror":
      return request[request.kind] !== undefined;
    case "github-send":
      return request.githubSend !== undefined;
    default:
      return false;
  }
};

export const answeringTurn = (state: ConversationState, request: OpenRequest) => {
  const asking = state.runs[request.runId];
  const session = state.session;
  if (
    asking !== undefined &&
    (asking.state === "running" || asking.state === "waiting") &&
    session !== null &&
    session.id === asking.sessionId
  )
    return { asking, session };
};

export const answer = (b: StepBuilder, command: Extract<Command, { _tag: "Answer" }>): void => {
  const request = b.state.requests[command.requestId];
  if (request === undefined) throw new Rejected("unknown-request");
  if (!request.answerable) throw new Rejected("not-answerable");
  if (isCardAsk(request.kind) && !hasCardChoice(request)) throw new Rejected("not-answerable");
  if (request.kind === "vault") return answerVault(b, request, command);
  if (request.kind === "secret") return answerSecret(b, request, command);
  if (request.kind === "origin") return answerOrigin(b, request, command);
  if (request.kind === "mirror") return answerMirror(b, request, command);
  if (request.kind === "github-send") return answerGithubSend(b, request, command);
  if (request.kind === "start") return answerStart(b, request, command);
  if (request.kind === "board" || request.kind === "board-plan")
    return answerBoard(b, request, command);
  if (request.dismissible === true) return answerByMessage(b, request, command);
  const summary = answerSaid(request, command);
  // A helper's ask may outlive the run the state keeps: the session it asked in takes the answer.
  const run = b.state.runs[request.runId];
  const sessionId =
    run?.sessionId ?? (request.byHelper === true ? (b.state.session?.id ?? null) : null);
  const effect = b.effect("provider.respond", request.id, request.answers + 1, request.runId, {
    requestId: request.id,
    key: request.key,
    sessionId,
    answer:
      command.call === true
        ? calledAnswer(command.answer, request, b.state.session?.driver)
        : command.answer,
  });
  b.emit({
    _tag: "RequestAnswered",
    runId: request.runId,
    requestId: request.id,
    by: b.envelope.principal,
    summary,
    effectId: effect,
    ...(request.kind === "question" ? questionAnswer(command.answer) : {}),
    ...(command.call === true ? { call: true as const } : {}),
  });
  b.result = { ...b.result, requestId: request.id, runId: request.runId };
  resumeIfAnswered(b, request.runId);
};

/**
 * What the record says of an answer. An approval whose agent offered its answers says the scope of
 * the one given, and takes no grant the agent did not offer.
 */
export const answerSaid = (
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): string => {
  if (request.options === undefined) return command.summary;
  const { decision } = (command.answer ?? {}) as { readonly decision?: unknown };
  if (decision === "decline") return "Declined";
  if (decision === "cancel") return "Cancelled";
  const chosen = request.options.find((option) => option.decision === decision);
  if (chosen === undefined)
    throw new Rejected(
      "not-answerable",
      "The agent does not offer that answer. Reload the page to see the ones it offers.",
    );
  if (chosen.decision === "accept") return "Approved";
  return chosen.decision === "acceptForSession"
    ? "Approved for this session"
    : `Approved: ${chosen.label}`;
};

/**
 * A question asked by message (Codex's async question) takes its answer as V1 gives it: the
 * person's message, each question with its answer and the names of the files attached to it, the
 * pictures beside it; the question's record keeps the answer, as one answered on its card does. The driver has no call waiting for it. The request is answered once that
 * message reaches the agent (`markStarted`), and opens again if it never does (`endRun`).
 */
const answerByMessage = (
  b: StepBuilder,
  request: OpenRequest,
  command: Extract<Command, { _tag: "Answer" }>,
): void => {
  const given = questionAnswer(command.answer);
  const answers = (given.answers ?? {}) as Readonly<Record<string, unknown>>;
  const byQuestion = given.attachmentsByQuestionId ?? {};
  const unanswered = () => new Rejected("empty-message", "Answer each question before sending.");
  const questions = request.questions ?? [];
  if (questions.length === 0) throw unanswered();
  const replies = questions.map((question) => {
    const said = saidOf(answers[question.id]);
    const files = byQuestion[question.id] ?? [];
    if (said === null || (said === "" && files.length === 0)) throw unanswered();
    const named = files.map((file) => `Attached file: ${file.name} (${file.id})`).join("\n");
    return [`${question.question}\n${said}`, named].filter(Boolean).join("\n");
  });
  // The message carries every attachment as V1's does: pictures and files, each also named.
  const attachments = Object.values(byQuestion).flat();
  const text = replies.join("\n\n");
  // The person's record keeps the plain words; the agent hears what a spoken answer means.
  const said = command.call === true ? saidOnCall(text) : text;
  const told = wasCut(request) ? afterCut(said) : said;
  // The question's record keeps the answer, as one given on its card does: every agent's answered
  // question draws the same. The message carrying it names the question and draws nothing.
  const from = { kind: "answer", request: request.id } as const;
  const answered = {
    _tag: "RequestAnswered",
    runId: request.runId,
    requestId: request.id,
    by: b.envelope.principal,
    summary: command.summary,
    ...given,
    ...(command.call === true ? { call: true as const } : {}),
  } as const;
  const intoTurn = answeringTurn(b.state, request);
  if (intoTurn) {
    const { asking, session } = intoTurn;
    // The agent waits inside the turn that asked (Codex sleeps until the input comes): the
    // answer goes into that turn, as V1's turn start does, measured on Codex 0.161.0.
    const effect = steerInto(b, asking, session.id, text, attachments, told, from);
    b.emit({ ...answered, effectId: effect });
    b.result = { ...b.result, requestId: request.id, runId: asking.id };
    return;
  }
  // Its turn is over: the answer is the next message, a run of its own, unless it wakes a later turn
  // asleep on another question.
  const carrier = deriveRunId(b.state.conversationId, b.state.nextRunOrdinal);
  const into = send(b, {
    _tag: "Send",
    text,
    told,
    attachments,
    from,
    ...(b.state.interactionMode === null ? {} : { interactionMode: b.state.interactionMode }),
  });
  if (into !== undefined) {
    b.emit({ ...answered, effectId: into });
    b.result = { ...b.result, requestId: request.id };
    return;
  }
  b.emit({ ...answered, bySend: carrier });
  b.result = { ...b.result, requestId: request.id, runId: carrier };
};

/**
 * A question's answer as the person's words: what they typed, or the options they chose, each on
 * its own line (a question that takes several answers one list). `null` for anything else.
 */
const saidOf = (answer: unknown): string | null => {
  if (typeof answer === "string") return answer.trim();
  if (!Array.isArray(answer) || answer.some((chosen) => typeof chosen !== "string")) return null;
  return (answer as ReadonlyArray<string>)
    .map((chosen) => chosen.trim())
    .filter((chosen) => chosen !== "")
    .join("\n");
};

/**
 * A request closed unanswered: only one its agent does not wait on, so nothing reaches the agent
 * (as V1's dismissal). The run it held resumes. A start card is one too, closed by its person's Not
 * now: its run has ended or goes on without it, so nothing waits on it, yet no message answers it.
 */
export const dismissible = (request: OpenRequest) => {
  if (request.dismissible !== true && request.kind !== "start") return false;
  return true;
};
export const dismiss = (b: StepBuilder, id: RequestId): void => {
  const request = b.state.requests[id];
  if (request === undefined) throw new Rejected("unknown-request");
  if (!dismissible(request)) throw new Rejected("not-dismissible");
  b.emit({ _tag: "RequestClosed", runId: request.runId, requestId: id, state: "dismissed" });
  b.result = { ...b.result, requestId: id, runId: request.runId };
  resumeIfAnswered(b, request.runId);
  // At rest, the session it kept open is idle from now.
  admitNext(b);
};

/** Agents that read an answer as text; every other matches it against the options it offered. */
const READ_ANSWERS: ReadonlySet<string | undefined> = new Set(["claudeAgent", "codex"]);

/** Whether the question offered these very words, or nothing says what it offered. */
const offered = (request: OpenRequest, said: string): boolean =>
  request.asked === undefined ||
  request.asked.some((entry) => {
    const { options } = (entry ?? {}) as { readonly options?: ReadonlyArray<unknown> };
    return (options ?? []).some((option) => {
      const { label, value } = (option ?? {}) as {
        readonly label?: string;
        readonly value?: string;
      };
      return label === said || value === said;
    });
  });

/**
 * The answer as the agent hears it from a call: the note after the last one's words, but an option
 * goes alone to an agent that matches it.
 */
const calledAnswer = (
  answer: unknown,
  request: OpenRequest,
  driver: string | undefined,
): unknown => {
  const whole = (answer ?? {}) as { readonly answers?: Readonly<Record<string, unknown>> };
  const last = Object.entries(whole.answers ?? {}).at(-1);
  const said = last === undefined ? null : saidOf(last[1]);
  return last === undefined ||
    said === null ||
    (!READ_ANSWERS.has(driver) && offered(request, said))
    ? answer
    : { ...whole, answers: { ...whole.answers, [last[0]]: saidOnCall(said) } };
};

/** What a question's record keeps of its answer: the words and pictures, by question id. */
const questionAnswer = (
  answer: unknown,
): Pick<
  Extract<EventDraft, { _tag: "RequestAnswered" }>,
  "answers" | "attachmentsByQuestionId"
> => {
  if (typeof answer !== "object" || answer === null) return {};
  const given = answer as {
    readonly answers?: ProviderUserInputAnswers;
    readonly attachmentsByQuestionId?: UserInputAttachments;
  };
  return {
    ...(given.answers === undefined ? {} : { answers: given.answers }),
    ...(given.attachmentsByQuestionId === undefined
      ? {}
      : { attachmentsByQuestionId: given.attachmentsByQuestionId }),
  };
};

/** The requests that still need a live driver, in one run or the whole conversation. */
export const remainingWaits = <R extends Pick<OpenRequest, "runId" | "kind" | "dismissible">>(
  state: { readonly requests: Readonly<Record<string, R>> },
  id?: RunId,
): ReadonlyArray<R> =>
  Object.values(state.requests).filter(
    (request) => (id === undefined || request.runId === id) && !isRecordKeptAsk(request),
  );

const resumeIfAnswered = (b: StepBuilder, id: RunId): void => {
  // A question asked by message outlives its run, which the state may no longer hold.
  const run = b.state.runs[id];
  if (run === undefined || run.state !== "waiting") return;
  if (remainingWaits(b.state, id).length > 0) return;
  markResumed(b, run);
};
