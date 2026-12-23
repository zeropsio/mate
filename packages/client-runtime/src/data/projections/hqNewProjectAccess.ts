import type { HqNewProjectAccess } from "@t3tools/contracts";

import {
  newProjectAccessId,
  newProjectAccessLink,
  type NewProjectAccessKey,
} from "../families/hqNewProjectAccess.ts";
import type { Projection } from "../store.ts";
import { streamTrouble } from "../streamMachine.ts";
import { sameValue } from "./equal.ts";

/** HQ's answer to who would reach a new project: only one read for the dialog open now. */
export type NewProjectAccessRead =
  | { readonly kind: "reading" }
  | { readonly kind: "ready"; readonly access: HqNewProjectAccess["access"] }
  | { readonly kind: "failed" };

export const newProjectAccess: Projection<NewProjectAccessKey, NewProjectAccessRead> = {
  name: "newProjectAccess",
  keyOf: newProjectAccessId,
  derive: (read, key) => {
    const fact = read.fact("hqNewProjectAccess", newProjectAccessId(key));
    if (fact.kind === "known") return { kind: "ready", access: fact.value };
    const link = newProjectAccessLink(key);
    return read.demanded(link) && streamTrouble(read.stream(link)) !== null
      ? { kind: "failed" }
      : { kind: "reading" };
  },
  equals: sameValue,
};
