/** How much waits for the person in each other organization, by its id: only where something does. */
import { hqOtherWaitsScope, otherWaitsDemand } from "../families/hqOtherWaits.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export type OtherWaits = Readonly<Record<string, number>>;

export const otherWaits: Projection<string, OtherWaits> = {
  name: "otherWaits",
  keyOf: (orgId) => orgId,
  demand: (_read, orgId) => [otherWaitsDemand(orgId)],
  derive: (read, orgId) =>
    Object.fromEntries(
      read.members(hqOtherWaitsScope(orgId)).ids.flatMap((id) => {
        const fact = read.fact("hqOtherWaits", id);
        return fact.kind === "known" && fact.value.count > 0 ? [[id, fact.value.count]] : [];
      }),
    ),
  equals: sameValue,
};
