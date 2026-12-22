/**
 * A Mate's voice as its surfaces read it: whether a key is added and whose, and what its person may
 * do with it. Every failure comes back as the words to say.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { mateVoiceRead } from "@t3tools/client-runtime/state/voice";
import type {
  EnvironmentId,
  VoiceLanguage,
  VoiceRefusal,
  VoiceSetSpeechInput,
  VoiceState,
} from "@t3tools/contracts";
import { failureWords } from "@t3tools/shared/failureWords";

import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";
import { zeropsFeeds } from "~/zerops/feeds";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";

import { keyRefusedWords, type VoiceWords } from "./voice.logic";

/** A Mate's voice key as this person may know it. */
export type MateVoiceState = VoiceState;

/** Whether a key is added on this Mate and whose; `null` while its server has not answered. */
export function useVoiceState(environmentId: EnvironmentId): VoiceState | null {
  return mateVoiceRead(useAtomValue(zeropsFeeds.voice(environmentId)));
}

/** Its server could not say: one from before voice, or a read that failed. */
export function useVoiceUnread(environmentId: EnvironmentId): boolean {
  return useAtomValue(zeropsFeeds.voice(environmentId)).state === "failed";
}

/** The refusal the Mate's server answered with; undefined when it did not answer. */
export const voiceRefusalOf = (cause: unknown): VoiceRefusal | undefined =>
  typeof cause === "object" && cause !== null && "refusal" in cause
    ? (cause as { readonly refusal: VoiceRefusal }).refusal
    : undefined;

const QUIET = { reportFailure: false, reportDefect: false } as const;

/** The key's writes; each resolves with the failure's words, or null once it is done. */
export function useVoiceKey(environmentId: EnvironmentId, mateName: string, orgId: string | null) {
  const state = useVoiceState(environmentId);
  const nameOf = usePersonNames(orgId ?? undefined);
  const addedBy = state?.key?.addedBy;
  const setKey = useAtomCommand(voiceEnvironment.setKey, QUIET);
  const setSpeech = useAtomCommand(voiceEnvironment.setSpeech, QUIET);
  const removeKey = useAtomCommand(voiceEnvironment.removeKey, QUIET);
  const failure = (
    result: Awaited<ReturnType<typeof setKey>>,
    fallback: string,
  ): VoiceWords | null => {
    if (result._tag !== "Failure" || isAtomCommandInterrupted(result)) return null;
    const cause = squashAtomCommandFailure(result);
    const refusal = voiceRefusalOf(cause);
    return refusal === undefined
      ? { text: failureWords(cause, fallback) }
      : keyRefusedWords(refusal, mateName);
  };
  return {
    state,
    /** Who added the key, where this person may know it. */
    keyOwner: addedBy === undefined ? undefined : nameOf(addedBy),
    save: async (key: string, language: VoiceLanguage) =>
      failure(
        await setKey({ environmentId, input: { key, language } }),
        "The key could not be saved.",
      ),
    remove: async () =>
      failure(await removeKey({ environmentId, input: {} }), "The key could not be removed."),
    /** Keeps what the person speaks and the Mate's voice, whichever is given. */
    speak: async (speech: VoiceSetSpeechInput) =>
      failure(
        await setSpeech({ environmentId, input: speech }),
        speech.sound === undefined
          ? "The language could not be saved."
          : "The voice could not be saved.",
      ),
  };
}
