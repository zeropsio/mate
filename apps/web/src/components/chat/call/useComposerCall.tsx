/**
 * The call in a message box: the Mate's head beside Send that begins it, the lane over the box while
 * it runs, and the words it writes there. The box holds the call of its own conversation, and a call
 * ends as its conversation is left.
 */
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";

import type { ComposerThreadTarget } from "~/composerDraftStore";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { useAccountOrgId, useProjectServices } from "~/zerops/accountData";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import type { CallPress } from "~/zerops/voice/call/call.logic";
import { useCallConnector } from "~/zerops/voice/call/callConnector";
import { CallAtWork } from "~/zerops/voice/call/CallAtWork";
import { callBoxOf } from "~/zerops/voice/call/callBox";
import type { CallConversation } from "~/zerops/voice/call/callHands";
import {
  callAgain,
  dismissCall,
  standAtCall,
  startCall,
  useCallAt,
  useFinishingAt,
} from "~/zerops/voice/call/callSession";
import { useCallLine } from "~/zerops/voice/call/useCallLine";
import { useVoiceState } from "~/zerops/voice/useMateVoice";

import { CallEntry, CallLane } from "./CallParts";
import { tintLanded } from "./landedTint";

export interface ComposerCall {
  /** The press that begins a call; nothing where this person may not call this Mate. */
  readonly entry: (thumb: boolean) => ReactNode;
  /** The lane, drawn in its own room over the box. */
  readonly lane: ReactNode;
  /** The tint on what the call just wrote, inside the box's main surface. */
  readonly landed: ReactNode;
}

export function useComposerCall(box: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly target: ComposerThreadTarget;
  /** The field takes words now. */
  readonly open: boolean;
  readonly lane: HTMLElement | null;
  /** Who else may be named on the call: the crew and the project's other Mates. */
  readonly names: ReadonlyArray<string>;
  /** The call wrote its message: the phone's folded box shows it whole, and folds as it went. */
  readonly onWritten: () => void;
  readonly onSent: () => void;
  /** The box's own Stop; false: nothing was stopped. */
  readonly onStop: () => Promise<boolean>;
}): ComposerCall {
  const { environmentId, threadRef, lane } = box;
  const voice = useVoiceState(environmentId);
  const mate = useKnownMate(environmentId);
  const { services } = useProjectServices(mate?.projectId);
  const nameOf = usePersonNames(useAccountOrgId() ?? undefined);
  const settings = useMateSettingsLocation(mate?.groupId, mate?.projectId);
  const navigate = useNavigate();
  const conversation = useRef<CallConversation | null>(null);
  const key = voice?.key?.mine === true ? voice.key : null;
  const line = useCallLine(
    environmentId,
    {
      mateName: mate?.name ?? "",
      personName: key?.addedBy === undefined ? undefined : nameOf(key.addedBy),
      projectName: mate?.project ?? undefined,
      known: [mate?.name, mate?.project, ...box.names, ...(services ?? []).map(({ name }) => name)],
    },
    conversation,
  );
  const connect = useCallConnector((state) => state.connect) ?? line;
  const here = useCallAt(threadRef);
  const link = here?.call.link ?? null;
  const message = here?.call.message ?? null;
  const running = link !== null && link !== "ended";
  const finishing = useFinishingAt(threadRef);
  const atWork = running ? here : finishing;

  const boxRef = useRef(box);
  useLayoutEffect(() => {
    boxRef.current = box;
  });

  // The Mate stands on this box: with its conversation left, there is nowhere to see it.
  const threadId = threadRef?.threadId;
  const { target } = box;
  const stand = useMemo(
    () => ({
      box: callBoxOf(target, () => boxRef.current.onStop()),
      conversation: () => conversation.current,
    }),
    [target],
  );
  useEffect(() => {
    if (threadId !== undefined) return standAtCall({ environmentId, threadId }, stand);
  }, [environmentId, stand, threadId]);

  const tintRef = useRef<HTMLDivElement>(null);
  const written = message?.phase === "written" || message?.phase === "left" ? message.text : null;
  const sent = message?.phase === "sent";
  useEffect(() => {
    if (written === null) return;
    boxRef.current.onWritten();
    // The editor draws its new words on the next frame.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const layer = tintRef.current;
        const field = layer
          ?.closest("[data-chat-composer-main-surface]")
          ?.querySelector<HTMLElement>('[contenteditable="true"]');
        if (layer && field) tintLanded(field, layer, written, 0);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [written]);
  useEffect(() => {
    if (sent) boxRef.current.onSent();
  }, [sent]);

  // Begun or ended from the keyboard, the focus stays on the call's own press.
  const keyed = useRef(false);
  const was = useRef(running);
  useEffect(() => {
    if (was.current === running) return;
    was.current = running;
    if (!keyed.current) return;
    const footer = lane?.closest("[data-footer-composer]");
    footer?.querySelector<HTMLElement>(running ? "[data-call-end]" : "[data-call-entry]")?.focus();
    if (!running) keyed.current = false;
  }, [lane, running]);

  const pressOf = (press: CallPress): (() => void) | null => {
    switch (press) {
      case "let-speak":
        return here?.letSpeak ?? null;
      case "settings":
        return settings === null
          ? null
          : () => {
              dismissCall();
              void navigate({ ...settings, search: { ...settings.search, sub: "voice" as const } });
            };
      default:
        return callAgain;
    }
  };
  return {
    entry: (thumb) =>
      key !== null && mate !== undefined && threadRef !== null && (box.open || running) ? (
        <CallEntry
          mateName={mate.name}
          tint={mate.tint}
          shape={mate.shape}
          thumb={thumb}
          held={running}
          onCall={(from, byKey) => {
            keyed.current = byKey;
            conversation.current = null;
            startCall({
              place: {
                threadRef,
                mateName: mate.name,
                tint: mate.tint,
                shape: mate.shape,
                projectName: mate.project ?? null,
              },
              connect,
              czech: key.language === "cs",
              ...stand,
              from,
            });
          }}
        />
      ) : null,
    lane: (
      <>
        {atWork === null ? null : (
          <CallAtWork session={atWork} begun={typeof target !== "string"} serves={conversation} />
        )}
        {here === null || lane === null
          ? null
          : createPortal(
              <CallLane
                key={here.place.mateName}
                call={here.call}
                sound={here}
                mateName={here.place.mateName}
                tint={here.place.tint}
                shape={here.place.shape}
                from={here.from}
                onMute={here.mute}
                onEnd={here.end}
                pressOf={pressOf}
              />,
              lane,
            )}
      </>
    ),
    landed:
      here === null ? null : (
        <div
          ref={tintRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={mateTintStyle(here.place.tint)}
        />
      ),
  };
}
