/**
 * The browser's microphone for a dictation: records what is said, small enough to send, and says
 * how loud it is now. It keeps the microphone only from the press to Done.
 */
import { VoiceInputFailure, type VoiceRecorder } from "@t3tools/client-runtime/voice-input";
import type { VoiceTranscribeInput } from "@t3tools/contracts";

export interface VoiceRecording {
  readonly sound: Blob;
  readonly type: VoiceTranscribeInput["type"];
}

/** Speech is clear at this rate, and five minutes stay near a megabyte. */
const BITS_PER_SECOND = 32_000;
/** A microphone that is off or muted gives less than this; a quiet room gives more. */
const DEAD_PEAK = 0.002;

const FORMATS: ReadonlyArray<{
  readonly mime: string;
  readonly type: VoiceTranscribeInput["type"];
}> = [
  { mime: "audio/webm;codecs=opus", type: "audio/webm" },
  { mime: "audio/ogg;codecs=opus", type: "audio/ogg" },
  { mime: "audio/mp4", type: "audio/mp4" },
];

/** A sound's strength as an ear takes it: 0 at a quiet room, 1 at speech close to the microphone. */
export function loudnessOf(rms: number): number {
  if (rms <= 0) return 0;
  return Math.max(0, Math.min(1, (20 * Math.log10(rms) + 50) / 35));
}

const blocked = (cause: unknown): boolean =>
  cause instanceof DOMException &&
  (cause.name === "NotAllowedError" || cause.name === "SecurityError");

interface Listening {
  readonly stream: MediaStream;
  readonly recorder: MediaRecorder;
  readonly parts: Blob[];
  readonly type: VoiceTranscribeInput["type"];
  readonly context: AudioContext | null;
  readonly end: () => void;
}

export interface BrowserRecorder extends VoiceRecorder<VoiceRecording> {
  /** How loud it is now, 0 to 1; 0 while it does not listen. */
  readonly level: () => number;
}

/** `onSound` hears that there is something to draw, while it listens. */
export function createBrowserRecorder(onSound: () => void): BrowserRecorder {
  let listening: Listening | null = null;
  /** A start under way: a later one, or a discard, makes it let its microphone go. */
  let attempt = 0;
  let level = () => 0;
  let peak = 0;

  const letGo = (held: Listening) => {
    held.end();
    for (const track of held.stream.getTracks()) track.stop();
    void held.context?.close().catch(() => undefined);
    if (listening === held) listening = null;
    level = () => 0;
  };

  const hear = (context: AudioContext, stream: MediaStream) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    level = () => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        sum += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
      }
      return loudnessOf(Math.sqrt(sum / samples.length));
    };
  };

  return {
    level: () => level(),
    start: async ({ limitSeconds, onEnded }) => {
      const mine = ++attempt;
      const format = FORMATS.find(
        ({ mime }) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime),
      );
      if (format === undefined || navigator.mediaDevices === undefined) {
        throw new VoiceInputFailure("microphone-failed");
      }
      // Made in the press itself: Safari lets no later one run.
      const context = typeof AudioContext === "undefined" ? null : new AudioContext();
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (cause) {
        void context?.close().catch(() => undefined);
        throw new VoiceInputFailure(blocked(cause) ? "microphone-blocked" : "microphone-failed", {
          cause,
        });
      }
      const recorder = new MediaRecorder(stream, {
        mimeType: format.mime,
        audioBitsPerSecond: BITS_PER_SECOND,
      });
      const parts: Blob[] = [];
      recorder.addEventListener("dataavailable", ({ data }) => {
        if (data.size > 0) parts.push(data);
      });
      const limit = setTimeout(onEnded, limitSeconds * 1000);
      let frame = requestAnimationFrame(function listen() {
        if (level() > 0) onSound();
        frame = requestAnimationFrame(listen);
      });
      const held: Listening = {
        stream,
        recorder,
        parts,
        type: format.type,
        context,
        end: () => {
          clearTimeout(limit);
          cancelAnimationFrame(frame);
        },
      };
      // Cancelled while the browser asked: nothing is kept open.
      if (mine !== attempt) {
        letGo(held);
        return;
      }
      // Another program took the microphone, or it was unplugged.
      for (const track of stream.getTracks()) track.addEventListener("ended", onEnded);
      peak = 0;
      if (context !== null) hear(context, stream);
      listening = held;
      recorder.start(1000);
    },
    stop: async () => {
      const held = listening;
      if (held === null) return null;
      const measured = held.context?.state === "running";
      if (held.recorder.state !== "inactive") {
        await new Promise<void>((resolve) => {
          held.recorder.addEventListener("stop", () => resolve(), { once: true });
          held.recorder.stop();
        });
      }
      letGo(held);
      if (measured && peak < DEAD_PEAK) return null;
      const sound = new Blob(held.parts, { type: held.type });
      return sound.size === 0 ? null : { sound, type: held.type };
    },
    discard: () => {
      attempt += 1;
      if (listening !== null) letGo(listening);
    },
  };
}
