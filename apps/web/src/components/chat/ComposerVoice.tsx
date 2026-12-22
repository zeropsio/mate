/**
 * Voice in a Mate's composer: the microphone writes what the person says into the draft
 * (dictation, never sent without Send), and the Mate's own face starts a live call that listens
 * until the same press ends it. On a call the Mate is present over the composer (`VoiceCallStage`):
 * its face large enough to see it listen, think and speak, with what it heard and what it says. Both run on the OpenAI key the person added in the Mate's settings
 * › Voice: without one they open that page; with another person's key they say whose it is.
 */
import { useAtomValue } from "@effect/atom-react";
import { Link } from "@tanstack/react-router";
import type { EnvironmentId, VoiceState } from "@t3tools/contracts";
import { MicIcon, SquareIcon } from "lucide-react";
import * as Option from "effect/Option";
import { AsyncResult } from "effect/reactivity";
import { type ReactElement, type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { mateSettingsLocation } from "~/components/settingsNext/mates/mates.logic";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { MateFace } from "~/components/zerops/primitives/MateFace";
import { voiceEnvironment } from "~/state/voice";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { type DictationPhase, useDictation } from "~/zerops/voice/useDictation";
import { useVoiceCall, type VoiceCallPhase } from "~/zerops/voice/useVoiceCall";
import type { SpokenMessage } from "~/zerops/voice/voiceAnswer.logic";
import { voiceRefusalWords } from "~/zerops/voice/voice.logic";

import { Button } from "../ui/button";
import { Popover, PopoverPopup } from "../ui/popover";
import { Spinner } from "../ui/spinner";
import { Text } from "../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Whether a key is added on this Mate and whose; `null` while it is not known. */
export function useVoiceState(environmentId: EnvironmentId): VoiceState | null {
  const result = useAtomValue(voiceEnvironment.state({ environmentId, input: {} }));
  return Option.getOrNull(AsyncResult.value(result));
}

function clock(ms: number) {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export interface ComposerVoiceProps {
  readonly environmentId: EnvironmentId;
  /** The conversation the voice belongs to: another one ends a call and drops a late transcript. */
  readonly conversationKey: string;
  readonly messages: ReadonlyArray<SpokenMessage>;
  readonly disabled: boolean;
  /** Puts dictated words at the end of the draft; false when it takes none now. */
  readonly onDictated: (text: string) => boolean;
  /** Sends what was said on a call as the person's message; absent where no call is offered. */
  readonly sendSpoken?: ((text: string) => Promise<boolean>) | undefined;
  /** The slot over the composer where a call's stage stands; without it the press says it all. */
  readonly stageHost?: HTMLElement | null | undefined;
  /** True while a recording or a call runs: the composer stays open, since folding it would end them. */
  readonly onBusy?: ((busy: boolean) => void) | undefined;
}

export function ComposerVoice(props: ComposerVoiceProps) {
  const mate = useKnownMate(props.environmentId);
  const state = useVoiceState(props.environmentId);
  const settings = useMateSettingsLocation(mate?.groupId, mate?.projectId);
  if (mate === undefined || state === null) return null;
  if (state.key === null || state.key.refused !== undefined) {
    // Without a usable key both presses open the page where the person adds theirs.
    if (settings === null) return null;
    const voicePage = mateSettingsLocation(settings.params.groupId, settings.search.mate, "voice");
    return (
      <ComposerVoiceView
        addKey={<Link {...voicePage} />}
        call={{ kind: "off" }}
        dictation={{ kind: "idle" }}
        disabled={props.disabled}
        mate={mate}
        talk={props.sendSpoken !== undefined}
      />
    );
  }
  return (
    <ComposerVoiceLive {...props} key={props.conversationKey} mate={mate} mine={state.key.mine} />
  );
}

type VoiceMate = Pick<NonNullable<ReturnType<typeof useKnownMate>>, "name" | "shape" | "tint">;

function ComposerVoiceLive(
  props: ComposerVoiceProps & { readonly mate: VoiceMate; readonly mine: boolean },
) {
  const { environmentId, mate, mine, sendSpoken } = props;
  const [notice, setNotice] = useState<string | null>(null);
  const dictation = useDictation({ environmentId, mateName: mate.name, onText: props.onDictated });
  const call = useVoiceCall({
    environmentId,
    mateName: mate.name,
    conversationKey: props.conversationKey,
    messages: props.messages,
    send: sendSpoken ?? (async () => false),
  });
  const recording = dictation.phase.kind === "recording";
  const calling = call.phase.kind !== "off";
  const now = useSecondsNowMs(recording || calling);
  const busy = recording || calling;
  const onBusy = props.onBusy;
  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);
  const [callSince, setCallSince] = useState<number | null>(null);
  useEffect(() => {
    setCallSince(calling ? Date.now() : null);
  }, [calling]);
  const dictationWords = dictation.phase.kind === "idle" ? dictation.phase.words : undefined;
  const callWords = call.phase.kind === "off" ? call.phase.words : undefined;
  const [shownWords, setShownWords] = useState<string | null>(null);
  useEffect(() => setShownWords(dictationWords ?? null), [dictationWords]);
  useEffect(() => setShownWords(callWords ?? null), [callWords]);
  const press = (run: () => void) => () => {
    setShownWords(null);
    if (!mine) {
      setNotice(voiceRefusalWords("not-yours", mate.name));
      return;
    }
    setNotice(null);
    run();
  };
  return (
    <ComposerVoiceView
      call={call.phase}
      callElapsed={now - (callSince ?? now)}
      dictation={dictation.phase}
      dictationElapsed={now - (dictation.phase.kind === "recording" ? dictation.phase.since : now)}
      disabled={props.disabled}
      heard={call.heard}
      levelHost={call.levelHost}
      saying={call.saying}
      stageHost={props.stageHost}
      mate={mate}
      onDictate={press(dictation.toggle)}
      onTalk={calling ? call.toggle : press(call.toggle)}
      onWordsDone={() => {
        setNotice(null);
        setShownWords(null);
      }}
      talk={sendSpoken !== undefined}
      words={notice ?? shownWords}
    />
  );
}

export interface ComposerVoiceViewProps {
  readonly mate: VoiceMate;
  readonly disabled: boolean;
  /** No usable key: both presses are this link to the Mate's Voice page. */
  readonly addKey?: ReactElement | undefined;
  readonly dictation: DictationPhase;
  readonly dictationElapsed?: number | undefined;
  readonly call: VoiceCallPhase;
  readonly callElapsed?: number | undefined;
  readonly heard?: string | undefined;
  /** What the voice reads aloud of the Mate's answer. */
  readonly saying?: string | undefined;
  /** The slot over the composer where a call's stage stands (`VoiceCallStage`). */
  readonly stageHost?: HTMLElement | null | undefined;
  /** A call is offered here (a Mate's conversation). */
  readonly talk: boolean;
  /** Why a press did not start, or how a call ended, at the press. */
  readonly words?: string | null | undefined;
  readonly onDictate?: (() => void) | undefined;
  readonly onTalk?: (() => void) | undefined;
  readonly onWordsDone?: (() => void) | undefined;
  readonly levelHost?: RefObject<HTMLElement | null> | undefined;
}

/** The composer's voice presses as drawn: the microphone and the Mate's face. */
export function ComposerVoiceView(props: ComposerVoiceViewProps) {
  const { mate, dictation, call, addKey } = props;
  const recording = dictation.kind === "recording";
  const calling = call.kind !== "off";
  const callLabel = callWords(call);
  const pose = voicePose(call);
  // With a stage over the composer the press is the face alone: the stage says the rest.
  const staged = calling && props.stageHost != null;
  const keep = (event: { preventDefault: () => void }) => event.preventDefault();
  const host = useRef<HTMLSpanElement>(null);

  return (
    <span className="flex items-center gap-1" data-composer-voice-host="" ref={host}>
      {/* Why a press did not start, or how a call ended: at the press, until pressed away. */}
      <Popover
        onOpenChange={(open) => {
          if (!open) props.onWordsDone?.();
        }}
        open={props.words != null}
      >
        <PopoverPopup
          align="end"
          anchor={host}
          data-composer-voice-words=""
          finalFocus={false}
          initialFocus={false}
          role="status"
          side="top"
          sideOffset={8}
          width="sm"
        >
          {props.words}
        </PopoverPopup>
      </Popover>
      {calling ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={recording ? "Stop dictating" : "Dictate"}
                aria-pressed={recording}
                data-composer-voice="dictate"
                data-composer-voice-phase={addKey === undefined ? dictation.kind : "add-key"}
                disabled={props.disabled || dictation.kind === "transcribing"}
                onClick={addKey === undefined ? props.onDictate : undefined}
                onPointerDown={addKey === undefined ? keep : undefined}
                {...(addKey === undefined ? {} : { render: addKey })}
                size={recording ? "sm" : "icon-sm"}
                variant={recording ? "destructive-ghost" : "ghost"}
              >
                {dictation.kind === "transcribing" ? (
                  <Spinner />
                ) : recording ? (
                  <>
                    <SquareIcon aria-hidden="true" className="fill-current" />
                    <span className="tabular-nums">{clock(props.dictationElapsed ?? 0)}</span>
                  </>
                ) : (
                  <MicIcon aria-hidden="true" />
                )}
              </Button>
            }
          />
          <TooltipPopup side="top">
            {addKey !== undefined
              ? "Add your OpenAI key to dictate"
              : recording
                ? "Stop; the words go into your message"
                : dictation.kind === "transcribing"
                  ? "Writing it down"
                  : "Speak your message; it waits for Send"}
          </TooltipPopup>
        </Tooltip>
      )}
      {!props.talk || recording ? null : (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                aria-label={calling ? `End the call with ${mate.name}` : `Talk with ${mate.name}`}
                aria-pressed={calling}
                data-composer-voice="talk"
                data-composer-voice-phase={addKey === undefined ? call.kind : "add-key"}
                disabled={props.disabled && !calling}
                onClick={addKey === undefined ? props.onTalk : undefined}
                onPointerDown={addKey === undefined ? keep : undefined}
                ref={(element: HTMLElement | null) => {
                  if (props.levelHost !== undefined && !staged) props.levelHost.current = element;
                }}
                {...(addKey === undefined ? {} : { render: addKey })}
                size={calling && !staged ? "sm" : "icon-sm"}
                variant={calling ? "outline" : "ghost"}
              >
                <MateFace
                  shape={mate.shape}
                  size={calling && !staged ? 24 : 20}
                  tint={mate.tint}
                  {...pose}
                />
                {callLabel === null || staged ? null : (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="max-sm:hidden" aria-live="polite">
                      {callLabel}
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {clock(props.callElapsed ?? 0)}
                    </span>
                  </span>
                )}
              </Button>
            }
          />
          <TooltipPopup side="top">
            {addKey !== undefined
              ? `Add your OpenAI key to talk with ${mate.name}`
              : calling
                ? "End the call"
                : `Talk with ${mate.name}; it listens until you press again`}
          </TooltipPopup>
        </Tooltip>
      )}
      {staged && props.stageHost != null
        ? createPortal(
            <VoiceCallStage
              call={call}
              elapsed={props.callElapsed ?? 0}
              heard={props.heard}
              levelHost={props.levelHost}
              mate={mate}
              saying={props.saying}
            />,
            props.stageHost,
          )
        : null}
      {calling && !staged && props.heard !== undefined && call.kind === "thinking" ? (
        <Text
          className="max-w-56 truncate max-md:hidden"
          data-composer-voice-heard=""
          render={<span />}
          variant="note"
        >
          “{props.heard}”
        </Text>
      ) : null}
    </span>
  );
}

/** The words for where a call stands, said beside the face. */
function callWords(call: VoiceCallPhase): string | null {
  switch (call.kind) {
    case "connecting":
      return "Connecting";
    case "listening":
      return call.hearing ? "Hearing you" : "Listening";
    case "thinking":
      return "Working on it";
    case "speaking":
      return "Speaking";
    case "off":
      return null;
  }
}

/** How the face stands for where a call is. */
function voicePose(call: VoiceCallPhase) {
  switch (call.kind) {
    case "speaking":
      return { voice: "speaking", state: "idle" } as const;
    case "thinking":
      return { state: "working", gaze: "up" } as const;
    case "listening":
      return { voice: call.hearing ? "hearing" : "listening", state: "idle" } as const;
    case "connecting":
      return { voice: "listening", state: "idle" } as const;
    case "off":
      return { state: "idle" } as const;
  }
}

/** One face size for the stage, chosen on the real composer (see the compare page). */
const STAGE_FACE = 128;

export interface VoiceCallStageProps {
  readonly mate: VoiceMate;
  readonly call: VoiceCallPhase;
  readonly elapsed: number;
  readonly heard?: string | undefined;
  readonly saying?: string | undefined;
  readonly levelHost?: RefObject<HTMLElement | null> | undefined;
}

/**
 * The Mate on a call, over the composer as its drawer: its face large enough to see it listen,
 * think and speak, where the call stands and its clock, and the last exchange as words: what it
 * heard and what it reads aloud. The thread stays above it; on a phone it stacks and fills the
 * room a call may take above the composer.
 */
export function VoiceCallStage({
  mate,
  call,
  elapsed,
  heard,
  saying,
  levelHost,
}: VoiceCallStageProps) {
  const words = callWords(call);
  return (
    <div
      className="chat-composer-top-drawer"
      data-composer-voice-stage={call.kind}
      ref={(element: HTMLDivElement | null) => {
        if (levelHost !== undefined) levelHost.current = element;
      }}
    >
      <div className="flex items-center gap-4 px-4 pt-3 pb-2 max-sm:min-h-[38svh] max-sm:flex-col max-sm:justify-center max-sm:gap-3 max-sm:text-center">
        <MateFace shape={mate.shape} size={STAGE_FACE} tint={mate.tint} {...voicePose(call)} />
        <div className="grid min-w-0 flex-1 content-center gap-1.5">
          <Text aria-live="polite" render={<p />} variant="meta">
            {mate.name} · {words} · {clock(elapsed)}
          </Text>
          {heard === undefined ? (
            call.kind === "listening" || call.kind === "connecting" ? (
              <Text render={<p />} variant="description">
                Say what you need; {mate.name} answers aloud.
              </Text>
            ) : null
          ) : (
            <Text
              className="line-clamp-2"
              data-composer-voice-heard=""
              render={<p />}
              variant="description"
            >
              You: “{heard}”
            </Text>
          )}
          {saying === undefined ? null : (
            <Text
              className="line-clamp-3"
              data-composer-voice-saying=""
              render={<p />}
              variant="heading"
            >
              {saying}
            </Text>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Holds the slot a call's stage stands in, over what it wraps: the composer hands its voice presses
 * the slot (`stageHost`), and a stage they open lands in it, above the composer.
 */
export function VoiceStageSlot({
  children,
}: {
  readonly children: (stageHost: HTMLElement | null) => ReactElement;
}) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div className="contents" data-composer-voice-stage-slot="" ref={setHost} />
      {children(host)}
    </>
  );
}
