/**
 * What a person reaches in a Mate, by door: the one rule the Mate's gate and the web read.
 *
 * Two axes decide it. The conversation is the operator's: HQ names who `operates` it, everyone
 * else `reads` it. The project and its container follow the person's Zerops role on the Mate's
 * project, as `projectReach` reads it: what Zerops shows or allows that role, the Mate shows and
 * allows too.
 *
 * - `read`: the conversation and what Zerops shows Read only (state, structure, telemetry).
 * - `work`: what Zerops' Full access gives: the project's files, data and runs.
 * - `administer`: deploying the Mate itself (Update), which Full access deploys as well.
 * - `operate`: the conversation's and the Mate's own verbs, on the operator's sign-ins, its terminal
 *   and its files outside the project.
 *
 * Pure: no clock, no network, no platform types.
 *
 * @module mateReach
 */
import { projectReach, type ZeropsOrgRole } from "./zeropsRoles.ts";

export type MateDoor = "read" | "work" | "administer" | "operate";

/** The person's standing in the Mate's conversation: its operator, or a reader of it. */
export type MateConversation = "operates" | "reads";

export type MateReach = Readonly<Record<MateDoor, boolean>>;

/** Which doors a person's standing in the conversation and role on the project open. */
export const mateReach = (input: {
  readonly conversation: MateConversation;
  readonly role: ZeropsOrgRole;
}): MateReach => {
  const reach = projectReach(input.role);
  const works = reach === "work" || reach === "administer";
  return {
    read: reach !== "none",
    work: works,
    administer: works,
    operate: input.conversation === "operates",
  };
};
