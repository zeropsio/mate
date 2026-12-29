/** An organization's connected apps as their person may know them, and a request to connect one. */
import type { HqAssistantRequest, HqAssistants } from "@t3tools/shared/hqAssistants";
import {
  assistantRequestId,
  type AssistantRequestKey,
  assistantRequestScope,
} from "../families/hqAssistantRequest.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/**
 * Facts: `hqAssistants`. Question: which apps has the viewer connected here, and may members connect
 * any, by organization id; `null` until HQ said, and from an HQ that does not say it at all.
 * Demand: navigation.
 */
export const orgAssistants: Projection<string, HqAssistants | null> = {
  name: "orgAssistants",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const fact = read.fact("hqAssistants", orgId);
    if (fact.kind !== "known") return null;
    return fact.value;
  },
  equals: sameValue,
};

export type AssistantRequestRead =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly request: HqAssistantRequest }
  /** HQ does not take it: not its own, or older than ten minutes. */
  | { readonly state: "stale" }
  /** The organization lets no member connect an app. */
  | { readonly state: "off" }
  | { readonly state: "failed"; readonly words: string };

/**
 * Facts: `hqAssistantRequest`. Question: what does an app ask of the person, or why HQ will not say.
 * Demand: detail.
 */
export const assistantRequestRead: Projection<AssistantRequestKey, AssistantRequestRead> = {
  name: "assistantRequestRead",
  keyOf: assistantRequestId,
  derive: (read, key) => {
    const fact = read.fact("hqAssistantRequest", assistantRequestId(key));
    if (fact.kind === "known") return { state: "known", request: fact.value };
    const { fault } = read.stream(assistantRequestScope(key));
    if (fault === null) return { state: "reading" };
    if (fault.outcome !== "transient" && fault.code === "invalid") return { state: "stale" };
    if (fault.outcome !== "transient" && fault.code === "forbidden") return { state: "off" };
    return { state: "failed", words: fault.message };
  },
  equals: sameValue,
};
