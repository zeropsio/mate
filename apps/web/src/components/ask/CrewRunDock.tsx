/**
 * The crew's current run above the composer (`crewRunDock`): the conversation's watch offers it to
 * dock while something of it waits on the reader and its card is out of view, and takes it back
 * once its card is in view or nothing waits; the composer draws it by its own order of what stands
 * there (`composerAsk`). Drawn compact as every ask there is (`AskCard`): the face of the crewmate
 * it is about, what waits in the header's words, how long, the card's one press, and "Show in
 * conversation" where the card stands in this conversation.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { type ReactNode, useEffect } from "react";

import { useCrew } from "~/zerops/crew/useCrew";
import { usePanelDraws } from "../chat/conversationWatch";
import type { MessagesTimelineRow } from "../chat/MessagesTimeline.logic";
import { MateFace } from "../zerops/primitives";
import { AskCard } from "./AskCard";
import { dockAsk, showAskInConversation, undockAsk, useAskCardOnScreen } from "./askReveal";
import { Press, useCrewRunNow } from "./CrewRunCard";
import type { CrewRunPress } from "./crewRunCard.logic";
import {
  type CrewRunDock,
  crewCardIn,
  crewRunCardId,
  crewRunCardKey,
  crewRunDock,
} from "./crewRunDock.logic";

interface CrewRunWatchProps {
  /** The Mate's conversation on screen; `null` for none. */
  readonly threadRef: ScopedThreadRef | null;
  /** The reader only reads along. */
  readonly watching: boolean;
  /** The conversation is a crewmate's chat. */
  readonly crewChat: boolean;
}

/** The dock's view: props only. */
export function CrewRunDockView({
  dock,
  press,
  onPress,
  onShowInConversation,
}: {
  readonly dock: CrewRunDock;
  readonly press: CrewRunPress | null;
  readonly onPress: (press: CrewRunPress, from: HTMLElement) => void;
  /** Absent where the run's card does not stand in this conversation. */
  readonly onShowInConversation: (() => void) | undefined;
}) {
  return (
    <AskCard
      askId={dock.askId}
      density="compact"
      face={
        dock.face === null ? undefined : <MateFace size={24} state="needs" tint={dock.face.tint} />
      }
      footer={press === null ? null : <Press onPress={onPress} press={press} />}
      kind="crew"
      note={dock.waited === null ? undefined : `Waiting ${dock.waited}`}
      onShowInConversation={onShowInConversation}
      state="waiting"
      title={dock.words}
      where={null}
    />
  );
}

/** The run read as the header reads it, and whether it docks here. */
function useCrewRunDock({
  threadRef,
  watching,
  crewChat,
}: CrewRunWatchProps & { readonly threadRef: ScopedThreadRef }) {
  const run = useCrewRunNow({
    environmentId: threadRef.environmentId,
    threadRef,
    opensTab: usePanelDraws({ kind: "crew" }),
  });
  const { snapshot } = useCrew(threadRef.environmentId);
  const cardOnScreen = useAskCardOnScreen(crewRunCardId(crewRunCardKey(snapshot)));
  const dock = crewRunDock({
    card: run.card,
    crew: snapshot,
    conversationId: threadRef.threadId,
    cardOnScreen,
    watching,
    crewChat,
  });
  return { run, dock };
}

/** The run as it stands above the composer, with its press wired and its dialog mounted. */
function CrewRunDocked(props: CrewRunWatchProps & { readonly threadRef: ScopedThreadRef }) {
  const { run, dock } = useCrewRunDock(props);
  if (dock === null) return null;
  const { card } = dock;
  return (
    <>
      <CrewRunDockView
        dock={dock}
        onPress={run.onPress}
        onShowInConversation={
          card === null
            ? undefined
            : () =>
                showAskInConversation({
                  askId: dock.askId,
                  holds: (row: MessagesTimelineRow) =>
                    row.kind === "message" &&
                    row.message.role === "assistant" &&
                    crewCardIn(row.message.text, card),
                })
        }
        press={run.card?.press ?? null}
      />
      {run.dialog}
    </>
  );
}

/**
 * The conversation's watch over its Mate's crew run: offers it to dock while it waits on the
 * reader out of view, takes it back otherwise. Draws nothing itself.
 */
export function CrewRunWatch({ threadRef, ...rest }: CrewRunWatchProps): ReactNode {
  if (threadRef === null) return null;
  return <Watch threadRef={threadRef} {...rest} />;
}

function Watch({
  threadRef,
  watching,
  crewChat,
}: CrewRunWatchProps & { readonly threadRef: ScopedThreadRef }) {
  const { dock } = useCrewRunDock({ threadRef, watching, crewChat });
  const threadKey = scopedThreadKey(threadRef);
  const askId = dock?.askId ?? null;
  useEffect(() => {
    if (askId === null) return;
    dockAsk(threadKey, {
      askId,
      render: () => (
        <CrewRunDocked crewChat={crewChat} key={askId} threadRef={threadRef} watching={watching} />
      ),
    });
    return () => undockAsk(threadKey, askId);
  }, [askId, crewChat, threadKey, threadRef, watching]);
  return null;
}
