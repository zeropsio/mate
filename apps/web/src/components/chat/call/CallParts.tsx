import { MATE_SHAPES, type MateShapeId, type MateTintId } from "@t3tools/shared/brand";
import { MicIcon, MicOffIcon, ScreenShareIcon } from "lucide-react";
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { Button, InlineButton } from "~/components/ui/button";
import { Failure } from "~/components/ui/failure";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { VoiceSentence } from "~/components/zerops/VoiceSentence";
import { cn } from "~/lib/utils";
import { inApp } from "~/shell";
import {
  type Call,
  CALL_PRESS_WORDS,
  voiceCallLine,
  type CallPress,
  type CallSaid,
  wholeSentences,
} from "~/zerops/voice/call/call.logic";

import { type CallSound, CallStage } from "./CallStage";

/** A press beside the field leaves the caret, and a phone's keyboard, where they were. */
const keepCaret = (event: PointerEvent) => event.preventDefault();

/** Narrower than this the lane stands as on a phone. */
const NARROW = 480;
const FACE = 44;
/** The face's centre from the box's left. */
const FACE_X = { wide: 38, narrow: 34 } as const;
/** What two lines hold. */
const ROOM = { wide: 78, narrow: 56 } as const;

/** The Mate's own head as it speaks: how a call is offered. */
function TalkingHead({ shape }: { readonly shape: MateShapeId }) {
  return (
    <svg aria-hidden="true" className="size-auto h-5 w-7" viewBox="0 0 140 100">
      <path className="fill-(--mate-tint)" d={MATE_SHAPES[shape].d} />
      <g className="fill-mate-face-ink">
        <rect height="24" rx="6" width="12" x="29" y="31" />
        <rect height="24" rx="6" width="12" x="59" y="31" />
        <ellipse cx="50" cy="69" rx="8" ry="7" />
      </g>
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="7.5">
        <path d="M106 41 Q115 52 106 63" />
        <path d="M122 29 Q140 52 122 75" />
      </g>
    </svg>
  );
}

/**
 * The one press that begins a call, beside Send. During one it keeps its room, unseen: nothing in
 * the row moves as a call begins or ends.
 */
export function CallEntry({
  mateName,
  tint,
  shape,
  thumb = false,
  held,
  onCall,
}: {
  readonly mateName: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  /** The folded row of a phone: a finger's size. */
  readonly thumb?: boolean;
  /** A call from this box is on. */
  readonly held: boolean;
  /** `from`: where on the page the press stands. */
  readonly onCall: (from: number, byKey: boolean) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size={thumb ? "icon-md" : "icon-sm"}
            variant="ghost-muted"
            aria-label={`Talk with ${mateName}`}
            className={cn("w-9", held && "invisible")}
            data-call-entry=""
            style={mateTintStyle(tint)}
            onPointerDown={keepCaret}
            onClick={(event) => {
              const { left, width } = event.currentTarget.getBoundingClientRect();
              onCall(left + width / 2, event.detail === 0);
            }}
          >
            <TalkingHead shape={shape} />
          </Button>
        }
      />
      <TooltipPopup side="top">Talk it over. It sends the request once it is clear.</TooltipPopup>
    </Tooltip>
  );
}

/** What the Mate says, as it says it: each word comes once and none is drawn anew. */
function SaidWords({ said, room }: { readonly said: CallSaid; readonly room: number }) {
  const words = said.quiet ? wholeSentences(said.words, room) : said.words;
  const from = said.words.length - words.length;
  return (
    <p
      className={cn(
        "wrap-anywhere transition-colors duration-300",
        said.quiet && "text-muted-foreground",
      )}
    >
      {words.map((word, index) => (
        <span
          // A word keeps its place in what is said.
          // oxlint-disable-next-line react/no-array-index-key
          key={`${said.id} ${from + index}`}
          className="transition-opacity duration-150 ease-out-strong starting:opacity-0 motion-reduce:transition-none"
        >
          {word}
          {index === words.length - 1 && said.cut ? " –" : " "}
        </span>
      ))}
    </p>
  );
}

function LinePress({
  press,
  onPress,
}: {
  readonly press: CallPress;
  readonly onPress: () => void;
}) {
  return (
    <InlineButton onPointerDown={keepCaret} onClick={onPress}>
      {CALL_PRESS_WORDS[press]}
    </InlineButton>
  );
}

/** The microphone as it is, not as a press would make it. */
export function CallMicPress({
  muted,
  onMute,
}: {
  readonly muted: boolean;
  readonly onMute: (muted: boolean) => void;
}) {
  return (
    <Button
      aria-label={muted ? "Unmute" : "Mute"}
      className="max-sm:size-8"
      size="icon-sm"
      variant="ghost"
      onPointerDown={keepCaret}
      onClick={() => onMute(!muted)}
    >
      {muted ? <MicOffIcon aria-hidden="true" /> : <MicIcon aria-hidden="true" />}
    </Button>
  );
}

/** The window shown to the Mate as it is: shared until pressed again, or stopped in the browser. */
function CallSharePress({
  sight,
  narrow,
  onShare,
}: {
  readonly sight: Call["sight"];
  readonly narrow: boolean;
  readonly onShare: (on: boolean) => void;
}) {
  const shared = sight === "on" || sight === "opening";
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={shared ? "Stop sharing" : "Share a window"}
            aria-pressed={shared}
            // As wide as its longer word: nothing beside it moves.
            className={narrow ? "max-sm:size-8" : "w-24"}
            data-call-share=""
            size={narrow ? "icon-sm" : "sm"}
            variant={shared ? "secondary" : "ghost"}
            onPointerDown={keepCaret}
            onClick={() => onShare(!shared)}
          >
            {narrow && sight === "opening" ? (
              <Spinner aria-hidden="true" />
            ) : (
              <ScreenShareIcon aria-hidden="true" />
            )}
            {narrow ? null : sight === "on" ? "Sharing" : shared ? "Starting" : "Share"}
          </Button>
        }
      />
      <TooltipPopup side="top">
        {shared
          ? sight === "on"
            ? "Stop sharing"
            : "Starting. Press to stop"
          : "Share a window. The call sees it until you stop, and its picture goes to OpenAI."}
      </TooltipPopup>
    </Tooltip>
  );
}

/** The call's own presses: end it, a window to share, and the microphone as it is. */
function CallPresses({
  call,
  narrow,
  onMute,
  onShare,
  onEnd,
}: {
  readonly call: Call;
  readonly narrow: boolean;
  readonly onShare: (on: boolean) => void;
  readonly onMute: (muted: boolean) => void;
  readonly onEnd: () => void;
}) {
  return (
    <span className="pointer-events-auto flex shrink-0 items-center gap-1" data-call-presses="">
      <Button
        data-call-end=""
        size="sm"
        variant="secondary"
        onPointerDown={keepCaret}
        onClick={onEnd}
      >
        End
      </Button>
      {call.sight === "none" ? null : (
        <CallSharePress sight={call.sight} narrow={narrow} onShare={onShare} />
      )}
      <CallMicPress muted={call.muted} onMute={onMute} />
    </span>
  );
}

export interface CallLaneProps {
  readonly call: Call;
  readonly sound: CallSound;
  readonly mateName: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly from: number | null;
  readonly onMute: (muted: boolean) => void;
  readonly onShare: (on: boolean) => void;
  readonly onEnd: () => void;
  /** The press beside a line; `null` where this person has no such place. */
  readonly pressOf: (press: CallPress) => (() => void) | null;
}

/** The call over the message box: the Mate on its edge, what it says, and the call's presses. */
export function CallLane({
  call,
  sound,
  mateName,
  tint,
  shape,
  from,
  onMute,
  onShare,
  onEnd,
  pressOf,
}: CallLaneProps) {
  const laneRef = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState<boolean | null>(null);
  useEffect(() => {
    const lane = laneRef.current;
    if (lane === null) return;
    const read = () => setNarrow(lane.clientWidth < NARROW);
    read();
    const resized = new ResizeObserver(read);
    resized.observe(lane);
    return () => resized.disconnect();
  }, []);
  const width = narrow === true ? "narrow" : "wide";
  const line = voiceCallLine(call, { mateName, app: inApp() });
  const over = call.link === "ended";
  const press = line?.kind === "line" && line.press !== null ? pressOf(line.press) : null;
  const words: ReactNode =
    line === null ? null : line.kind === "words" ? (
      <SaidWords said={line.said} room={ROOM[width]} />
    ) : (
      <LineWords failed={line.failed} veiled={line.veiled === true}>
        <VoiceSentence words={line.words} />
        {line.press === null || press === null ? null : (
          <>
            {" "}
            <LinePress press={line.press} onPress={press} />
          </>
        )}
      </LineWords>
    );
  return (
    <div
      ref={laneRef}
      className="pointer-events-none relative z-20 mx-auto h-12 w-full max-w-3xl transition-[height] duration-300 ease-out-strong starting:h-0 motion-reduce:transition-none"
      data-call-lane={call.link}
    >
      {/* Scrolled up, the conversation runs under the lane: its words fade out below the call's. */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 -top-4 bottom-0 bg-linear-to-t from-background from-75% to-transparent"
      />
      {narrow === null ? null : (
        <CallStage
          key={tint}
          call={call}
          sound={sound}
          tint={tint}
          shape={shape}
          size={FACE}
          faceX={FACE_X[width]}
          from={from}
        />
      )}
      <div
        className={cn(
          "absolute inset-x-0 bottom-1 flex h-10 items-center gap-3 pe-2.5 max-sm:pe-1.5",
          over ? "ps-4" : narrow === true ? "ps-16.5" : "ps-18",
        )}
      >
        <div className="flex h-10 min-w-0 flex-1 flex-col justify-end overflow-hidden text-body leading-5 text-foreground [&_a]:pointer-events-auto [&_button]:pointer-events-auto">
          <div className="my-auto">{words}</div>
        </div>
        {over ? null : (
          <CallPresses
            call={call}
            narrow={narrow === true}
            onMute={onMute}
            onShare={onShare}
            onEnd={onEnd}
          />
        )}
      </div>
      <span className="sr-only" role="status">
        {line?.kind === "line"
          ? line.words.text
          : call.link === "live" && !call.greeted
            ? `On a call with ${mateName}`
            : (line?.status ?? "")}
      </span>
    </div>
  );
}

function LineWords({
  failed,
  veiled,
  children,
}: {
  readonly failed: boolean;
  readonly veiled: boolean;
  readonly children: ReactNode;
}) {
  return failed ? (
    <Failure size="line" cause={children} />
  ) : (
    <p className={cn("text-pretty", veiled && "font-semibold")}>{children}</p>
  );
}
