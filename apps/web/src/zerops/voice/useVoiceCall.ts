/**
 * A live voice call with the Mate, from the page: the browser's microphone and speaker meet OpenAI's
 * live model over WebRTC, whose session the Mate's own server opens with the person's key (the page
 * sends only its SDP offer, `voiceEnvironment.call`). The live model is ears and mouth only: it never
 * answers by itself (the server opens it with no automatic response). What the person says is
 * transcribed and sent as their message through the composer's own send, and the first paragraph
 * of the Mate's answer is handed to the voice to read exactly.
 *
 * Speaking over the voice hushes the voice, never the run. The call ends on the same press, on
 * leaving the conversation, or when the server ends it (`VoiceCallEndReason`); the server hangs up
 * at OpenAI whenever the call's stream ends.
 */
import type { EnvironmentId, VoiceCallEvent } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { VoiceError } from "@t3tools/contracts";

const isVoiceError = Schema.is(VoiceError);
import { failureWords } from "@t3tools/shared/failureWords";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { useCallback, useEffect, useRef, useState } from "react";

import { useAtomCommand } from "~/state/use-atom-command";
import { voiceEnvironment, type VoiceCallRun } from "~/state/voice";

import { answerToSay, type SpokenMessage } from "./voiceAnswer.logic";
import { callEndedWords, MIC_BLOCKED, voiceRefusalWords } from "./voice.logic";

export type VoiceCallPhase =
  | { readonly kind: "off"; readonly words?: string | undefined }
  | { readonly kind: "connecting" }
  | { readonly kind: "listening"; readonly hearing: boolean }
  | { readonly kind: "thinking" }
  | { readonly kind: "speaking" };

export interface VoiceCall {
  readonly phase: VoiceCallPhase;
  /** When the call ends by itself (its longest length), for its clock. */
  readonly endsAt: number | undefined;
  /** What the person said last, kept until they speak again. */
  readonly heard: string | undefined;
  /** What the voice reads aloud of the answer, kept until the person speaks again. */
  readonly saying: string | undefined;
  readonly toggle: () => void;
  /** The element whose `--mate-face-level` follows the voice's loudness while it speaks. */
  readonly levelHost: React.RefObject<HTMLElement | null>;
}

const LEVEL_FRAME_MS = 33;

/** Opens the call: the page's offer in, the call's events out; settles when the call ends. */
export type VoiceCallConnect = (value: {
  readonly environmentId: EnvironmentId;
  readonly input: VoiceCallRun;
}) => Promise<AsyncResult.AsyncResult<unknown, unknown>>;

export function useVoiceCall(options: {
  readonly environmentId: EnvironmentId;
  readonly mateName: string;
  /** The conversation the call talks in: another one ends it, so no words reach the wrong place. */
  readonly conversationKey: string | null;
  readonly messages: ReadonlyArray<SpokenMessage>;
  /** Sends what the person said as their message; true once it went. */
  readonly send: (text: string) => Promise<boolean>;
  /** Another way to the live model than the Mate's server: a scripted peer, for the harness. */
  readonly connect?: VoiceCallConnect | undefined;
}): VoiceCall {
  const { environmentId, mateName, conversationKey, messages, send } = options;
  const viaServer = useAtomCommand(voiceEnvironment.call, {
    label: "voice call",
    reportFailure: false,
  });
  const runCall: VoiceCallConnect = options.connect ?? viaServer;
  const [phase, setPhase] = useState<VoiceCallPhase>({ kind: "off" });
  const [endsAt, setEndsAt] = useState<number>();
  const [heard, setHeard] = useState<string>();
  const [saying, setSaying] = useState<string>();
  const levelHost = useRef<HTMLElement | null>(null);
  const call = useRef<{
    readonly hangUp: () => void;
    readonly say: (text: string) => void;
    /** Assistant messages standing when the person last spoke: the answer is the next one. */
    known: ReadonlySet<string> | undefined;
    readonly said: Set<string>;
  } | null>(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const end = useCallback((words?: string) => {
    const current = call.current;
    call.current = null;
    current?.hangUp();
    setEndsAt(undefined);
    setHeard(undefined);
    setSaying(undefined);
    setPhase({ kind: "off", words });
  }, []);

  const start = useCallback(() => {
    setPhase({ kind: "connecting" });
    // Prepared inside the press: a phone plays sound only from audio started by a tap.
    const audio = new Audio();
    audio.autoplay = true;
    const context = new AudioContext();
    void context.resume();
    let resolveHungUp: () => void = () => undefined;
    const hungUp = new Promise<void>((resolve) => {
      resolveHungUp = resolve;
    });
    const peer = new RTCPeerConnection();
    const channel = peer.createDataChannel("oai-events");
    let microphone: MediaStream | undefined;
    let frame = 0;
    let speaking = false;
    let lastSaid = "";
    const hangUp = () => {
      resolveHungUp();
      cancelAnimationFrame(frame);
      microphone?.getTracks().forEach((track) => track.stop());
      channel.close();
      peer.close();
      audio.srcObject = null;
      void context.close();
      levelHost.current?.style.removeProperty("--mate-face-level");
    };
    const sendEvent = (event: object) => {
      if (channel.readyState === "open") channel.send(JSON.stringify(event));
    };
    const say = (text: string) => {
      lastSaid = text;
      setSaying(text);
      sendEvent({
        type: "response.create",
        response: {
          conversation: "none",
          output_modalities: ["audio"],
          instructions: `Read this aloud exactly as written, in its own language, adding nothing: ${text}`,
        },
      });
    };
    call.current = { hangUp, say, known: undefined, said: new Set() };
    const mine = call.current;

    // The mouth follows the voice: its loudness, at most thirty times a second, on one variable.
    peer.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream === undefined) return;
      audio.srcObject = stream;
      void audio.play().catch(() => undefined);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (now: number) => {
        frame = requestAnimationFrame(tick);
        if (now - last < LEVEL_FRAME_MS) return;
        last = now;
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        const level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
        levelHost.current?.style.setProperty(
          "--mate-face-level",
          speaking ? level.toFixed(2) : "0",
        );
      };
      frame = requestAnimationFrame(tick);
    };

    channel.onmessage = (message) => {
      if (call.current !== mine) return;
      let event: { readonly type?: string; readonly transcript?: string };
      try {
        event = JSON.parse(String(message.data));
      } catch {
        return;
      }
      switch (event.type) {
        case "input_audio_buffer.speech_started":
          // Talking over the voice hushes it; the Mate's run goes on.
          if (speaking) {
            sendEvent({ type: "output_audio_buffer.clear" });
            sendEvent({ type: "response.cancel" });
          }
          setPhase({ kind: "listening", hearing: true });
          break;
        case "input_audio_buffer.speech_stopped":
          setPhase({ kind: "listening", hearing: false });
          break;
        case "conversation.item.input_audio_transcription.completed": {
          const text = (event.transcript ?? "").trim();
          // Its own voice heard back through the speaker is no message from the person.
          if (text.length === 0 || (lastSaid !== "" && lastSaid.includes(text))) break;
          mine.known = new Set(
            messagesRef.current.filter((m) => m.role === "assistant").map((m) => m.id),
          );
          setHeard(text);
          setSaying(undefined);
          setPhase({ kind: "thinking" });
          void send(text).then((sent) => {
            if (call.current !== mine) return;
            if (!sent) {
              mine.known = undefined;
              setPhase({ kind: "listening", hearing: false });
            }
          });
          break;
        }
        case "output_audio_buffer.started":
          speaking = true;
          setPhase({ kind: "speaking" });
          break;
        case "output_audio_buffer.stopped":
        case "output_audio_buffer.cleared":
          speaking = false;
          setPhase({ kind: "listening", hearing: false });
          break;
      }
    };

    const onEvent = (event: VoiceCallEvent) => {
      if (call.current !== mine) return;
      if (event.type === "answer") {
        setEndsAt(Date.parse(event.endsAt));
        void peer
          .setRemoteDescription({ type: "answer", sdp: event.sdp })
          .then(() => setPhase({ kind: "listening", hearing: false }))
          .catch((cause: unknown) => end(failureWords(cause, "The call could not connect.")));
      } else {
        end(callEndedWords(event.reason, mateName));
      }
    };

    void (async () => {
      try {
        microphone = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch {
        if (call.current === mine) end(MIC_BLOCKED);
        return;
      }
      if (call.current !== mine) return hangUp();
      for (const track of microphone.getTracks()) peer.addTrack(track, microphone);
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      const result = await runCall({
        environmentId,
        input: { sdp: offer.sdp ?? "", onEvent, hungUp },
      });
      if (call.current !== mine) return;
      if (AsyncResult.isFailure(result)) {
        const error = Option.getOrUndefined(Cause.findErrorOption(result.cause));
        end(
          isVoiceError(error)
            ? voiceRefusalWords(error.refusal, mateName)
            : failureWords(Cause.squash(result.cause), "The call ended unexpectedly."),
        );
      } else end();
    })();
  }, [end, environmentId, mateName, runCall, send]);

  const toggle = useCallback(() => {
    if (call.current === null) start();
    else end();
  }, [end, start]);

  // The answer to what the person said: its first paragraph, read once it is whole.
  useEffect(() => {
    const current = call.current;
    if (current?.known === undefined) return;
    const answer = answerToSay(messages, current.known, current.said);
    if (answer === undefined) return;
    current.said.add(answer.id);
    current.known = undefined;
    current.say(answer.text);
  }, [messages]);

  // Another conversation, or the page gone: the call ends, so no words land where they were not said.
  useEffect(() => () => end(), [conversationKey, end]);

  return { phase, endsAt, heard, saying, toggle, levelHost };
}
