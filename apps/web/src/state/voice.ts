import { createVoiceEnvironmentAtoms } from "@t3tools/client-runtime/state/voice";

import { connectionAtomRuntime } from "../connection/runtime";

export type { VoiceCallRun } from "@t3tools/client-runtime/state/voice";

/** Voice on a Mate over its own server (`@t3tools/client-runtime/state/voice`). */
export const voiceEnvironment = createVoiceEnvironmentAtoms(connectionAtomRuntime);
