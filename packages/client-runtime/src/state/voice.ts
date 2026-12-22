/**
 * Voice's writes on a Mate, over its own server: adding and removing the key, the language spoken,
 * and a dictation's transcript. Whether a key is added and whose is a feed (`mateVoice`). The key
 * itself never reaches a client.
 *
 * - all — server scope `AuthOrchestrationOperateScope`.
 */
import { type VoiceState, WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import type { MateFeedReading } from "../data/projections/mateFeeds.ts";
import { createEnvironmentRpcCommand } from "./runtime.ts";

/**
 * Whether a key is added and whose, or null while the Mate has not said: a server from before
 * voice never does, and shows no voice.
 */
export const mateVoiceRead = (reading: MateFeedReading<VoiceState>): VoiceState | null =>
  reading.state === "known" ? reading.value : null;

export function createVoiceEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    setKey: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:setKey",
      tag: WS_METHODS.voiceSetKey,
    }),
    removeKey: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:removeKey",
      tag: WS_METHODS.voiceRemoveKey,
    }),
    setLanguage: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:setLanguage",
      tag: WS_METHODS.voiceSetLanguage,
    }),
    transcribe: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:transcribe",
      tag: WS_METHODS.voiceTranscribe,
    }),
  };
}
