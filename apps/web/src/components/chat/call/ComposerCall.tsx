/**
 * The call in a message box: the Mate's head beside Send that begins it, the lane over the box while
 * it runs, and the words it writes there. The box holds the call of its own conversation, and a call
 * ends as its conversation is left. Before a key stands, or while one is broken, the press opens the
 * card that says what is missing. Everything a call needs loads with this file, so the box draws it
 * only for a person who may call this Mate.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { ComposerThreadTarget } from "~/composerDraftStore";
import { mateTintStyle } from "~/components/zerops/mateTint";
import { YOUR_VOICE } from "~/components/voice/voicePlaces";
import { knowsTheCall, voicePayer, voiceTrouble } from "~/zerops/voice/voiceStanding";
import { DesignInSightContext, pageInSight } from "~/components/zerops/designs/panel/designInSight";
import { useProjectServices } from "~/zerops/accountData";
import { useViewerCalled } from "~/zerops/useZeropsMateOwners";
import { useKnownMate } from "~/zerops/useZeropsMates";
import { type CallPress, lineAtBox } from "~/zerops/voice/call/call.logic";
import { useCallConnector } from "~/zerops/voice/call/callConnector";
import { CallAtWork } from "~/zerops/voice/call/CallAtWork";
import { callBoxOf } from "~/zerops/voice/call/callBox";
import type { CallBox, CallConversation } from "~/zerops/voice/call/callHands";
import { CallPanelContext } from "./callPanel";
import {
  callAgain,
  dismissCall,
  standAtCall,
  startCall,
  useCallAt,
  useFinishingAt,
} from "~/zerops/voice/call/callSession";
import { type CallPanel, panelWhile } from "~/zerops/voice/call/callStand";
import { useCallLine } from "~/zerops/voice/call/useCallLine";
import {
  useMateBuildsCalls,
  useMayCall,
  useVoicePresses,
  useVoiceStanding,
} from "~/zerops/voice/useVoice";
import type { SpokenLanguage } from "~/zerops/voice/voice.logic";

import { CallEntry, CallLane } from "./CallParts";
import { tintLanded } from "./landedTint";
import { VoiceAtBox } from "./VoiceAtBox";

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
  const mayCall = useMayCall(environmentId);
  const builds = useMateBuildsCalls(environmentId);
  const at = useVoiceStanding(false);
  const { speak } = useVoicePresses();
  // Picked in the card, it is kept with the key or the first call, not before. It stands over the
  // language HQ had then: one said elsewhere since is the newer word.
  const [picked, setPicked] = useState<{
    readonly language: SpokenLanguage;
    readonly over: SpokenLanguage | null;
  } | null>(null);
  const said = at?.voice.language ?? null;
  const language = picked?.over === said ? picked.language : (at?.language ?? "en");
  const [open, setOpen] = useState(false);
  const openCard = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setPicked(null);
  }, []);
  const place = threadRef === null ? null : scopedThreadKey(threadRef);
  useEffect(() => () => openCard(false), [openCard, place]);
  const phone = useRef<HTMLSpanElement>(null);
  const mate = useKnownMate(environmentId);
  const { services } = useProjectServices(mate?.projectId);
  const personName = useViewerCalled();
  const navigate = useNavigate();
  const trouble = at === null ? undefined : voiceTrouble(at.standing);
  const ready =
    builds &&
    at !== null &&
    voicePayer(at.standing) !== null &&
    trouble === undefined &&
    knowsTheCall(at.voice);
  const panel = use(CallPanelContext);
  const line = useCallLine(environmentId, mate?.projectId, {
    language,
    mateName: mate?.name ?? "",
    personName,
    projectName: mate?.project ?? undefined,
    known: [mate?.name, mate?.project, ...box.names, ...(services ?? []).map(({ name }) => name)],
    shows: panel !== null,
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
  const panelRef = useRef<CallPanel | null>(panel);
  useLayoutEffect(() => {
    boxRef.current = box;
    panelRef.current = panel;
    return () => {
      panelRef.current = null;
    };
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
    return {
      serves,
      stand: {
        box,
        conversation: () => serves.current,
        panel: panelWhile(isHere, () => panelRef.current),
      },
    };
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
          void navigate({ to: YOUR_VOICE });
        };
      default:
        return callAgain;
    }
  };
  const call = (from: number) => {
    if (mate === undefined || threadRef === null) return;
    openCard(false);
    startCall({
      place: {
        threadRef,
        mateName: mate.name,
        tint: mate.tint,
        shape: mate.shape,
        projectName: mate.project ?? null,
      },
      connect,
      czech: language === "cs",
      ...stand,
      from,
    });
  };
  const callFromCard = () => {
    if (said !== language) speak(language);
    const stands = phone.current?.getBoundingClientRect();
    call(stands === undefined ? 0 : stands.left + stands.width / 2);
  };
  const lineBy = lineAtBox(here?.call ?? null, trouble !== undefined);
  const shown = (mayCall && box.open) || running;
  return (
    <>
      {box.entry !== null && shown && mate !== undefined && threadRef !== null
        ? createPortal(
            <span className="flex" ref={phone}>
              <CallEntry
                mateName={mate.name}
                tint={mate.tint}
                shape={mate.shape}
                thumb={box.thumb}
                held={running}
                onCall={(from, byKey) => {
                  keyed.current = byKey;
                  if (ready) call(from);
                  else openCard(!open);
                }}
              />
            </span>,
            box.entry,
          )
        : null}
      {mayCall && mate !== undefined && place !== null ? (
        <VoiceAtBox
          place={place}
          mateName={mate.name}
          chief={mate.chief === true}
          builds={builds}
          open={open && box.open && !running}
          onOpenChange={openCard}
          phone={phone}
          lane={lineBy === "standing" ? lane : null}
          language={language}
          onLanguage={(next) => setPicked({ language: next, over: said })}
          onCall={callFromCard}
          onSettings={() => void navigate({ to: YOUR_VOICE })}
        />
      ) : null}
      {atWork === null ? null : (
        <CallAtWork
          key={scopedThreadKey(atWork.place.threadRef)}
          session={atWork}
          begun={typeof target !== "string"}
          serves={serves}
          screen={screen}
        />
      )}
      {here === null || lineBy !== "call" || lane === null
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
              onShare={here.share}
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
