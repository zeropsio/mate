/**
 * Voice on a Mate, over its own server: adding and removing the key, the language and the voice, and
 * a call's session. Whether a key is added and whose is a feed (`mateVoice`). The key
 * itself never reaches a client.
 *
 * - all — server scope `AuthOrchestrationOperateScope`.
 */
import { type EnvironmentId, type VoiceState, WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import type { MateFeedReading } from "../data/projections/mateFeeds.ts";
import { subscribe } from "../rpc/client.ts";
import { createEnvironmentRpcCommand, followStreamInEnvironment, mateCommand } from "./runtime.ts";

/**
 * Whether a key is added and whose, or null while the Mate has not said: a server from before
 * voice never does, and shows no voice.
 */
export const mateVoiceRead = (reading: MateFeedReading<VoiceState>): VoiceState | null =>
  reading.state === "known" ? reading.value : null;

/**
 * What the Mate says of a call, held for as long as it is on. A Mate that stops under a call (an
 * update, a restart) ends the listening, not the call: it is listened to again on the next session,
 * and the new server holds it from there.
 */
export const voiceCallStates = (callId: string) =>
  subscribe(WS_METHODS.subscribeVoiceCall, { callId }, { onInterrupted: Effect.void });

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
    /**
     * Hangs it up at the server too, with the call in numbers for the Mate's log. It tells of a lost
     * link too, so it waits for the link to be back.
     */
    callEnded: mateCommand(
      createEnvironmentRpcCommand(runtime, {
        label: "environment-data:voice:callEnded",
        tag: WS_METHODS.voiceCallEnded,
      }),
    ),
    watchCall: Atom.family((key: string) => {
      const [environmentId, callId] = JSON.parse(key) as [EnvironmentId, string];
      return runtime.atom(followStreamInEnvironment(environmentId, voiceCallStates(callId)));
    }),
  };
}
