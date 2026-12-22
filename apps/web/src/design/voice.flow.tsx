import { ComposerAttachFilesButton } from "~/components/chat/ComposerAttachFilesButton";
import {
  ComposerVoiceView,
  type ComposerVoiceViewProps,
  VoiceStageSlot,
} from "~/components/chat/ComposerVoice";
import { Button } from "~/components/ui/button";
import { ComposerFrame } from "~/components/ui/composer-frame";
import { Textarea } from "~/components/ui/textarea";
import { TooltipProvider } from "~/components/ui/tooltip";

import states from "./voice.states";
import { defineFlow } from "./mount";

interface VoiceComposerProps {
  readonly voice: ComposerVoiceViewProps;
  readonly draft?: string;
  /** The person's last message and the Mate's answer above the composer, on a call. */
  readonly said?: { readonly you: string; readonly mate?: string };
}

const nothing = () => undefined;
const picker = { current: null };

/**
 * The composer as a Mate's conversation draws it, its footer's presses in their order: attach, the
 * voice presses, Send. The voice presses are the product's own (`ComposerVoiceView`).
 */
function VoiceComposer({ voice, draft, said }: VoiceComposerProps) {
  return (
    <TooltipProvider>
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col justify-end gap-4 pb-4">
        {said === undefined ? null : (
          <div className="grid gap-3">
            <p className="ms-auto max-w-[80%] rounded-card bg-muted px-3 py-2 text-prose">
              {said.you}
            </p>
            {said.mate === undefined ? null : <p className="max-w-[90%] text-prose">{said.mate}</p>}
          </div>
        )}
        {/* As the conversation's composer stands: a call's stage over it as its drawer, the words on
            top, the presses in a row under them. */}
        <div data-chat-composer-form="true">
          <VoiceStageSlot>
            {(stage) => (
              <ComposerFrame className="w-full flex-col items-stretch">
                <Textarea
                  aria-label="Ask Nova anything…"
                  defaultValue={draft}
                  placeholder="Ask Nova anything…"
                  rows={2}
                  size="line"
                />
                <div className="flex items-center justify-end gap-2">
                  <ComposerAttachFilesButton
                    disabled={false}
                    onFiles={nothing}
                    pickerRef={picker}
                  />
                  <ComposerVoiceView {...voice} stageHost={stage} />
                  <Button disabled={!draft} shape="round" size="sm">
                    Send
                  </Button>
                </div>
              </ComposerFrame>
            )}
          </VoiceStageSlot>
        </div>
      </div>
    </TooltipProvider>
  );
}

const nova = {
  name: "Nova",
  shape: undefined,
  tint: "sky",
} as unknown as ComposerVoiceViewProps["mate"];
const idle = {
  mate: nova,
  disabled: false,
  talk: true,
  dictation: { kind: "idle" },
  call: { kind: "off" },
} as const;
const ASKED = "Jaké služby teď v projektu běží?";
const ANSWER =
  "Běží tři služby: web, api a databáze. Api se před chvílí restartovala, ostatní jedou bez přerušení.";

export default defineFlow<(typeof states.states)[number], VoiceComposerProps>(states, {
  view: VoiceComposer,
  frame: "conversation",
  states: {
    "no-key": { voice: { ...idle, addKey: <span /> } },
    ready: { voice: idle },
    "not-yours": {
      voice: {
        ...idle,
        words: "Nova's voice runs on another person's OpenAI key, so only they can talk with it.",
      },
    },
    dictating: {
      voice: { ...idle, dictation: { kind: "recording", since: 0 }, dictationElapsed: 12_000 },
    },
    transcribing: { voice: { ...idle, dictation: { kind: "transcribing" } } },
    dictated: { voice: idle, draft: ASKED },
    "mic-blocked": {
      voice: {
        ...idle,
        words: "The browser blocked the microphone. Allow it for this site, then press again.",
      },
    },
    connecting: { voice: { ...idle, call: { kind: "connecting" } } },
    listening: {
      voice: { ...idle, call: { kind: "listening", hearing: false }, callElapsed: 4_000 },
    },
    hearing: { voice: { ...idle, call: { kind: "listening", hearing: true }, callElapsed: 7_000 } },
    thinking: {
      voice: { ...idle, call: { kind: "thinking" }, callElapsed: 11_000, heard: ASKED },
      said: { you: ASKED },
    },
    speaking: {
      voice: {
        ...idle,
        call: { kind: "speaking" },
        callElapsed: 19_000,
        heard: ASKED,
        saying: ANSWER,
      },
      said: { you: ASKED, mate: ANSWER },
    },
    ended: {
      voice: { ...idle, words: "The call reached its 30 minutes. Press the face to talk again." },
    },
  },
});
