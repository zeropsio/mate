import { CommandId, type RunId, SIGNED_IN_WAKE } from "@t3tools/contracts";
import type { ConversationState, RunRecord } from "./state.ts";

const loginBriefId = (id: RunId, take: number) => CommandId.make(`login-brief:${id}:${take}`);

export const afterSignIn = (run: RunRecord): run is RunRecord & { readonly joins: RunId } =>
  run.joins !== null && run.trigger.kind === "wake" && run.trigger.cause === SIGNED_IN_WAKE;

/** The login a brief already sent once goes again on: its later sends are no new start. */
export const sentLogin = (state: ConversationState, id: RunId) => {
  const end = state.runs[id]?.end;
  const loginId = end?.kind === "failed" ? end.admission?.loginId : undefined;
  return loginId === undefined ? undefined : { loginId };
};

export const loginBrief = (state: ConversationState, id: RunId, now: number, retry?: RunRecord) => {
  const run = state.runs[id];
  if (
    run === undefined ||
    run.trigger.kind !== "person" ||
    run.principal.kind !== "person" ||
    run.personBody?.from.kind !== "task" ||
    run.personBody.delivery.state !== "refused" ||
    run.startedAt !== null ||
    run.end?.kind !== "failed" ||
    run.end.admission?.reason !== "expired-login" ||
    run.endedAt === null ||
    now >= run.endedAt + 86_400_000 ||
    state.archived ||
    state.agent === null ||
    state.agent.instanceId !== run.preparedFor ||
    state.lastWordSeq !== run.sinceSeq ||
    Object.values(state.runs).some((other) => other.joins === id && other.id !== retry?.id) ||
    (state.activeRunId !== null && state.activeRunId !== retry?.id) ||
    state.queue.some((queued) => queued !== retry?.id)
  )
    return;
  const take = state.takes.find((each) => each.taskId === run.taskId);
  if (
    take?.state !== "taken" ||
    take.briefSeq !== run.sinceSeq ||
    take.number === undefined ||
    take.number !== run.takeNumber
  )
    return;
  return {
    commandId: loginBriefId(id, take.number),
    take: take.number,
    loginId: run.end.admission.loginId,
    refusedAt: run.endedAt,
    principal: run.principal,
    trigger: run.trigger,
    instanceId: run.preparedFor,
  };
};
