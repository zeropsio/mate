/**
 * Voice on a Mate, over its own server: adding and removing the key, the language and the voice, and
 * a call's session. Whether a key is added and whose is a feed (`mateVoice`). The key
 * itself never reaches a client.
 *
 * - all — server scope `AuthOrchestrationOperateScope`.
 */
import { type EnvironmentId, type VoiceState, WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import type { MateFeedReading } from "../data/projections/mateFeeds.ts";
import { subscribe } from "../rpc/client.ts";
import { createEnvironmentRpcCommand, followStreamInEnvironment } from "./runtime.ts";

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
    setSpeech: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:setSpeech",
      tag: WS_METHODS.voiceSetSpeech,
    }),
    /** Asked once: a second session would speak and cost beside the first. */
    openCall: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:openCall",
      tag: WS_METHODS.voiceCallOpen,
    }),
    /** Hangs it up at the server too, with the call in numbers for the Mate's log. */
    callEnded: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:callEnded",
      tag: WS_METHODS.voiceCallEnded,
    }),
    /** Held for as long as the call is on: the server hangs up a call nobody listens to. */
    watchCall: Atom.family((key: string) => {
      const [environmentId, callId] = JSON.parse(key) as [EnvironmentId, string];
      return runtime.atom(
        followStreamInEnvironment(
          environmentId,
          subscribe(WS_METHODS.subscribeVoiceCall, { callId }),
        ),
      );
    }),
  };
}
