/**
 * The call in a message box: the Mate's head beside Send that begins it, the lane over the box while
 * it runs, and the words it writes there. The box holds the call of its own conversation, and a call
 * ends as its conversation is left. Everything a call needs loads with this file, so the box draws
 * it only for a person whose own key the Mate holds.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { ComposerThreadTarget } from "~/composerDraftStore";
import { mateVoiceDoor } from "~/components/settingsNext/mates/mates.logic";
import { MateVoiceDialog } from "~/components/settingsNext/mates/MateVoiceDialog";
import { MateVoicePage } from "~/components/settingsNext/mates/MateVoicePage";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { DesignInSightContext, pageInSight } from "~/components/zerops/designs/panel/designInSight";
import { useAccountOrgId, useProjectServices } from "~/zerops/accountData";
import { usePersonNames } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import type { CallPress } from "~/zerops/voice/call/call.logic";
import { useCallConnector } from "~/zerops/voice/call/callConnector";
import { CallAtWork } from "~/zerops/voice/call/CallAtWork";
import { callBoxOf } from "~/zerops/voice/call/callBox";
import type { CallBox, CallConversation } from "~/zerops/voice/call/callHands";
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

export interface ComposerCallProps {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly target: ComposerThreadTarget;
  /** The field takes words now. */
  readonly open: boolean;
  /** The room over the box, where the lane is drawn. */
  readonly lane: HTMLElement | null;
  /** The place beside Send, where the press that begins a call is drawn. */
  readonly entry: HTMLElement | null;
  /** The phone's folded row: a finger's size. */
  readonly thumb: boolean;
  /** Who else may be named on the call: the crew and the project's other Mates. */
  readonly names: ReadonlyArray<string>;
  /** It holds a task for the Board now, not a message to the Mate. */
  readonly taken: boolean;
  /** The call wrote its message: the phone's folded box shows it whole, and folds as it went. */
  readonly onWritten: () => void;
  readonly onSent: () => void;
  /** The box's own Stop; false: nothing was stopped. */
  readonly onStop: () => Promise<boolean>;
  /** The question's own answer, as a press on it gives; false: it was not taken. */
  readonly onAnswer: CallBox["answer"];
}

/** Drawn inside the box's main surface: the tint on what the call just wrote lies over it. */
export function ComposerCall(box: ComposerCallProps) {
  const { environmentId, threadRef, lane } = box;
  const voice = useVoiceState(environmentId);
  const mate = useKnownMate(environmentId);
  const { services } = useProjectServices(mate?.projectId);
  const orgId = useAccountOrgId();
  const nameOf = usePersonNames(orgId ?? undefined);
  const voiceDoor = mateVoiceDoor(useMateSettingsLocation(mate?.groupId, mate?.projectId));
  const [voiceHere, setVoiceHere] = useState(false);
  const navigate = useNavigate();
  const key = voice?.key?.mine === true ? voice.key : null;
  const line = useCallLine(environmentId, {
    mateName: mate?.name ?? "",
    personName: key?.addedBy === undefined ? undefined : nameOf(key.addedBy),
    projectName: mate?.project ?? undefined,
    known: [mate?.name, mate?.project, ...box.names, ...(services ?? []).map(({ name }) => name)],
  });
  const connect = useCallConnector((state) => state.connect) ?? line;
  const here = useCallAt(threadRef);
  // The design in sight beside the conversation, with its page in view read when asked.
  const design = use(DesignInSightContext);
  const screen = useCallback(
    () =>
      design === null || threadRef === null
        ? null
        : { design: design.name, page: pageInSight(threadRef, design)?.title ?? null },
    [design, threadRef],
  );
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
  const { serves, stand } = useMemo(() => {
    const serves: { current: CallConversation | null } = { current: null };
    // The box may be another conversation's by the time the call reaches for it.
    const isHere = () => boxRef.current.target === target;
    const box = callBoxOf(target, environmentId, threadId, {
      taken: () => isHere() && boxRef.current.taken,
      stop: async () => isHere() && (await boxRef.current.onStop()),
      answer: async (question, value) =>
        isHere() && (await boxRef.current.onAnswer(question, value)),
    });
    return { serves, stand: { box, conversation: () => serves.current } };
  }, [environmentId, target, threadId]);
  useEffect(() => {
    if (threadId !== undefined) return standAtCall({ environmentId, threadId }, stand);
  }, [environmentId, stand, threadId]);

  const tintRef = useRef<HTMLDivElement>(null);
  const written = message?.phase === "written" ? message.text : null;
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
        return () => {
          dismissCall();
          if (voiceDoor.kind === "page") void navigate(voiceDoor.page);
          else setVoiceHere(true);
        };
      default:
        return callAgain;
    }
  };
  return (
    <>
      {mate?.projectId === undefined ? null : (
        <MateVoiceDialog mateName={mate.name} onOpenChange={setVoiceHere} open={voiceHere}>
          <MateVoicePage
            environmentId={environmentId}
            mateName={mate.name}
            orgId={orgId}
            projectId={mate.projectId}
            writable
          />
        </MateVoiceDialog>
      )}
      {box.entry !== null &&
      key !== null &&
      mate !== undefined &&
      threadRef !== null &&
      (box.open || running)
        ? createPortal(
            <CallEntry
              mateName={mate.name}
              tint={mate.tint}
              shape={mate.shape}
              thumb={box.thumb}
              held={running}
              onCall={(from, byKey) => {
                keyed.current = byKey;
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
            />,
            box.entry,
          )
        : null}
      {atWork === null ? null : (
        <CallAtWork
          key={scopedThreadKey(atWork.place.threadRef)}
          session={atWork}
          begun={typeof target !== "string"}
          serves={serves}
          screen={screen}
        />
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
      {here === null ? null : (
        <div
          ref={tintRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={mateTintStyle(here.place.tint)}
        />
      )}
    </>
  );
}
