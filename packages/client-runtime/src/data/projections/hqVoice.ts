/** Voice of an organization as its viewer may know it, and a month of its calls. */
import type { HqVoice, HqVoiceUsage } from "@t3tools/shared/hqVoice";
import { voiceUsageId, type VoiceUsageKey, voiceUsageScope } from "../families/hqVoiceUsage.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/**
 * Facts: `hqVoice`. Question: whose key does the viewer call on, by organization id; `null` until HQ
 * said. Demand: navigation.
 */
export const orgVoice: Projection<string, HqVoice | null> = {
  name: "orgVoice",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const fact = read.fact("hqVoice", orgId);
    if (fact.kind !== "known") return null;
    return fact.value;
  },
  equals: sameValue,
};

export type VoiceUsageRead =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly usage: HqVoiceUsage }
  | { readonly state: "failed"; readonly words: string };

/** Facts: `hqVoiceUsage`. Question: what did a month of calls come to? Demand: detail. */
export const voiceUsageRead: Projection<VoiceUsageKey, VoiceUsageRead> = {
  name: "voiceUsageRead",
  keyOf: voiceUsageId,
  derive: (read, key) => {
    const fact = read.fact("hqVoiceUsage", voiceUsageId(key));
    if (fact.kind === "known") return { state: "known", usage: fact.value };
    const { fault } = read.stream(voiceUsageScope(key));
    return fault === null ? { state: "reading" } : { state: "failed", words: fault.message };
  },
  equals: sameValue,
};
