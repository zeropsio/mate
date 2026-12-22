import { ComposerFoldedPromptRow } from "~/components/chat/ComposerFoldedPromptRow";
import { DictationEdge } from "~/components/chat/dictation/DictationEdge";
import { DictationLine, DictationPresses } from "~/components/chat/dictation/DictationParts";
import { ComposerPrimaryActions } from "~/components/chat/ComposerPrimaryActions";

const ignore = () => undefined;
const DRAFT = "The guestbook loads slowly since yesterday. Look at the api first.";
/** A steady voice, so the edge draws the same in every picture. */
const LEVEL = () => 0.6;

interface Scene {
  readonly phase: Parameters<typeof DictationPresses>[0]["phase"];
  readonly words?: string;
  readonly placeholder?: string;
  readonly busy?: boolean;
  readonly folded?: boolean;
  readonly failure?: Parameters<typeof DictationLine>[0]["failure"];
}

/** The message box at a conversation's foot while a person dictates into it. */
export function ComposerDictationScene({
  phase,
  words = DRAFT,
  placeholder = "Ask Nova anything…",
  busy = false,
  folded = false,
  failure,
}: Scene) {
  const running = phase !== "idle" && phase !== "failed";
  const presses = (
    <DictationPresses
      phase={phase}
      busy={busy}
      thumb={folded}
      onStart={ignore}
      onDone={ignore}
      onCancel={ignore}
    />
  );
  return (
    <div className="flex h-72 w-full max-w-3xl flex-col justify-end">
      {failure === undefined ? null : (
        <DictationLine failure={failure} onAgain={ignore} onSettings={ignore} />
      )}
      <div className="chat-composer-glass-shell relative w-full" data-slot="composer-shell">
        <div className="chat-composer-glass-host @container relative z-10 w-full">
          <div className="relative" data-chat-composer-main-surface="true">
            {phase === "recording" ? <DictationEdge ref={null} level={LEVEL} /> : null}
            {folded ? (
              <ComposerFoldedPromptRow
                words={words}
                placeholder={placeholder}
                availability={null}
                onExpand={ignore}
                tasksBadge={null}
                stashBadge={null}
                dictation={presses}
                contextMeter={null}
                sendDisabled={running || words === ""}
                onSend={ignore}
              />
            ) : (
              <div className="p-px">
                <p
                  className={`min-h-24 px-4 pt-4 text-body leading-relaxed ${words === "" ? "text-placeholder" : "text-foreground"}`}
                >
                  {words || placeholder}
                </p>
                <div className="flex items-center justify-end gap-2 pe-3 pb-3 ps-3.5">
                  {presses}
                  <ComposerPrimaryActions
                    compact={false}
                    pendingAction={null}
                    isRunning={false}
                    followUp="queue"
                    isSendBusy={false}
                    sendDisabledReason={null}
                    away={null}
                    unavailableAgentName={null}
                    hasSendableContent={!running && words !== ""}
                    onPreviousPendingQuestion={ignore}
                    onInterrupt={ignore}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const LOST = {
  words: { text: "The text didn’t come back. Your recording is kept while you stay here." },
  press: "again",
} as const;

export const composerDictationScenes = {
  ready: { phase: "idle" },
  listening: { phase: "recording" },
  "listening-empty": { phase: "recording", words: "", placeholder: "Speak, then Done." },
  writing: { phase: "writing" },
  elsewhere: { phase: "idle", busy: true },
  blocked: {
    phase: "failed",
    failure: {
      words: { text: "Allow the microphone for this page in your browser." },
      press: "again",
    },
  },
  "nothing-heard": {
    phase: "failed",
    failure: {
      words: { text: "Nothing was heard. Is the right microphone on?" },
      press: "again",
    },
  },
  "no-credit": {
    phase: "failed",
    failure: {
      words: {
        text: "Your OpenAI credit has run out. ",
        link: {
          label: "Add more ↗",
          href: "https://platform.openai.com/settings/organization/billing",
        },
      },
      press: "again",
    },
  },
  lost: { phase: "failed", failure: LOST },
  "key-refused": {
    phase: "failed",
    failure: { words: { text: "OpenAI refused your key." }, press: "settings" },
  },
  "no-language": {
    phase: "failed",
    failure: { words: { text: "Choose the language you speak first." }, press: "settings" },
  },
  folded: { phase: "idle", words: "", folded: true },
  "folded-listening": {
    phase: "recording",
    words: "",
    placeholder: "Speak, then Done.",
    folded: true,
  },
  "folded-lost": { phase: "failed", words: "", folded: true, failure: LOST },
} satisfies Record<string, Scene>;
