/**
 * Voice on a Mate, over its own server: the session of a call as its Mate wants it held. HQ opens
 * the call with it (`HqApi.openVoiceCall`); the Mate proves nobody and holds no key.
 *
 * - all — server scope `AuthOrchestrationOperateScope`.
 */
import { WS_METHODS } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import { createEnvironmentRpcCommand } from "./runtime.ts";

export function createVoiceEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    callSession: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:voice:callSession",
      tag: WS_METHODS.voiceCallSession,
    }),
  };
}
