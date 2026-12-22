/**
 * Voice on a Mate, over its own server: whether a key is added and whose (`subscribeVoice`), adding
 * and removing it, a dictation's transcript, and a live call. The key itself never reaches a client:
 * the server answers its last four characters and whether it is the caller's.
 *
 * - `setKey` / `removeKey` / `setLanguage` / `transcribe` — server scope `AuthOrchestrationOperateScope`.
 * - `call` — the call is the life of one `subscribeVoiceCall` stream: it answers the page's SDP
 *   offer, then says why it ended; the server hangs up when the stream ends, so leaving the page,
 *   pressing the face again or losing the connection all end the call at OpenAI too.
 */
import { WS_METHODS, type VoiceCallEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import { Atom } from "effect/reactivity";
import * as Stream from "effect/Stream";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { subscribe } from "../rpc/client.ts";
import {
  createEnvironmentCommand,
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

/** One call as the page runs it: its offer, where its events go, and its end. */
export interface VoiceCallRun {
  readonly sdp: string;
  readonly onEvent: (event: VoiceCallEvent) => void;
  /** Settles when the page hangs up. */
  readonly hungUp: Promise<void>;
}

export function createVoiceEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    state: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:voice:state",
      tag: WS_METHODS.subscribeVoice,
    }),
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
    call: createEnvironmentCommand(runtime, {
      label: "environment-data:voice:call",
      execute: (run: VoiceCallRun) =>
        subscribe(WS_METHODS.subscribeVoiceCall, { sdp: run.sdp }).pipe(
          Stream.interruptWhen(Effect.promise(() => run.hungUp)),
          Stream.runForEach((event) => Effect.sync(() => run.onEvent(event))),
        ),
    }),
  };
}
