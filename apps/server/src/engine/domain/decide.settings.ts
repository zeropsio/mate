/**
 * What a person changes on the conversation: its model, its runtime mode, its agent, a rotated session.
 *
 * @module engine/domain/decide.settings
 */
import type { Principal, ProviderOptionSelection, RuntimeMode } from "@t3tools/contracts";
import { changedOptionIds } from "@t3tools/shared/modelOptions";

import type { Command } from "./command.ts";
import { Rejected, type StepBuilder } from "./decide.step.ts";
import { endsLiveWork, misfit } from "./decide.sessions.ts";
import { rotate, redispatch, actsForSomeone } from "./decide.runs.ts";

/**
 * Why a setting a run needs a new session for waits (V1's words, for every driver): the session it
 * would replace still runs the agent's background work.
 */
export const BACKGROUND_WORK_WORDS =
  "The agent is still running background work, and this change needs a new session that would end it. Wait for it to finish or stop it, or keep the current settings, then send the message again.";

/**
 * The crew rotates a conversation's session between turns: the boundary and the seed are recorded
 * at once (rule 9: what the agent is told is in the record); the next run closes the open session
 * (dispatch's `misfit`, the one place a session is replaced) and opens the next as the rotation
 * says, never under a running turn.
 */
export const rotateSession = (
  b: StepBuilder,
  command: Extract<Command, { _tag: "RotateSession" }>,
) => {
  if (b.state.archived) throw new Rejected("archived");
  const principal = b.envelope.principal;
  const by = principal.kind === "person" ? ({ kind: "person", principal } as const) : undefined;
  rotate(b, command.reason, command.fresh, command.seed, by);
};

/**
 * A change that only a new session runs with (a setting, another model or agent), asked while the agent's background work lives in
 * the session, is refused: it would end that work (V1 refuses it the same way). So is a message
 * that would need such a session.
 */
export const refuseOverWork = (b: Pick<StepBuilder, "state">): void => {
  const session = b.state.session;
  if (session !== null && endsLiveWork(b.state, misfit(b.state, session))) {
    throw new Rejected("background-work", BACKGROUND_WORK_WORDS);
  }
};

const sameOptions = (
  left: ReadonlyArray<ProviderOptionSelection> | undefined,
  right: ReadonlyArray<ProviderOptionSelection> | undefined,
) => changedOptionIds(left, right).length === 0;

/** The next model and its options: they apply from the next run on, never under a running turn. */
export const switchModel = (
  b: StepBuilder,
  model: string,
  options: ReadonlyArray<ProviderOptionSelection> | undefined,
): void => {
  if (b.state.archived) throw new Rejected("archived");
  const optionsChange = options !== undefined && !sameOptions(b.state.agent?.options, options);
  if (b.state.model === model && !optionsChange) return;
  b.emit({
    _tag: "ModelSwitched",
    model,
    by: b.envelope.principal,
    ...(optionsChange ? { options: [...options] } : {}),
  });
  refuseOverWork(b);
  redispatch(b);
};

/** How freely the agent works: from the next run on, in a session that resumes this one. */
export const setRuntimeMode = (b: StepBuilder, runtimeMode: RuntimeMode): void => {
  if (b.state.archived) throw new Rejected("archived");
  const by = b.envelope.principal;
  // The mode another person already chose is this person's choice too, for their own messages.
  const theirs = (author: Principal) =>
    by.kind === "person" && author.kind === "person" && author.subject === by.subject;
  const lifts =
    Object.values(b.state.runs).some(
      (run) => run.modeAtMost !== undefined && theirs(run.principal),
    ) ||
    Object.values(b.state.items).some(
      (item) =>
        item.modeAtMost !== undefined && item.by.kind === "person" && theirs(item.by.principal),
    );
  if (b.state.runtimeMode === runtimeMode && !lifts) return;
  b.emit({ _tag: "RuntimeModeSet", runtimeMode, by: b.envelope.principal });
  refuseOverWork(b);
  redispatch(b);
};

/**
 * The settings a person's message carries, set in its own step before the message is taken: the
 * agent or model it picks, then how freely it works.
 */
export const applyTurnSettings = (
  b: StepBuilder,
  settings: Extract<Command, { _tag: "Send" }>["settings"],
): void => {
  if (settings === undefined) return;
  if (settings.on !== undefined) chooseAgent(b, { _tag: "ChooseAgent", ...settings.on });
  if (settings.runtimeMode !== undefined) setRuntimeMode(b, settings.runtimeMode);
};

/**
 * A person's pick of another agent. Before the conversation has started, any instance. After, an
 * instance of its driver whose sessions resume the current one's carries the thread over, and the
 * next session resumes it; any other agent takes the conversation over, and its first session is
 * handed a brief of the record as it opens (`AgentAssigned.brief`). The first run it answers says
 * so (`RunAgent.switched`).
 */
export const chooseAgent = (
  b: StepBuilder,
  command: Extract<Command, { _tag: "ChooseAgent" }>,
): void => {
  actsForSomeone(b);
  if (b.state.archived) throw new Rejected("archived");
  const current = b.state.agent;
  if (current !== null && current.instanceId === command.instanceId) {
    return switchModel(b, command.model, command.options);
  }
  const started =
    b.state.nextRunOrdinal > 1 || b.state.session !== null || b.state.lastNativeRef !== null;
  const carried = current !== null && started;
  const keepsThread = carried && current.driver === command.driver && command.resumes;
  b.emit({
    _tag: "AgentAssigned",
    agent: {
      instanceId: command.instanceId,
      driver: command.driver,
      model: command.model,
      ...(command.options === undefined ? {} : { options: [...command.options] }),
      profile: current?.profile ?? { kind: "mate" },
    },
    by: b.envelope.principal,
    ...(keepsThread ? { keepsThread: true } : carried ? { brief: true } : {}),
  });
  refuseOverWork(b);
  redispatch(b);
};
