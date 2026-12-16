/**
 * Whether an agent's call hands a change over, and the call's input it reads that from: one
 * question every reader of a handover asks (a turn's Draft in the client, the conversation a merged
 * Draft wakes on the server), over a call's shown fields as each driver keeps them.
 *
 * @module changeHandover
 */

/** zcp's tool whose actions open, describe and close a change. */
const ZCP_CHANGE_TOOL = "zerops_workflow";

/** Its actions whose answer hands the person a Draft; close-change names one it ends. */
const HANDOVER_ACTIONS: ReadonlySet<string> = new Set(["open-change", "describe-change"]);

const recordOf = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)
    : undefined;

/**
 * A call's input as its shown fields keep it: `input`, where the server's activity projection keeps
 * every driver's arguments, or Codex's `item.arguments`. None while it shows none.
 */
export function shownCallInput(shown: unknown): Readonly<Record<string, unknown>> | undefined {
  const data = recordOf(shown);
  const input = recordOf(data?.input) ?? recordOf(recordOf(data?.item)?.arguments);
  return input === undefined || Object.keys(input).length === 0 ? undefined : input;
}

/**
 * Whether a call of `toolName` (bare, as zcp's result names it) with `input` hands a change over:
 * zcp's open-change or describe-change, whose answer names the Draft. Every reader of a handover
 * (a turn's Draft, the conversation a merged Draft wakes) asks this one question.
 */
export function isHandoverCall(
  toolName: string,
  input: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const action = input?.action;
  return toolName === ZCP_CHANGE_TOOL && typeof action === "string" && HANDOVER_ACTIONS.has(action);
}
