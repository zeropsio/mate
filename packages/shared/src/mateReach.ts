/**
 * What a person reaches in a Mate, by door: the one rule the Mate's gate and the web read.
 *
 * Two axes decide it. The conversation is the operator's: HQ names who `operates` it, everyone
 * else `reads` it. The project follows the person's Zerops role on it, as `projectReach` reads it.
 *
 * A Mate's web is its owner's way into its server. Others with Full access to the project read the
 * conversation and the project's files; the terminal and the rest of the server are the owner's.
 * They enter the server through Zerops, and that is no reason for a door to open here: every way in
 * that Mate itself gives is decided by whose Mate it is. While a Mate has no owner, whoever may
 * claim it operates it.
 *
 * - `read`: the conversation and what Zerops shows Read only (state, structure, telemetry).
 * - `work`: the project's files, Git and data, for whoever has Full access to the project.
 * - `administer`: deploying the Mate itself (Update), for the same people.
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
