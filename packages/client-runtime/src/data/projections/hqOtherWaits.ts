/**
 * What HQ says of each other organization the person used Mate in, by its id. An organization
 * without an entry is one HQ says nothing of; the shown one has an entry only once it is muted.
 */
import { hqMutedOrganizationsScope } from "../families/hqMutedOrganizations.ts";
import { hqOtherWaitsScope, otherWaitsDemand } from "../families/hqOtherWaits.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface OtherWait {
  /** How much waits for them there, "unknown" while HQ has not counted it. */
  readonly count: number | "unknown";
  readonly muted: boolean;
}
export type OtherWaits = Readonly<Record<string, OtherWait>>;

export const otherWaits: Projection<string, OtherWaits> = {
  name: "otherWaits",
  keyOf: (orgId) => orgId,
  demand: (_read, orgId) => [otherWaitsDemand(orgId)],
  derive: (read, orgId) => {
    const muted = new Set(read.members(hqMutedOrganizationsScope(orgId)).ids);
    const said = read.members(hqOtherWaitsScope(orgId)).ids;
    return Object.fromEntries(
      [...new Set([...said, ...muted])].map((id) => {
        const fact = read.fact("hqOtherWaits", id);
        const count = fact.kind === "known" ? (fact.value.count ?? "unknown") : "unknown";
        return [id, { count, muted: muted.has(id) }];
      }),
    );
  },
  equals: sameValue,
};

/**
 * Whether `otherWaits` is HQ's whole answer: until then, as just after a change of the shown
 * organization, one missing from it is not known yet, never lost.
 */
export const otherWaitsWhole: Projection<string, boolean> = {
  name: "otherWaitsWhole",
  keyOf: (orgId) => orgId,
  demand: (_read, orgId) => [otherWaitsDemand(orgId)],
  derive: (read, orgId) => read.members(hqOtherWaitsScope(orgId)).coverage === "complete",
  equals: (left, right) => left === right,
};

/** Something waits there, and the person did not mute it. */
export const needsElsewhere = (said: OtherWait | undefined): boolean =>
  said !== undefined && !said.muted && said.count !== "unknown" && said.count > 0;
