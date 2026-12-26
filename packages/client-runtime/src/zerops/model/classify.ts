/**
 * Which of four things a tool call becomes in the client: a card the
 * operations reducer folds into a `ZeropsOperation`, a generic transcript
 * row, hidden from the timeline entirely, or — while still `inProgress` with
 * no arguments yet — not renderable at all (§2.3 R4).
 *
 * A Zerops tool is a card once its result holds a proposal (`proposal.ts`); an
 * organization tool's read (`zerops_org_*`), and a proposal not yet returned,
 * are the plain row any call is.
 *
 * `toolName` is already normalized (no `mcp__<server>__` prefix) — see
 * `ZeropsCall`. Evaluated once, on the merged call, never per row (R4): a
 * `zerops_workflow` whose completed row has `action=complete` cannot be
 * classified `generic` from a `{}` started row and end up as a work row
 * beside its own card.
 */
import { ORG_TOOL_PREFIX, readZeropsProposal } from "./proposal.ts";
import type { ZeropsCallStatus } from "./types.ts";

type ZeropsCallClass = "hidden" | "generic" | "card" | "pending-unclassifiable";

/** Tool calls that never contribute a transcript row, on any status. */
export const TIMELINE_HIDDEN_TOOL_NAMES: ReadonlySet<string> = new Set(["ToolSearch", "Skill"]);

const HIDDEN_WORKFLOW_ACTIONS: ReadonlySet<string> = new Set(["status", "list", "close-mode"]);

const BOOTSTRAP_CONTINUATION_ACTIONS: ReadonlySet<string> = new Set([
  "complete",
  "skip",
  "resume",
  "reset",
]);

/** Tools whose classification needs real arguments — a `{}` input cannot yet be read. */
const PENDING_UNCLASSIFIABLE_TOOLS: ReadonlySet<string> = new Set([
  "zerops_workflow",
  "zerops_mount",
]);

const readString = (value: unknown): string | undefined =>
  typeof value === "string" && value.length > 0 ? value : undefined;

const isEmptyInput = (input: Record<string, unknown> | undefined): boolean =>
  input === undefined || Object.keys(input).length === 0;

/** Whether zcp's answer to a bootstrap call says it is of `kind`, its first field. */
const answersKind = (resultText: string | undefined, ...kinds: ReadonlyArray<string>): boolean => {
  const kind = /^\s*\{\s*"kind"\s*:\s*"([a-z-]+)"/u.exec(resultText ?? "")?.[1];
  return kind !== undefined && kinds.includes(kind);
};

const carriesPlan = (plan: unknown): boolean =>
  Array.isArray(plan) ? plan.length > 0 : plan !== undefined && plan !== null && plan !== "";

/**
 * The route a bootstrap start takes: the one it names, else `classic` once it carries its plan,
 * as zcp starts it (`startsMatePlan`), or once its answer says it began: the wire leaves a long
 * plan out of the input. None for a start with neither.
 */
export function bootstrapStartRoute(
  input: Record<string, unknown> | undefined,
  resultText: string | undefined,
): string | undefined {
  const route = readString(input?.route);
  if (route !== undefined) return route;
  return carriesPlan(input?.plan) || answersKind(resultText, "session-active")
    ? "classic"
    : undefined;
}

/** `action=start workflow=bootstrap` that takes a route — the bootstrap session's founder. */
export function isBootstrapStartWithRoute(
  input: Record<string, unknown> | undefined,
  resultText: string | undefined,
): boolean {
  const action = readString(input?.action);
  const workflow = readString(input?.workflow);
  return (
    action === "start" &&
    workflow === "bootstrap" &&
    bootstrapStartRoute(input, resultText) !== undefined
  );
}

/** `action=start workflow=bootstrap` with no route and no plan — answered by a menu or a guide, hidden from the timeline. */
export function isBootstrapRouteMenuStart(
  input: Record<string, unknown> | undefined,
  resultText: string | undefined,
): boolean {
  const action = readString(input?.action);
  const workflow = readString(input?.workflow);
  return (
    action === "start" &&
    workflow === "bootstrap" &&
    bootstrapStartRoute(input, resultText) === undefined
  );
}

/**
 * A start with a route that began nothing: zcp answered with its guide to the call that carries
 * the plan (`start-guide`, "Nothing has started"), or with its menu of routes. The agent's reading.
 */
export function isBootstrapGuideAnswer(
  input: Record<string, unknown> | undefined,
  resultText: string | undefined,
): boolean {
  return (
    isBootstrapStartWithRoute(input, resultText) &&
    answersKind(resultText, "start-guide", "route-menu")
  );
}

/**
 * A `zerops_workflow` call that is part of a bootstrap session's lifecycle —
 * the single source of truth both `classifyZeropsCall` (hidden/generic/card)
 * and the operations reducer (which calls become kind `bootstrap`, on any
 * status) read to agree on what a bootstrap call is.
 *
 * The route-menu reply is excluded explicitly: it has `workflow: "bootstrap"`
 * too, but it is never itself a session call — successfully it is the hidden
 * menu prompt, and on failure (no session ever established) it is its own
 * `error` operation, never a bootstrap one.
 */
export function isBootstrapSessionCall(
  input: Record<string, unknown> | undefined,
  resultText: string | undefined,
): boolean {
  if (isBootstrapRouteMenuStart(input, resultText)) {
    return false;
  }
  if (isBootstrapStartWithRoute(input, resultText)) {
    return true;
  }
  const action = readString(input?.action);
  if (action !== undefined && BOOTSTRAP_CONTINUATION_ACTIONS.has(action)) {
    return true;
  }
  return readString(input?.workflow) === "bootstrap";
}

/** Called only when the call did not fail — the caller returns "card" on failure first. */
function classifyZeropsWorkflow(
  input: Record<string, unknown> | undefined,
  status: ZeropsCallStatus,
  resultText: string | undefined,
): ZeropsCallClass {
  if (isBootstrapGuideAnswer(input, resultText)) {
    return "hidden";
  }
  // A new part's start with no plan yet may answer with the guide alone: only its answer says
  // whether anything began.
  if (
    status === "inProgress" &&
    isBootstrapStartWithRoute(input, resultText) &&
    bootstrapStartRoute(input, resultText) === "classic" &&
    !carriesPlan(input?.plan)
  ) {
    return "pending-unclassifiable";
  }
  const action = readString(input?.action);
  if (action !== undefined && HIDDEN_WORKFLOW_ACTIONS.has(action)) {
    return "hidden";
  }
  if (isBootstrapRouteMenuStart(input, resultText)) {
    return "hidden";
  }
  return isBootstrapSessionCall(input, resultText) ? "card" : "generic";
}

/** Called only when the call did not fail — the caller returns "card" on failure first. */
function classifyZeropsMount(input: Record<string, unknown> | undefined): ZeropsCallClass {
  return readString(input?.action) === "status" ? "hidden" : "card";
}

/**
 * A call asking the person for a secret in the application's stage or production
 * (`zerops_propose_env secret=true`), or closing that ask (`withdraw=true`): a vault ask, its card the same as `zerops_env action=request`'s.
 */
export function isEnvironmentSecretAsk(
  toolName: string,
  input: Record<string, unknown> | undefined,
): boolean {
  const set = (flag: unknown) =>
    flag === true || (typeof flag === "string" && flag.toLowerCase() === "true");
  return toolName === "zerops_propose_env" && (set(input?.secret) || set(input?.withdraw));
}

const CARD_ZEROPS_TOOLS: ReadonlySet<string> = new Set([
  "zerops_deploy",
  "zerops_deploy_batch",
  "zerops_import",
  "zerops_verify",
  "zerops_subdomain",
  "zerops_delete",
  "zerops_scale",
  "zerops_manage",
  "zerops_env",
  "zerops_dev_server",
  "zerops_browser",
  "zerops_logs",
  "zerops_events",
  "zerops_process",
  "zerops_discover",
  "zerops_standup",
]);

/**
 * Whether a call becomes a hidden row, a generic transcript row, a card the
 * operations reducer folds, or nothing yet — never which `ZeropsOperationKind`
 * it is; that is the reducer's own job, since folding needs more than this.
 */
export function classifyZeropsCall(
  toolName: string,
  input: Record<string, unknown> | undefined,
  status: ZeropsCallStatus,
  resultText?: string,
): ZeropsCallClass {
  if (!toolName.startsWith("zerops_")) {
    return TIMELINE_HIDDEN_TOOL_NAMES.has(toolName) ? "hidden" : "generic";
  }
  if (status === "failed") {
    return "card";
  }
  if (
    readZeropsProposal(toolName, resultText) !== undefined ||
    isEnvironmentSecretAsk(toolName, input)
  ) {
    return "card";
  }
  if (toolName.startsWith(ORG_TOOL_PREFIX)) {
    return "generic";
  }
  if (
    PENDING_UNCLASSIFIABLE_TOOLS.has(toolName) &&
    isEmptyInput(input) &&
    (status === "inProgress" || status === "interrupted")
  ) {
    // Still running with no arguments: cannot yet be read at all. Once
    // orphaned with no arguments ever having arrived, it is shown honestly —
    // as a generic row, never silently forever-pending (§2.6 F3 h/g).
    return status === "inProgress" ? "pending-unclassifiable" : "generic";
  }
  if (toolName === "zerops_workflow") {
    return classifyZeropsWorkflow(input, status, resultText);
  }
  if (toolName === "zerops_mount") {
    return classifyZeropsMount(input);
  }
  return CARD_ZEROPS_TOOLS.has(toolName) ? "card" : "generic";
}
