/**
 * The Crew tab — right-panel kind `crew` — the crew's one home (the owner,
 * 2026-09-29: "shouldn't we put the 'setup crew' screen from the zerops tab to
 * the 'crew' tab?"). It is offered for every Mate whose crew mode is on, crew
 * or not (`rightPanelKinds.ts`), so setting one up has a home: a Mate with no
 * crew has its empty state and *Set up a crew*; a crew is one column — its
 * goal and how it works, the composer, a row per crewmate, and what went into
 * the Mate's code — or, in its place, one of its views (`CrewSectionHost`).
 *
 * A tab kept open after crew mode went off says so; a feed not read yet draws
 * nothing.
 *
 * The crew is exactly as closed as its conversations (D6, `crewAccess`): a
 * viewer who may not run its logins reads it, and is offered nothing that
 * runs or changes it — the composer's place says why, with the one way out.
 *
 * A Mate nobody has signed in has no crew to set up yet: the tab shows the one
 * "no agent yet" screen its conversation shows, word for word — its face,
 * "Connect your AI provider" and the sign-in itself (`ZeropsMateEmptyState`).
 */
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import type {
  CrewAccess,
  CrewLock,
  CrewLoginLock,
} from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewAskRefused,
  crewAskUnavailable,
  crewLockWords,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, ScopedThreadRef, ZeropsAgentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import { ScrollArea } from "~/components/ui/scroll-area";
import { useServerConfigs, useThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewMeter, type CrewMeterRead } from "~/zerops/crew/useCrewMeter";
import { hasCrewSurface, useCrew, type CrewRead } from "~/zerops/crew/useCrew";
import { askMateThread } from "~/zerops/useAskMate";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import type { ArrivalOffer } from "~/zerops/mateArrival";

import { ZeropsMateEmptyState } from "../ZeropsMateEmptyState";
import { CrewSectionHost } from "./CrewSectionHost";
import { crewProposeWith, type CrewProposeWith } from "./CrewSetup.logic";
import { Text } from "~/components/ui/text";

/** The Crew tab beside one conversation. */
export function CrewPanel({
  threadRef,
  arrivalOffer,
  onSignIn,
}: {
  readonly threadRef: ScopedThreadRef;
  /** What HQ's entry offers the viewer, as the conversation beside it reads it. */
  readonly arrivalOffer: ArrivalOffer;
  /** The conversation's one sign-in dialog, opened on an agent. */
  readonly onSignIn: (agentId: ZeropsAgentId) => void;
}) {
  const { environmentId, threadId } = threadRef;
  const crew = useCrew(environmentId);
  const access = useCrewAccess(environmentId, crew.snapshot);
  // What the run costs: money only where the crew's logins are metered, else its plan's usage.
  const cost = useCrewMeter(environmentId, crew.snapshot);
  const whoLivesHere = useZeropsMate(environmentId);
  const navigate = useNavigate();
  const serverConfig = useServerConfigs().get(environmentId);
  const treeCwd = serverConfig?.cwd ?? null;
  // An ask for the Mate goes into this chat when it is a person chat, else the main one:
  // offered only where that chat is the viewer's to run.
  const askChat = askMateThread(
    useThreadShells().filter((thread) => thread.environmentId === environmentId),
    threadId,
  );
  const askLock = askChat === undefined ? null : access.login(askChat.modelSelection.instanceId);
  const write = useMateWrite(environmentId, askChat?.id ?? null);
  const signIn = useMateSignIn(
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.projectId : undefined,
  );
  if (whoLivesHere.kind === "mate" && mateSignInNeeded(signIn)) {
    return (
      <div className="h-full" data-crew-panel="no-agent">
        <ZeropsMateEmptyState
          environmentId={environmentId}
          mate={whoLivesHere.mate}
          offer={arrivalOffer}
          threadRef={threadRef}
        />
      </div>
    );
  }
  const mate =
    whoLivesHere.kind === "mate"
      ? {
          name: whoLivesHere.mate.name,
          tint: whoLivesHere.mate.tint,
          shape: whoLivesHere.mate.shape,
        }
      : undefined;
  const askMate = async (draft: string) => {
    const name = mate?.name ?? "The Mate";
    if (askLock !== null) return crewLockWords(askLock.ownership);
    if (askChat === undefined) return crewAskUnavailable(name);
    const receipt = write.send(draft, "default");
    if (receipt === undefined) return crewAskUnavailable(name);
    const result = await receipt;
    if (result._tag === "Failure") {
      const cause = squashAtomCommandFailure(result);
      return cause instanceof Error ? cause.message : crewAskRefused(name);
    }
    if (askChat.id !== threadId) {
      void navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, askChat.id)),
      });
    }
    return null;
  };
  return (
    <CrewPanelBody
      access={access}
      askLock={askLock}
      cost={cost}
      crew={crew}
      environmentId={environmentId}
      mate={mate}
      // Every draft for the Mate goes into the chat the tab is open beside
      // when it is a person chat, else the main one.
      onAskMate={askMate}
      onSignIn={(lock) => onSignIn(lock.agentId)}
      // A proposal runs on the agent of that same chat, for the viewer who may run it.
      proposeWith={crewProposeWith({
        serverRead: serverConfig !== undefined,
        modelSelection: askChat?.modelSelection,
        lock: askLock,
        mateName: mate?.name ?? "the Mate",
      })}
      treeCwd={treeCwd}
    />
  );
}

interface CrewPanelBodyProps {
  readonly environmentId: EnvironmentId;
  /** The crew as its feed reads it (`useCrew`). */
  readonly crew: CrewRead;
  /** The Mate who lives here, named wherever the crew's words name it. */
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId }
    | undefined;
  /** The Mate's tree, where the composer's `@` finds files; `null` while unread. */
  readonly treeCwd: string | null;
  /** Sends a confirmed request and answers with any refusal from the conversation. */
  readonly onAskMate: (draft: string) => Promise<string | null>;
  /** What this viewer may run or change on the crew (`useCrewAccess`). */
  readonly access: CrewAccess;
  /** The chat an ask for the Mate goes to is not this viewer's to run; `null` where it is. */
  readonly askLock: CrewLock | null;
  /** A closed crew's one way out: the viewer's own sign-in on its login's agent. */
  readonly onSignIn: (lock: CrewLoginLock) => void;
  /** Where the setup's *Let Fen suggest a crew* runs, or why it can't for this viewer. */
  readonly proposeWith: CrewProposeWith;
  /** What the crew's run costs (`useCrewMeter`). */
  readonly cost: CrewMeterRead;
}

/** The tab's column for the crew it is handed — what a harness draws too. */
export function CrewPanelBody({
  environmentId,
  crew,
  mate,
  treeCwd,
  onAskMate,
  access,
  askLock,
  onSignIn,
  proposeWith,
  cost,
}: CrewPanelBodyProps) {
  if (crew.status === null) return null;
  if (!hasCrewSurface(crew.status) || crew.snapshot === null) {
    return (
      <Text className="p-4" render={<p />} variant="description" data-crew-panel="off">
        {crewRefusalSentence("unavailable", null)}
      </Text>
    );
  }
  return (
    <CrewPanelFrame status={crew.status}>
      <CrewSectionHost
        access={access}
        askLock={askLock}
        cost={cost}
        current={crew.current}
        environmentId={environmentId}
        mate={mate}
        onAskMate={onAskMate}
        onSignIn={onSignIn}
        proposeWith={proposeWith}
        snapshot={crew.snapshot}
        treeCwd={treeCwd}
        view={crew.status === "applied" ? crew.view : null}
      />
    </CrewPanelFrame>
  );
}

/** The tab's scrolling column, the host in it — and a harness's view, drawn alone. */
export function CrewPanelFrame({
  status,
  children,
}: {
  readonly status: "none" | "applied";
  readonly children: ReactNode;
}) {
  return (
    <ScrollArea className="h-full">
      <div
        className="@container mx-auto flex min-h-full w-full max-w-3xl flex-col"
        data-crew-panel={status}
      >
        {children}
      </div>
    </ScrollArea>
  );
}
