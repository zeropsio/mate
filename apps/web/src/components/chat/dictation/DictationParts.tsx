import { MicIcon, XIcon } from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { ACT_CUE_MS } from "~/zerops/act";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import type { DictationPhase, VoiceFailure } from "~/zerops/voice/voice.logic";
import { VoiceSentence } from "~/components/zerops/VoiceSentence";

/** The caret stays where it was in the text: the words land there. */
const keepCaret = (event: PointerEvent) => event.preventDefault();

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** How long it has listened. */
function ListenedFor() {
  const now = useSecondsNowMs(true);
  const [from] = useState(now);
  return <>{clock(Math.max(0, Math.floor((now - from) / 1000)))}</>;
}

function useWaitCue(waiting: boolean): boolean {
  const [cue, setCue] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setCue(true), ACT_CUE_MS);
    return () => {
      clearTimeout(timer);
      setCue(false);
    };
  }, [waiting]);
  return cue;
}

/**
 * Dictation's presses in the message box's row: the microphone, and in its place while it runs the
 * way out and Done. `thumb`: the folded row of a phone, where they are a finger's size.
 */
export function DictationPresses({
  phase,
  busy = false,
  thumb = false,
  onStart,
  onDone,
  onCancel,
}: {
  readonly phase: DictationPhase;
  /** Another conversation's words are still being written down. */
  readonly busy?: boolean;
  readonly thumb?: boolean;
  readonly onStart: () => void;
  readonly onDone: () => void;
  readonly onCancel: () => void;
}) {
  const cue = useWaitCue(phase === "writing");
  const running = phase !== "idle" && phase !== "failed";
  // Pressed from the keyboard, the focus stays among the presses as they take each other's place:
  // on the way out while Done cannot be pressed. Words that landed took it to the field.
  const pressesRef = useRef<HTMLSpanElement>(null);
  const keyed = useRef(false);
  useEffect(() => {
    if (!keyed.current) return;
    const presses = pressesRef.current;
    const held = document.activeElement;
    if (held === document.body || presses?.contains(held) === true) {
      const next =
        presses?.querySelector<HTMLElement>("[data-dictation-press]:not(:disabled)") ??
        presses?.querySelector<HTMLElement>("button:not(:disabled)");
      next?.focus();
    }
    if (phase === "idle" || phase === "failed") keyed.current = false;
  }, [phase]);
  const size = thumb ? "icon-md" : "icon-sm";
  return (
    <span ref={pressesRef} className="flex shrink-0 items-center gap-1" data-dictation={phase}>
      {running ? (
        <>
          <Button
            type="button"
            size={size}
            variant="ghost"
            aria-label="Cancel dictation"
            onPointerDown={keepCaret}
            onClick={onCancel}
          >
            <XIcon aria-hidden="true" />
          </Button>
          <Button
            type="button"
            className={thumb ? "min-h-8" : undefined}
            size="sm"
            variant="secondary"
            data-dictation-press=""
            disabled={phase !== "recording"}
            onPointerDown={keepCaret}
            onClick={onDone}
          >
            {phase === "writing" ? (
              <>
                {cue ? <Spinner size="xs" /> : null}
                Writing…
              </>
            ) : (
              <>
                Done
                <span className="tabular-nums" aria-hidden="true">
                  {phase === "recording" ? <ListenedFor /> : clock(0)}
                </span>
              </>
            )}
          </Button>
        </>
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size={size}
                variant="ghost"
                aria-label="Dictate"
                data-dictation-press=""
                disabled={busy}
                onPointerDown={keepCaret}
                onClick={(event) => {
                  keyed.current = event.detail === 0;
                  onStart();
                }}
              >
                <MicIcon aria-hidden="true" />
              </Button>
            }
          />
          <TooltipPopup side="top">Dictate</TooltipPopup>
        </Tooltip>
      )}
    </span>
  );
}

/** Why a dictation gave no text, on the message box's top edge until the next press or message. */
export function DictationLine({
  failure,
  onAgain,
  onSettings,
}: {
  readonly failure: VoiceFailure;
  readonly onAgain: () => void;
  /** Opens the Mate's Voice page; `null` where this person's menu does not hold it. */
  readonly onSettings: (() => void) | null;
}) {
  const press: { readonly word: string; readonly onPress: () => void } | null =
    failure.press === "again"
      ? { word: "Try again", onPress: onAgain }
      : failure.press === "settings" && onSettings !== null
        ? { word: "Voice settings", onPress: onSettings }
        : null;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-2" data-dictation-line="">
      <Failure
        role="status"
        size="line"
        cause={
          <>
            <VoiceSentence words={failure.words} />
            {press === null ? null : (
              <>
                {" "}
                <InlineButton onPointerDown={keepCaret} onClick={press.onPress}>
                  {press.word}
                </InlineButton>
              </>
            )}
          </>
        }
      />
    </div>
  );
}

/** What dictation gives the message box to draw, each in its own place. */
export interface ComposerDictation {
  /** It listens or writes for this box: Send waits. */
  readonly running: boolean;
  /** What the empty field says meanwhile. */
  readonly placeholder: string | null;
  /** The presses in the row; `null` without this person's key: then nothing tells of voice. */
  readonly presses: (thumb: boolean) => ReactNode;
  /** The voice in the box's top edge and the tint of what landed, inside its main surface. */
  readonly edge: ReactNode;
  /** The line over the box, drawn in its own room there. */
  readonly line: ReactNode;
  /** A message went, or was put on the board: the last failure is past. */
  readonly dismiss: () => void;
}
