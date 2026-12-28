/**
 * A call drawn on its message box with no Mate behind it, for the design: one state held still, or
 * the real call over recorded voices, to press through.
 */
import { type ReactNode, useEffect, useRef, useState } from "react";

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
type DrawnMate = Pick<Parameters<typeof CallEntry>[0], "mateName" | "tint" | "shape">;
export const NOVA: DrawnMate = { mateName: "Nova", tint: "sky", shape: "pick" };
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
  readonly call: Call | null;
  readonly sound: Parameters<typeof CallLane>[0]["sound"];
  readonly from?: number | null;
  readonly onCall?: (from: number) => void;
  readonly onMute?: (muted: boolean) => void;
  readonly onEnd?: () => void;
  readonly onPress?: () => void;
  readonly mate?: DrawnMate;
  /** The conversation above what the call sent. */
  readonly above?: ReactNode;
  /** A line over the box, where the call's own lane stands. */
  readonly line?: ReactNode;
  /** The phone as the row holds it; none leaves it out. */
  readonly entryAs?: (entry: ReactNode) => ReactNode;
}

/** The conversation's foot: what the call sent, the lane and the message box under it. */
export function DrawnBox({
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
  mate = NOVA,
  above,
  line,
  entryAs = (entry) => entry,
}: BoxProps) {
  const running = call !== null && call.link !== "ended";
  const fieldRef = useRef<HTMLParagraphElement>(null);
  const tintRef = useRef<HTMLDivElement>(null);
  const written = call?.message?.phase === "written" ? call.message.text : null;
  useEffect(() => {
    if (written !== null && fieldRef.current !== null && tintRef.current !== null)
      tintLanded(fieldRef.current, tintRef.current, written, 0);
  }, [written]);
  const entry = entryAs(<CallEntry {...mate} thumb={folded} held={running} onCall={onCall} />);
  return (
    <div className="flex min-h-96 w-full max-w-3xl flex-col justify-end">
      <div className={`flex flex-col gap-4 px-1 ${call === null ? "pb-5" : "pb-1"}`}>
        {above}
        {sent.map((text) => (
          <FromCall key={text} words={text} />
        ))}
      </div>
      <div className="relative" data-footer-composer="">
        {call === null ? (
          line
        ) : (
          <CallLane
            {...mate}
            call={call}
            sound={sound}
            from={from}
            onMute={onMute}
            onShare={ignore}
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
                style={mateTintStyle(mate.tint)}
              />
              {folded ? (
                <ComposerFoldedPromptRow
                  words={words}
                  placeholder={`Ask ${mate.mateName} anything…`}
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
                    className={`min-h-24 whitespace-pre-line px-4 pt-4 text-body leading-relaxed ${words === "" ? "text-placeholder" : "text-foreground"}`}
                  >
                    {words || `Ask ${mate.mateName} anything…`}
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
    <DrawnBox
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
  return (
    <DrawnBox {...box} call={call === undefined ? null : { ...NEW_CALL, ...call }} sound={sound} />
  );
}
