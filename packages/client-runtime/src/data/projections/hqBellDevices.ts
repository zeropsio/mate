/** The person's devices HQ rings, as Settings › Notifications reads them. */
import type { HqBellView } from "@t3tools/shared/hqIntake";
import { bellId, bellScope, type BellKey } from "../families/hqBellDevices.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export type BellRead =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly view: HqBellView }
  | { readonly state: "failed"; readonly words: string };

export const bellRead: Projection<BellKey, BellRead> = {
  name: "bellRead",
  keyOf: bellId,
  derive: (read, key) => {
    const fact = read.fact("hqBellDevices", bellId(key));
    if (fact.kind === "known") return { state: "known", view: fact.value };
    const { fault } = read.stream(bellScope(key));
    return fault === null ? { state: "reading" } : { state: "failed", words: fault.message };
  },
  equals: sameValue,
};
