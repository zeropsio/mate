/**
 * A month of calls as the account holds it: read while a screen demands it, supervised by the common
 * retry and refusal policy.
 */
import type { HqApi } from "../../zerops/hq/client.ts";
import {
  voiceUsageId,
  type VoiceUsageKey,
  voiceUsageLink,
  voiceUsageScope,
} from "../families/hqVoiceUsage.ts";
import type { AccountStore } from "../store.ts";
import { makeSettingsReads, type SettingRead } from "./hqSettingsReads.ts";

export function makeVoiceUsage(options: {
  readonly store: AccountStore;
  readonly api: Pick<HqApi, "voiceUsage">;
}) {
  const { store, api } = options;
  let closed = false;
  const reads = makeSettingsReads(store);
  const spec = (key: VoiceUsageKey): SettingRead<"hqVoiceUsage"> => ({
    family: "hqVoiceUsage",
    id: voiceUsageId(key),
    scope: voiceUsageScope(key),
    link: voiceUsageLink(key),
    read: () => api.voiceUsage(key.month),
  });
  return {
    accessChanged: () => reads.againEvery("hqVoiceUsage", () => true),
    demand: (key: VoiceUsageKey): (() => void) => (closed ? () => {} : reads.demand(spec(key))),
    again: (key: VoiceUsageKey) => {
      if (!closed) reads.again(spec(key));
    },
    close: () => {
      closed = true;
      reads.close();
    },
  };
}
