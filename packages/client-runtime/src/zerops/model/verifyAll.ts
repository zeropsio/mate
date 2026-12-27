import type { ZeropsOperation } from "./types.ts";

/** The subject of a check of every service. */
export const ALL_SERVICES = "all services";

/** What a check that failed says of its service. */
export const NOT_HEALTHY = "Not healthy";

/** `operation` with a check of every service also as one check of each (`services`). */
export function withServiceChecks(operation: ZeropsOperation): ZeropsOperation {
  if (
    operation.kind !== "verify" ||
    operation.subject !== ALL_SERVICES ||
    operation.phase === "running" ||
    operation.steps.length === 0
  )
    return operation;
  const { explanation: _explanation, closing: _closing, ...shared } = operation;
  const services = operation.steps.map((step): ZeropsOperation => {
    const failed = step.state === "failed";
    return {
      ...shared,
      key: `${operation.key}:${step.label}`,
      subject: step.label,
      target: { hostname: step.label },
      phase: failed ? "failed" : operation.phase === "failed" ? "done" : operation.phase,
      statusWord: failed ? NOT_HEALTHY : "Healthy",
      steps: step.checks ?? [],
      ...(failed && step.note !== undefined ? { explanation: { reason: step.note } } : {}),
    };
  });
  return { ...operation, services };
}
