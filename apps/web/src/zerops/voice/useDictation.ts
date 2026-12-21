/**
 * Dictation in the composer: the page records the person, the Mate's own server has OpenAI
 * transcribe it with the person's key and stores nothing, and the words land at the end of the draft.
 * Nothing is sent: Send stays the person's press.
 */
import {
  type EnvironmentId,
  VOICE_TRANSCRIBE_MAX_BASE64,
  type VoiceAudioType,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { VoiceError } from "@t3tools/contracts";

const isVoiceError = Schema.is(VoiceError);
import { VOICE_RECORDING_LIMIT_SECONDS } from "@t3tools/client-runtime/voice-input";
import { failureWords } from "@t3tools/shared/failureWords";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment } from "~/state/voice";

import { MIC_BLOCKED, voiceRefusalWords } from "./voice.logic";

export type DictationPhase =
  | { readonly kind: "idle"; readonly words?: string | undefined }
  | { readonly kind: "recording"; readonly since: number }
  | { readonly kind: "transcribing" };

const AUDIO_TYPES: ReadonlyArray<VoiceAudioType> = [
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/wav",
];

function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function useDictation(options: {
  readonly environmentId: EnvironmentId;
  readonly mateName: string;
  /** Puts the words into the draft; false when the draft takes no words now. */
  readonly onText: (text: string) => boolean;
}) {
  const { environmentId, mateName, onText } = options;
  const transcribe = useAtomCommand(voiceEnvironment.transcribe, {
    label: "voice dictation",
    reportFailure: false,
  });
  const [phase, setPhase] = useState<DictationPhase>({ kind: "idle" });
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const start = useCallback(async () => {
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setPhase({ kind: "idle", words: MIC_BLOCKED });
      return;
    }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    recorder.current = media;
    const limit = setTimeout(stop, VOICE_RECORDING_LIMIT_SECONDS * 1000);
    media.ondataavailable = (event) => chunks.push(event.data);
    media.onstop = async () => {
      clearTimeout(limit);
      stream.getTracks().forEach((track) => track.stop());
      recorder.current = null;
      if (!alive.current) return;
      const type =
        AUDIO_TYPES.find((candidate) => media.mimeType.startsWith(candidate)) ?? "audio/webm";
      const audio = await readBase64(new Blob(chunks, { type }));
      if (audio.length > VOICE_TRANSCRIBE_MAX_BASE64) {
        setPhase({
          kind: "idle",
          words: "That recording is too long to write down. Keep it to a few minutes.",
        });
        return;
      }
      setPhase({ kind: "transcribing" });
      const result = await transcribe({ environmentId, input: { audio, type } });
      if (!alive.current) return;
      if (AsyncResult.isSuccess(result)) {
        const text = result.value.text.trim();
        if (text.length > 0 && !onText(text)) {
          setPhase({ kind: "idle", words: "The draft takes no words now; they were not added." });
          return;
        }
        setPhase({ kind: "idle" });
        return;
      }
      const error = AsyncResult.isFailure(result)
        ? Option.getOrUndefined(Cause.findErrorOption(result.cause))
        : undefined;
      setPhase({
        kind: "idle",
        words: isVoiceError(error)
          ? voiceRefusalWords(error.refusal, mateName)
          : failureWords(
              AsyncResult.isFailure(result) ? Cause.squash(result.cause) : undefined,
              "The words could not be written down. Try again.",
            ),
      });
    };
    media.start();
    setPhase({ kind: "recording", since: Date.now() });
  }, [environmentId, mateName, onText, stop, transcribe]);

  const toggle = useCallback(() => {
    if (phase.kind === "recording") stop();
    else if (phase.kind === "idle") void start();
  }, [phase.kind, start, stop]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (recorder.current?.state === "recording") recorder.current.stop();
    };
  }, []);

  return { phase, toggle };
}
