/**
 * Whether an agent's call hands a change over, and the call's input it reads that from: one
 * question every reader of a handover asks (a turn's change in the client, the conversation a
 * merged change wakes on the server), over a call's shown fields as each driver keeps them.
 *
 * @module changeHandover
 */

import { RECIPE_REPO } from "./recipeRepo.ts";

/** zcp's tool whose actions open, describe and close a change, and propose the setup's. */
const ZCP_CHANGE_TOOL = "zerops_workflow";

/**
 * Whether the action hands the person a Draft: open-change always, describe-change only as the
 * agent's explicit handover (`handover: true`, or the text zcp takes for it); without it describe-change is a working note on a
 * Draft still being worked on, which hands nothing over. close-change names one it ends.
 */
const isDraftAction = (action: string, input: Readonly<Record<string, unknown>> | undefined) =>
  action === "open-change" ||
  (action === "describe-change" && (input?.handover === true || input?.handover === "true"));

/**
 * Its action that proposes a part, a scale or the front door to the setup repository, or opens the
 * agent's own edit there: its answer names the Mate's setup change when zcp holds one, and a
 * choice or refusal that leaves none names none (`zeropsio/zcp:docs/spec-mate.md`, group-recipe).
 */
const SETUP_ACTION = "group-recipe";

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

const actionOf = (toolName: string, input: Readonly<Record<string, unknown>> | undefined) =>
  toolName === ZCP_CHANGE_TOOL && typeof input?.action === "string" ? input.action : undefined;

/**
 * Whether a call of `toolName` (bare, as zcp's result names it) with `input` hands a change over
 * once its answer names one: zcp's open-change or its describe-change handover naming the Draft, or its
 * group-recipe naming the setup change. Every reader of a handover (a turn's change, the
 * conversation a merged change wakes) asks this one question.
 */
export function isHandoverCall(
  toolName: string,
  input: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const action = actionOf(toolName, input);
  return action !== undefined && (isDraftAction(action, input) || action === SETUP_ACTION);
}

/**
 * Whether an open-change or describe-change is aimed at the setup repository. A setup change takes
 * no hand-over: HQ judges it on each push to its branch (`zeropsio/zcp:docs/spec-mate.md`, a
 * change's description), so such a call hands over no Draft, and its refusal is no Draft's.
 */
export function isSetupHandoverCall(
  toolName: string,
  input: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const action = actionOf(toolName, input);
  if (action !== "open-change" && action !== "describe-change") return false;
  // zcp's target is `service`; agents also write `repository`, which zcp's input carries too.
  return input?.service === RECIPE_REPO || input?.repository === RECIPE_REPO;
}

/**
 * Whether the call hands a Draft over (open-change, describe-change with `handover`): whose failure
 * is a Draft's refusal, and whose answer carries HQ's acknowledgement once it took the Draft. A setup proposal zcp
 * refused, and a hand-over aimed at the setup repository, are no Draft's.
 */
export function isDraftHandoverCall(
  toolName: string,
  input: Readonly<Record<string, unknown>> | undefined,
): boolean {
  const action = actionOf(toolName, input);
  return (
    action !== undefined && isDraftAction(action, input) && !isSetupHandoverCall(toolName, input)
  );
}
