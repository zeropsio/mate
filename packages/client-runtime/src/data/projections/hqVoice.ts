/** Voice of an organization as its viewer may know it, its media keys, and a month of its calls. */
import { type HqMediaKey, type HqMediaKeys, keyPaying } from "@t3tools/shared/hqMediaKeys";
import type { HqMadeUsage } from "@t3tools/shared/hqMade";
import type { HqVoice, HqVoiceUsage } from "@t3tools/shared/hqVoice";
import { madeUsageId, type MadeUsageKey, madeUsageScope } from "../families/hqMadeUsage.ts";
import { voiceUsageId, type VoiceUsageKey, voiceUsageScope } from "../families/hqVoiceUsage.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";

/** Voice as its pages read it: the person's language and calls, and the keys that pay for calls. */
export interface OrgVoice extends HqVoice {
  /** The person's own key that pays for calls. */
  readonly own: HqMediaKey | null;
  /** The organization's key that pays for calls. */
  readonly shared: HqMediaKey | null;
  /** Their ask for the organization's key for calls; beside a `shared` key, the news it is on. */
  readonly ask: HqMediaKeys["asks"][number] | null;
}

/**
 * Facts: `hqVoice`, `hqMediaKeys`. Question: whose key does the viewer call on, by organization id;
 * `null` until HQ said both. Demand: navigation.
 */
export const orgVoice: Projection<string, OrgVoice | null> = {
  name: "orgVoice",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const voice = read.fact("hqVoice", orgId);
    const keys = read.fact("hqMediaKeys", orgId);
    if (voice.kind !== "known" || keys.kind !== "known") return null;
    return {
      ...voice.value,
      own: keyPaying(keys.value.own, "calls"),
      shared: keyPaying(keys.value.shared, "calls"),
      ask: keys.value.asks.find(({ use }) => use === "calls") ?? null,
    };
  },
  equals: sameValue,
};

/** Facts: `hqMediaKeys`. Question: which keys may the viewer use or set, and what they ask for. */
export const orgMediaKeys: Projection<string, HqMediaKeys | null> = {
  name: "orgMediaKeys",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const fact = read.fact("hqMediaKeys", orgId);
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

export type MadeUsageRead =
  | { readonly state: "reading" }
  | { readonly state: "known"; readonly usage: HqMadeUsage }
  | { readonly state: "failed"; readonly words: string };

/** Facts: `hqMadeUsage`. Question: what did a month of pictures and videos come to? Demand: detail. */
export const madeUsageRead: Projection<MadeUsageKey, MadeUsageRead> = {
  name: "madeUsageRead",
  keyOf: madeUsageId,
  derive: (read, key) => {
    const fact = read.fact("hqMadeUsage", madeUsageId(key));
    if (fact.kind === "known") return { state: "known", usage: fact.value };
    const { fault } = read.stream(madeUsageScope(key));
    return fault === null ? { state: "reading" } : { state: "failed", words: fault.message };
  },
  equals: sameValue,
};
