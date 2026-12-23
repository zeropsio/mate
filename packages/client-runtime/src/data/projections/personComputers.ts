import { type ComputersView, computersUnheard } from "../../zerops/computers.ts";
import { personComputersId, personComputersScope } from "../families/personComputers.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/**
 * The Your computers tab's view: `undefined` before the Mate answers, `"unavailable"` where it cannot
 * show one for this viewer, else its computers, each with the open app's window while there is one.
 */
export const personComputers: Projection<string, ComputersView | "unavailable" | undefined> = {
  name: "personComputers",
  keyOf: (environmentId) => environmentId,
  derive: (read, environmentId) => {
    const stream = read.stream(personComputersScope(environmentId));
    if (stream.phase === "refused") return "unavailable";
    const fact = read.fact("personComputers", personComputersId(environmentId));
    if (fact.kind !== "known") return undefined;
    return stream.phase === "live" ? fact.value : computersUnheard(fact.value);
  },
  equals: sameValue,
};
