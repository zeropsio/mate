/**
 * A month of an organization's calls as far as the viewer may know them (mate-hq `spec/voice.md`),
 * read while Usage › Voice or Organization › Voice demands it.
 */
import type { HqVoiceUsage } from "@t3tools/shared/hqVoice";
import type { LinkKey, ScopeKey } from "../model.ts";
import type { FamilySpec } from "./spec.ts";

export interface VoiceUsageKey {
  readonly orgId: string;
  /** `YYYY-MM`, UTC. */
  readonly month: string;
}
export const voiceUsageId = (key: VoiceUsageKey): string => JSON.stringify([key.orgId, key.month]);
export const voiceUsageScope = (key: VoiceUsageKey): ScopeKey =>
  `hq:${key.orgId}:voice-usage:${voiceUsageId(key)}`;
/** The link the month is read on: its fault is the read's own. */
export const voiceUsageLink = (key: VoiceUsageKey): LinkKey =>
  `hq:voice-usage-${encodeURIComponent(voiceUsageId(key))}`;

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqVoiceUsage: HqVoiceUsage;
  }
}

export const hqVoiceUsageFamily: FamilySpec<"hqVoiceUsage"> = {
  family: "hqVoiceUsage",
  authority: "hq",
  scope: {
    source: "hq",
    suffix: "voice-usage",
    leaving: "removed",
    demand: "detail",
    mode: "once",
    // Kept through a release: the page shown again draws the month while it asks again.
    released: "kept",
  },
};
