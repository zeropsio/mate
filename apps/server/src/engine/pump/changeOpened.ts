/**
 * A change in HQ the agent opened, read off zcp's answer to `zerops_workflow
 * action="open-change"`: its number (`pullRequest`), its address (`pullRequestUrl`,
 * `<hq>/changes/<appId>/<repo>/<n>`), which names its application and repository, and its branch
 * (`branch`, the one HQ bound it to; none from an HQ that named none). Every agent opens a change
 * through this one tool, so the conversation that called it is the one that opened the change,
 * whichever agent it runs. An answer with a task receipt already has its link in HQ. The
 * separate `task.change` write serves older zcp installations.
 *
 * @module engine/pump/changeOpened
 */
import type { ItemBody } from "@t3tools/contracts";
import { changeOfZcpAnswer } from "@t3tools/shared/hqChanges";

import { zcpAnswerOfCall } from "./vaultAsk.ts";

/** zcp's tool whose `open-change` action opens a change in HQ. */
export const CHANGE_OPEN_TOOL = "zerops_workflow";

/** The action of the tool that opens a change; its describe and close answer the same fields. */
export const CHANGE_OPEN_ACTION = "open-change";

/** A change an `open-change` call answered open. */
export interface ChangeOpened {
  readonly hq: string;
  readonly appId: string;
  readonly repo: string;
  readonly number: number;
  readonly branch?: string;
}

/**
 * The change a closed `open-change` call answered open; `null` for every other call — another
 * action of the same tool (`describe-change`, `close-change`) names the same change in the same
 * fields and opens none. `args` are the call's arguments as its agent gave them
 * (`SpiToolCall.arguments`).
 */
export function changeOpenedOfCall(body: ItemBody, args: unknown): ChangeOpened | null {
  if (typeof args !== "object" || args === null || !("action" in args)) return null;
  if (args.action !== CHANGE_OPEN_ACTION) return null;
  const answer = zcpAnswerOfCall(body, CHANGE_OPEN_TOOL);
  if (answer === null || (typeof answer.task === "string" && answer.task !== "")) return null;
  const change = changeOfZcpAnswer(answer);
  if (change === null) return null;
  // A change zcp names has an address that parses: its origin is the HQ that holds it.
  const opened = { hq: new URL(String(answer.pullRequestUrl)).origin, ...change };
  const branch = typeof answer.branch === "string" ? answer.branch.trim() : "";
  return branch === "" ? opened : { ...opened, branch };
}
