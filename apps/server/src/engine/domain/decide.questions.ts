/**
 * An agent's question: answered on its card or by a message, dismissed, and the run resumed.
 *
 * @module engine/domain/decide.questions
 */
import {
  runId as deriveRunId,
  type ProviderUserInputAnswers,
  type RequestId,
  type RunId,
  type UserInputAttachments,
  isCardAsk,
} from "@t3tools/contracts";

import type { Command, EventDraft } from "./command.ts";
import type { OpenRequest } from "./state.ts";
import { Rejected, type StepBuilder } from "./decide.step.ts";
import { markResumed } from "./decide.runs.ts";
import { afterCut, wasCut } from "./decide.carried.ts";
import { steerInto } from "./decide.steer.ts";
import { send } from "./decide.send.ts";
import { saidOnCall } from "./told.ts";
import {
  answerBoard,
  answerVault,
  answerSecret,
  answerOrigin,
  answerMirror,
  answerStart,
} from "./decide.asks.ts";

export const answer = (b: StepBuilder, command: Extract<Command, { _tag: "Answer" }>): void => {
  const request = b.state.requests[command.requestId];
  if (request === undefined) throw new Rejected("unknown-request");
  if (!request.answerable) throw new Rejected("not-answerable");
  if (request.kind === "vault") return answerVault(b, request, command);
  if (request.kind === "secret") return answerSecret(b, request, command);
  if (request.kind === "origin") return answerOrigin(b, request, command);
  if (request.kind === "mirror") return answerMirror(b, request, command);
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
  });
  b.result = { ...b.result, requestId: request.id, runId: request.runId };
  resumeIfAnswered(b, request.runId);
};

/**
 * What the record says of an answer. An approval whose agent offered its answers says the scope of
 * the one given, and takes no grant the agent did not offer.
 */
const answerSaid = (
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
  } as const;
  const asking = b.state.runs[request.runId];
  const session = b.state.session;
  if (
    asking !== undefined &&
    (asking.state === "running" || asking.state === "waiting") &&
    session !== null &&
    session.id === asking.sessionId
  ) {
    // The agent waits inside the turn that asked (Codex sleeps until the input comes): the
    // answer goes into that turn, as V1's turn start does, measured on Codex 0.161.0.
    const effect = steerInto(b, asking, session.id, text, attachments, told, from);
    b.emit({ ...answered, effectId: effect });
    b.result = { ...b.result, requestId: request.id, runId: asking.id };
    return;
  }
  // Its turn is over: the answer is the next message, a run of its own.
  const carrier = deriveRunId(b.state.conversationId, b.state.nextRunOrdinal);
  send(b, {
    _tag: "Send",
    text,
    told,
    attachments,
    from,
    ...(b.state.interactionMode === null ? {} : { interactionMode: b.state.interactionMode }),
  });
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
export const dismiss = (b: StepBuilder, id: RequestId): void => {
  const request = b.state.requests[id];
  if (request === undefined) throw new Rejected("unknown-request");
  if (request.dismissible !== true && request.kind !== "start")
    throw new Rejected("not-dismissible");
  b.emit({ _tag: "RequestClosed", runId: request.runId, requestId: id, state: "dismissed" });
  b.result = { ...b.result, requestId: id, runId: request.runId };
  resumeIfAnswered(b, request.runId);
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

export const resumeIfAnswered = (b: StepBuilder, id: RunId): void => {
  // A question asked by message outlives its run, which the state may no longer hold.
  const run = b.state.runs[id];
  if (run === undefined || run.state !== "waiting") return;
  const holds = (request: OpenRequest) => request.runId === id && !isCardAsk(request.kind);
  if (Object.values(b.state.requests).some(holds)) return;
  markResumed(b, run);
};
