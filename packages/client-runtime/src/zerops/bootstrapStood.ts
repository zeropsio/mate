import type { ZeropsOperation, ZeropsStoodStage } from "./model/types.ts";

/** The time one turn ran, on the clock. */
interface TurnWindow {
  readonly fromMs: number;
  readonly toMs: number;
}

/**
 * The stages a setup stood up in one turn, by when zcp's answer said what they show: a setup waits
 * for the person's word on where the code lives, so it often begins in one turn and stands its
 * stage up in the next (Nela, 12-22: the turn that only asked had main's tile). None for any other
 * operation.
 */
export function stagesStoodIn(
  operation: ZeropsOperation,
  { fromMs, toMs }: TurnWindow,
): ReadonlyArray<ZeropsStoodStage> {
  if (operation.kind !== "bootstrap") return [];
  return (operation.stood ?? []).filter(({ at }) => {
    const ms = Date.parse(at);
    return ms >= fromMs && ms <= toMs;
  });
}

/**
 * A stage a setup stood up running main's own code (zcp's `parts` with `serves`) as the deploy it
 * is, as a stand-up's parts are, so the turn's result has its tile however the setup ran it (Rex,
 * 12-21: the stage of a repository brought in from GitHub was built inside the setup's call, and
 * the turn ended in words alone).
 */
export function stoodDeploy(
  operation: ZeropsOperation,
  { hostname, at }: ZeropsStoodStage,
): ZeropsOperation {
  const {
    explanation: _explanation,
    closing: _closing,
    session: _session,
    stood: _stood,
    ...shared
  } = operation;
  return {
    ...shared,
    key: `${operation.key}:${hostname}`,
    kind: "deploy",
    subject: hostname,
    kicker: `Deploy · ${hostname}`,
    target: { hostname },
    phase: "done",
    settledAt: at,
    statusWord: "Deployed",
    steps: [],
    links: [],
  };
}
