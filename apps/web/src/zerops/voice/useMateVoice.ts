/**
 * A Mate's voice as its surfaces read it: whether a key is added and whose, and what its person may
 * do with it. Every failure comes back as the words to say.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, VoiceRefusal, VoiceState } from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";

import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";

import { spokenLanguageGuess, spokenLanguageOf, voiceRefusalWords } from "./voice.logic";

/** `null` while the Mate's server has not answered. */
export type MateVoice = VoiceState | null;

/** Whether a key is added on this Mate and whose. */
export function useVoiceState(environmentId: EnvironmentId): MateVoice {
  const result = useAtomValue(voiceEnvironment.state({ environmentId, input: {} }));
  return Option.getOrNull(AsyncResult.value(result));
}

const QUIET = { reportFailure: false, reportDefect: false } as const;

/** The key's writes; each resolves with the failure's words, or null once it is done. */
export function useVoiceKey(environmentId: EnvironmentId, mateName: string) {
  const state = useVoiceState(environmentId);
  const setKey = useAtomCommand(voiceEnvironment.setKey, QUIET);
  const setLanguage = useAtomCommand(voiceEnvironment.setLanguage, QUIET);
  const removeKey = useAtomCommand(voiceEnvironment.removeKey, QUIET);
  const failure = (result: Awaited<ReturnType<typeof setKey>>, fallback: string) => {
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return null;
    const cause = squashAtomCommandFailure(result);
    const refusal =
      typeof cause === "object" && cause !== null && "refusal" in cause
        ? (cause as { readonly refusal: VoiceRefusal }).refusal
        : undefined;
    if (refusal === undefined) return failureWords(cause, fallback);
    // Said while adding it: the key was never in use here, so "no longer" would be untrue.
    if (refusal === "key-refused")
      return "OpenAI did not accept this key. Check it was copied whole.";
    return voiceRefusalWords(refusal, mateName);
  };
  return {
    state,
    save: async (key: string) =>
      failure(
        await setKey({
          environmentId,
          input: {
            key,
            language: state?.key?.mine
              ? (state.key.language ?? null)
              : spokenLanguageGuess(navigator.languages),
          },
        }),
        "The key could not be saved.",
      ),
    remove: async () =>
      failure(await removeKey({ environmentId, input: {} }), "The key could not be removed."),
    /** Keeps what the person speaks, one of `SPOKEN_LANGUAGES`. */
    speak: async (language: string) =>
      failure(
        await setLanguage({ environmentId, input: { language: spokenLanguageOf(language) } }),
        "The language could not be saved.",
      ),
  };
}
