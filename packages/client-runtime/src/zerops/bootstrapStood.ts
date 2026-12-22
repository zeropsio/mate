import type { ZeropsOperation } from "./model/types.ts";

/**
 * A setup that stood its repository's main up (zcp's `parts` with `serves`, `ZeropsStoodStage`):
 * each stage that runs main's own code is a deploy of the turn, as a stand-up's parts are, so the
 * turn's result has its tile however the setup ran it (Rex, 12-21: the stage of a repository brought
 * in from GitHub was built inside the setup's call, and the turn ended in words alone).
 */
export function splitBootstrapStood(operation: ZeropsOperation): ZeropsOperation[] {
  const stages = stagesServing(operation, "main");
  if (stages.length === 0) return [operation];
  const {
    explanation: _explanation,
    closing: _closing,
    session: _session,
    stood: _stood,
    ...shared
  } = operation;
  return [
    operation,
    ...stages.map((hostname): ZeropsOperation => ({
      ...shared,
      key: `${operation.key}:${hostname}`,
      kind: "deploy",
      subject: hostname,
      kicker: `Deploy · ${hostname}`,
      target: { hostname },
      phase: "done",
      statusWord: "Deployed",
      steps: [],
      links: [],
    })),
  ];
}

/** The stages a setup stood up that show `serves`; none for any other operation. */
export function stagesServing(
  operation: ZeropsOperation,
  serves: "main" | "placeholder",
): ReadonlyArray<string> {
  return operation.kind !== "bootstrap"
    ? []
    : (operation.stood ?? [])
        .filter((stage) => stage.serves === serves)
        .map(({ hostname }) => hostname);
}
