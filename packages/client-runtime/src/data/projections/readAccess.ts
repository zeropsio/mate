/**
 * The organization's read access requests as a screen reads them. An older HQ names no answers:
 * none are said then.
 */
import type { ReadAccessRequests } from "@t3tools/contracts";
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
  | ({ readonly state: "known" } & Required<ReadAccessRequests>)
  | { readonly state: "failed"; readonly words: string };

export const orgReadAccessRequests: Projection<ReadAccessKey, ReadAccessRead> = {
  name: "orgReadAccessRequests",
  keyOf: readAccessId,
  derive: (read, key) => {
    const fact = read.fact("hqReadAccessRequests", readAccessId(key));
    const stream = read.stream(readAccessScope(key));
    const fault = read.fault(readAccessLink(key)) ?? stream.fault;
    if (fact.kind === "withheld" || fault?.outcome === "authoritative-denial")
      return { state: "withheld" };
    if (fact.kind === "known")
      return { state: "known", requests: fact.value.requests, answered: fact.value.answered ?? [] };
    if (fault !== null) return { state: "failed", words: fault.message };
    return {
      state: stream.phase === "baselining" || stream.phase === "connecting" ? "reading" : "unread",
    };
  },
  equals: sameValue,
};
