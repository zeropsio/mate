/** The organization's open read access requests as a screen reads them. */
import type { ReadAccessRequestRow } from "@t3tools/contracts";
import {
  readAccessId,
  readAccessLink,
  readAccessScope,
  type ReadAccessKey,
} from "../families/hqReadAccess.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

export type ReadAccessRead =
  | { readonly state: "unread" | "reading" | "withheld" }
  | { readonly state: "known"; readonly requests: ReadonlyArray<ReadAccessRequestRow> }
  | { readonly state: "failed"; readonly words: string };

export const orgReadAccessRequests: Projection<ReadAccessKey, ReadAccessRead> = {
  name: "orgReadAccessRequests",
  keyOf: readAccessId,
  derive: (read, key) => {
    const fact = read.fact("hqReadAccessRequests", readAccessId(key));
    const stream = read.stream(readAccessScope(key));
    const fault = read.stream(readAccessLink(key)).fault ?? stream.fault;
    if (fact.kind === "withheld" || fault?.outcome === "authoritative-denial")
      return { state: "withheld" };
    if (fact.kind === "known") return { state: "known", requests: fact.value };
    if (fault !== null) return { state: "failed", words: fault.message };
    return {
      state: stream.phase === "baselining" || stream.phase === "connecting" ? "reading" : "unread",
    };
  },
  equals: sameValue,
};
