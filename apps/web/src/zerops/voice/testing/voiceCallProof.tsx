/**
 * A live voice call against a scripted peer standing in for OpenAI's live model, in the page
 * itself: the product's own call (`useVoiceCall`) and presses (`ComposerVoiceView`) meet a second
 * WebRTC peer that hears the call, says a Czech sentence was spoken, reads back what it is asked to
 * read as a tone, and answers a talk-over as OpenAI does. The microphone is a tone too. The log under
 * the composer lists every event the call sent and got, with its time, for a look to read.
 */
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { StrictMode, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";

import { ComposerVoiceView } from "~/components/chat/ComposerVoice";
import { TooltipProvider } from "~/components/ui/tooltip";
import { useVoiceCall, type VoiceCallConnect } from "~/zerops/voice/useVoiceCall";
import type { SpokenMessage } from "~/zerops/voice/voiceAnswer.logic";
import "~/index.css";

const params = new URLSearchParams(location.search);
/** `talkover=1`: the person speaks again while the voice reads. */
const TALK_OVER = params.get("talkover") === "1";
const SAID = "Jaké služby teď v projektu běží?";
const ANSWER =
  "Běží tři služby: web, api a databáze.\n\n| služba | stav |\n|---|---|\n| web | běží |";
const started = performance.now();
const log: string[] = [];
const note = (line: string) => {
  log.push(`${((performance.now() - started) / 1000).toFixed(2)}s ${line}`);
  const host = document.getElementById("voice-log");
  if (host) host.textContent = log.join("\n");
};

function tone(context: AudioContext, frequency: number) {
  const oscillator = context.createOscillator();
  oscillator.frequency.value = frequency;
  const gain = context.createGain();
  gain.gain.value = 0;
  const out = context.createMediaStreamDestination();
  oscillator.connect(gain).connect(out);
  oscillator.start();
  return { stream: out.stream, gain };
}

// The microphone is a tone: the look's browser has none.
navigator.mediaDevices.getUserMedia = async () => {
  const context = new AudioContext();
  return tone(context, 220).stream;
};

/** The scripted live model: answers the offer, then plays its part on the data channel. */
const scriptedPeer: VoiceCallConnect = async ({ input }) => {
  const peer = new RTCPeerConnection();
  const context = new AudioContext();
  const voice = tone(context, 440);
  for (const track of voice.stream.getTracks()) peer.addTrack(track, voice.stream);
  peer.ondatachannel = ({ channel }) => {
    const emit = (event: object) => {
      note(`peer → ${JSON.stringify(event).slice(0, 90)}`);
      channel.send(JSON.stringify(event));
    };
    channel.onopen = () => {
      setTimeout(() => emit({ type: "input_audio_buffer.speech_started" }), 600);
      setTimeout(() => emit({ type: "input_audio_buffer.speech_stopped" }), 1600);
      setTimeout(
        () =>
          emit({ type: "conversation.item.input_audio_transcription.completed", transcript: SAID }),
        1900,
      );
    };
    let reading: ReturnType<typeof setTimeout> | undefined;
    channel.onmessage = ({ data }) => {
      const event = JSON.parse(String(data)) as {
        type: string;
        response?: { instructions?: string };
      };
      note(
        `call → ${event.type}${event.response?.instructions ? ` · reads: ${event.response.instructions.slice(-160)}` : ""}`,
      );
      if (event.type === "response.create") {
        emit({ type: "output_audio_buffer.started" });
        voice.gain.gain.value = 0.6;
        if (TALK_OVER) setTimeout(() => emit({ type: "input_audio_buffer.speech_started" }), 900);
        reading = setTimeout(() => {
          voice.gain.gain.value = 0;
          emit({ type: "output_audio_buffer.stopped" });
        }, 2500);
      }
      if (event.type === "output_audio_buffer.clear") {
        clearTimeout(reading);
        voice.gain.gain.value = 0;
        emit({ type: "output_audio_buffer.cleared" });
      }
    };
  };
  await peer.setRemoteDescription({ type: "offer", sdp: input.sdp });
  const answer = await peer.createAnswer();
  await peer.setLocalDescription(answer);
  // OpenAI's answer carries its addresses; the scripted peer's carries its own the same way.
  await new Promise<void>((done) => {
    if (peer.iceGatheringState === "complete") return done();
    peer.onicegatheringstatechange = () => peer.iceGatheringState === "complete" && done();
  });
  input.onEvent({
    type: "answer",
    sdp: peer.localDescription?.sdp ?? "",
    endsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  });
  note("peer answered the offer");
  await input.hungUp;
  note("call hung up");
  peer.close();
  void context.close();
  return AsyncResult.success(undefined);
};

function Harness() {
  const [messages, setMessages] = useState<ReadonlyArray<SpokenMessage>>([]);
  // The conversation's send: the person's message, and the Mate's answer streaming in after it.
  const send = useCallback(async (text: string) => {
    note(`sent as the person's message: ${text}`);
    const id = `m${Date.now()}`;
    setMessages((all) => [...all, { id: `${id}-you`, role: "user", text, streaming: false }]);
    setTimeout(() => {
      setMessages((all) => [
        ...all,
        { id: `${id}-mate`, role: "assistant", text: "Běží tři", streaming: true },
      ]);
    }, 700);
    setTimeout(() => {
      setMessages((all) =>
        all.map((m) => (m.id === `${id}-mate` ? { ...m, text: ANSWER, streaming: false } : m)),
      );
    }, 1400);
    return true;
  }, []);
  const call = useVoiceCall({
    environmentId: "harness" as EnvironmentId,
    mateName: "Nova",
    conversationKey: "harness",
    messages,
    send,
    connect: scriptedPeer,
  });
  return (
    <TooltipProvider>
      <div className="mx-auto grid max-w-3xl gap-4 p-4">
        <div className="grid gap-3 text-prose" data-voice-messages="">
          {messages.map((m) =>
            m.role === "user" ? (
              <p className="ms-auto max-w-[80%] rounded-card bg-muted px-3 py-2" key={m.id}>
                {m.text}
              </p>
            ) : (
              <p className="whitespace-pre-wrap" key={m.id}>
                {m.text}
              </p>
            ),
          )}
        </div>
        <div className="flex justify-end rounded-card border border-border bg-card p-3">
          <ComposerVoiceView
            call={call.phase}
            dictation={{ kind: "idle" }}
            disabled={false}
            heard={call.heard}
            levelHost={call.levelHost}
            mate={{ name: "Nova", shape: undefined, tint: "sky" } as never}
            onTalk={call.toggle}
            talk
            words={call.phase.kind === "off" ? call.phase.words : undefined}
          />
        </div>
        <pre
          className="whitespace-pre-wrap break-all text-caption text-muted-foreground"
          data-voice-phase={call.phase.kind}
          id="voice-log"
        />
      </div>
    </TooltipProvider>
  );
}

const host = document.getElementById("design");
if (host) {
  createRoot(host).render(
    <StrictMode>
      <Harness />
    </StrictMode>,
  );
}
