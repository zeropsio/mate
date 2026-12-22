/**
 * A call drawn on its message box with no Mate behind it, for the design: one state held still, or
 * the real call over recorded voices, to press through.
 */
import { useEffect, useRef, useState } from "react";

import { ComposerFoldedPromptRow } from "~/components/chat/ComposerFoldedPromptRow";
import { ComposerPrimaryActions } from "~/components/chat/ComposerPrimaryActions";
import { MessageBubble } from "~/components/ui/message-bubble";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { type Call, NEW_CALL } from "~/zerops/voice/call/call.logic";
import type { CallLevels } from "~/zerops/voice/call/callFigure";
import { usePlayedCall } from "~/zerops/voice/call/played/usePlayedCall";

import { CallEntry, CallLane } from "./CallParts";
import { FromCallNote } from "./FromCallNote";
import { tintLanded } from "./landedTint";

const ignore = () => undefined;
const NOTHING_SENT: ReadonlyArray<string> = [];
const NO_VOICE = {};
const NOVA = { mateName: "Nova", tint: "sky", shape: "pick" } as const;
/** Voices that hold still, so every picture draws the same. */
const steady = (levels: Partial<CallLevels>) => ({
  levels: () => ({ you: 0, mate: 0, open: 0, spread: 0.4, ...levels }),
  onSound: () => ignore,
});
export interface DrawnCall {
  /** What differs from a call just begun; without it nobody calls. */
  readonly call?: Partial<Call>;
  readonly voices?: Partial<CallLevels>;
  readonly words?: string;
  readonly folded?: boolean;
  /** The conversation's messages from the call. */
  readonly sent?: ReadonlyArray<string>;
}

function FromCall({ words }: { readonly words: string }) {
  return (
    <div className="flex flex-col items-end">
      <FromCallNote />
      <MessageBubble className="relative max-w-4/5">
        <p className="whitespace-pre-line">{words}</p>
      </MessageBubble>
    </div>
  );
}

interface BoxProps extends Pick<DrawnCall, "words" | "folded" | "sent"> {
  /** Only the lane and the box, no conversation over them. */
  readonly bare?: boolean;
  readonly call: Call | null;
  readonly sound: Parameters<typeof CallLane>[0]["sound"];
  readonly from?: number | null;
  readonly onCall?: (from: number) => void;
  readonly onMute?: (muted: boolean) => void;
  readonly onEnd?: () => void;
  readonly onPress?: () => void;
}

/** The conversation's foot: what the call sent, the lane and the message box under it. */
export function Box({
  bare = false,
  call,
  sound,
  words = "",
  folded = false,
  sent = NOTHING_SENT,
  from = null,
  onCall = ignore,
  onMute = ignore,
  onEnd = ignore,
  onPress = ignore,
}: BoxProps) {
  const running = call !== null && call.link !== "ended";
  const fieldRef = useRef<HTMLParagraphElement>(null);
  const tintRef = useRef<HTMLDivElement>(null);
  const written = call?.message?.phase === "written" ? call.message.text : null;
  useEffect(() => {
    if (written !== null && fieldRef.current !== null && tintRef.current !== null)
      tintLanded(fieldRef.current, tintRef.current, written, 0);
  }, [written]);
  const entry = <CallEntry {...NOVA} thumb={folded} held={running} onCall={onCall} />;
  return (
    <div className={`flex w-full max-w-3xl flex-col justify-end ${bare ? "" : "min-h-96"}`}>
      <div className={`flex flex-col gap-4 px-1 ${call === null ? "pb-5" : "pb-1"}`}>
        {sent.map((text) => (
          <FromCall key={text} words={text} />
        ))}
      </div>
      <div className="relative" data-footer-composer="">
        {call === null ? null : (
          <CallLane
            {...NOVA}
            call={call}
            sound={sound}
            from={from}
            onMute={onMute}
            onEnd={onEnd}
            pressOf={() => onPress}
          />
        )}
        <div className="chat-composer-glass-shell relative w-full" data-slot="composer-shell">
          <div className="chat-composer-glass-host @container relative z-10 w-full">
            <div className="relative" data-chat-composer-main-surface="true">
              <div
                ref={tintRef}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={mateTintStyle(NOVA.tint)}
              />
              {folded ? (
                <ComposerFoldedPromptRow
                  words={words}
                  placeholder="Ask Nova anything…"
                  availability={null}
                  onExpand={ignore}
                  tasksBadge={null}
                  stashBadge={null}
                  call={entry}
                  contextMeter={null}
                  sendDisabled={words === ""}
                  onSend={ignore}
                />
              ) : (
                <div className="p-px">
                  <p
                    ref={fieldRef}
                    className={`${bare ? "min-h-10" : "min-h-24"} whitespace-pre-line px-4 pt-4 text-body leading-relaxed ${words === "" ? "text-placeholder" : "text-foreground"}`}
                  >
                    {words || "Ask Nova anything…"}
                  </p>
                  <div className="flex items-center justify-end gap-2 pe-3 pb-3 ps-3.5">
                    {entry}
                    <ComposerPrimaryActions
                      compact={false}
                      pendingAction={null}
                      isRunning={false}
                      followUp="queue"
                      isSendBusy={false}
                      sendDisabledReason={null}
                      away={null}
                      unavailableAgentName={null}
                      hasSendableContent={words !== ""}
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
    </div>
  );
}

/** The real call over recorded voices: press the head and it runs to its end by itself. */
export function PlayedCall() {
  const { session, words, sent, start, again } = usePlayedCall(NOVA);
  const [still] = useState(() => steady(NO_VOICE));
  return (
    <Box
      call={session?.call ?? null}
      sound={session ?? still}
      words={words}
      sent={sent}
      from={session?.from ?? null}
      onCall={start}
      onMute={(muted) => session?.mute(muted)}
      onEnd={() => session?.end()}
      onPress={again}
    />
  );
}

/** One state of a call, held still. */
export function DrawnCallBox({ call, voices = NO_VOICE, ...box }: DrawnCall) {
  const [sound] = useState(() => steady(voices));
  return <Box {...box} call={call === undefined ? null : { ...NEW_CALL, ...call }} sound={sound} />;
}
