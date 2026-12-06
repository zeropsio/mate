/**
 * The Crew tab — right-panel kind `crew` — the home of a Mate's crews (the owner,
 * 2026-09-29: "shouldn't we put the 'setup crew' screen from the zerops tab to
 * the 'crew' tab?"). It is offered for every Mate whose crew mode is on, crew
 * or not (`rightPanelKinds.ts`), so setting one up has a home: the crew in
 * view and every crew not free stand in full, in the Mate's order, each with
 * its seats and its one main press; the other crews fold under them, one row
 * each (`crewTabFold`); New crew comes after — or, in place of the crews, one
 * crewmate (`CrewSectionHost`). The Mate's crews work one at a time.
 *
 * A tab kept open after crew mode went off says so; a feed not read yet draws
 * nothing.
 *
 * The crew is exactly as closed as its conversations (D6, `crewAccess`): a
 * viewer who may not run its logins reads it, and is offered nothing that
 * runs or changes it — the slot's place says why, with the one way out.
 *
 * A Mate nobody has signed in has no crew to set up yet: the tab shows the one
 * "no agent yet" screen its conversation shows, word for word — its face,
 * "Connect your AI provider" and the sign-in itself (`ZeropsMateEmptyState`).
 */
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import type { CrewAccess, CrewLoginLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewAskRefused,
  crewAskUnavailable,
  crewLockWords,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type {
  CrewSnapshot,
  Crewmate,
  EnvironmentId,
  ScopedThreadRef,
  ServerProvider,
  ZeropsAgentId,
} from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import { ScrollArea } from "~/components/ui/scroll-area";
import { useServerConfigs, useThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewTabFold, newCrewId } from "@t3tools/client-runtime/zerops/crew/crews";
import { CREW_WORDS, crewOpenTip } from "@t3tools/client-runtime/zerops/crew/phrases";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { CREW_NARROW_BELOW_PX, CrewNarrow } from "./crewNarrow";

import { Button } from "~/components/ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useCrewView } from "~/zerops/crew/crewTab";
import { useCrewAccessOf } from "~/zerops/crew/useCrewAccess";
import { useCrewMeterOf, type CrewMeterRead } from "~/zerops/crew/useCrewMeter";
import {
  hasCrewSurface,
  useCrewsOfMate,
  type CrewOfMate,
  type CrewRead,
} from "~/zerops/crew/useCrew";
import { askMateThread } from "~/zerops/useAskMate";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { useCrewReader } from "./useCrewReader";
import type { ArrivalOffer } from "~/zerops/mateArrival";

import { ZeropsMateEmptyState } from "../ZeropsMateEmptyState";
import { MateFace } from "../primitives";
import type { CrewSeatsReader } from "./CrewSeats";
import { crewCopiesStand } from "./CrewSeats.logic";
import { CrewSectionHost } from "./CrewSectionHost";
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
  const crews = useCrewsOfMate(environmentId);
  const accessOf = useCrewAccessOf(environmentId);
  // What a run costs: money only where the crew's logins are metered, else its plan's usage.
  const costOf = useCrewMeterOf(environmentId);
  const providers = useServerConfigs().get(environmentId)?.providers;
  const access = accessOf(crews[0]?.crew.snapshot ?? null);
  const whoLivesHere = useZeropsMate(environmentId);
  const navigate = useNavigate();
  const reader = useCrewReader();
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
    const receipt = write.send(draft);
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
      accessOf={accessOf}
      costOf={costOf}
      crews={crews}
      environmentId={environmentId}
      mate={mate}
      // Every draft for the Mate goes into the chat the tab is open beside
      // when it is a person chat, else the main one.
      onAskMate={askMate}
      onSignIn={(lock) => onSignIn(lock.agentId)}
      providers={providers}
      reader={reader}
    />
  );
}

interface CrewPanelBodyProps {
  readonly environmentId: EnvironmentId;
  /** The Mate's crews in their order, each as its feed reads it (`useCrewsOfMate`). */
  readonly crews: ReadonlyArray<CrewOfMate>;
  /** The Mate who lives here, named wherever the crew's words name it. */
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId }
    | undefined;
  /** The person, who reviews while no crewmate does; `null` while not signed in. */
  readonly reader: CrewSeatsReader | null;
  /** The Mate's coding agents; `undefined` while its config is not read. */
  readonly providers: ReadonlyArray<ServerProvider> | undefined;
  /** Sends a confirmed request and answers with any refusal from the conversation. */
  readonly onAskMate: (draft: string) => Promise<string | null>;
  /** What this viewer may run or change on a crew, by its snapshot (`useCrewAccessOf`). */
  readonly accessOf: (snapshot: CrewSnapshot | null) => CrewAccess;
  /** A closed crew's one way out: the viewer's own sign-in on its login's agent. */
  readonly onSignIn: (lock: CrewLoginLock) => void;
  /** What a crew's run costs, by its snapshot (`useCrewMeterOf`). */
  readonly costOf: (snapshot: CrewSnapshot | null) => CrewMeterRead;
  /** The tab as it opens: a crew just added, or one Remove crew asks about (a harness's states). */
  readonly opened?: { readonly draft?: string; readonly removing?: string };
}

/** The tab's column for the crews it is handed — what a harness draws too. */
export function CrewPanelBody({
  environmentId,
  crews,
  mate,
  reader,
  providers,
  onAskMate,
  accessOf,
  onSignIn,
  costOf,
  opened,
}: CrewPanelBodyProps) {
  const [asked, setView] = useCrewView(environmentId);
  // A crew New crew added, drawn under the others until its home lists it.
  const [draft, setDraft] = useState<string | null>(opened?.draft ?? null);
  // The crew Remove crew asks about, in place.
  const [removing, setRemoving] = useState<string | null>(opened?.removing ?? null);
  // The crew a folded row opened; `null`: the newest stands in view.
  const [inView, setInView] = useState<string | null>(null);
  const first = crews[0];
  if (first === undefined || first.crew.status === null) return null;
  if (!hasCrewSurface(first.crew.status) || first.crew.snapshot === null) {
    return (
      <Text className="p-4" render={<p />} variant="description" data-crew-panel="off">
        {crewRefusalSentence("unavailable", null)}
      </Text>
    );
  }
  const mateSnapshot = first.crew.snapshot;
  const ids = crews.map((row) => row.crewId);
  const drafted = draft !== null && !ids.includes(draft) ? draft : null;
  const several = crews.length + (drafted === null ? 0 : 1) > 1;
  // A crewmate shown in place of the crews is of the crew it names, else the Mate's first.
  const crewmateAsked = asked?.kind === "crewmate" ? asked : null;
  const viewed = crewmateAsked === null ? null : (crewmateAsked.crew ?? first.crewId);
  // Who sits in each crew: a crew's removal dims only those seated nowhere else.
  const seatedIn = new Map(
    crews.map((row) => [row.crewId, (row.crew.snapshot?.crewmates ?? []).map((c) => c.handle)]),
  );
  const elsewhereOf = (crewId: string) =>
    new Set([...seatedIn].flatMap(([id, handles]) => (id === crewId ? [] : handles)));
  const host = (crewId: string, crew: CrewRead) =>
    crew.snapshot === null ? null : (
      <CrewSectionHost
        access={accessOf(crew.snapshot)}
        cost={costOf(crew.snapshot)}
        crewId={crewId}
        current={crew.current}
        elsewhere={elsewhereOf(crewId)}
        environmentId={environmentId}
        key={crewId}
        mate={mate}
        naming={crewId === drafted}
        onAskMate={onAskMate}
        onGone={() => {
          if (crewId === draft) setDraft(null);
          setRemoving(null);
          setView(null);
        }}
        onRemoving={(asks) => setRemoving(asks ? crewId : null)}
        onSignIn={onSignIn}
        providers={providers}
        reader={reader}
        removing={removing === crewId}
        setView={setView}
        several={several}
        snapshot={crew.snapshot}
        tabView={viewed === crewId ? crewmateAsked : null}
        view={crew.status === "applied" ? crew.view : null}
      />
    );
  if (viewed !== null) {
    const row = crews.find((crew) => crew.crewId === viewed);
    return (
      <CrewPanelFrame status={first.crew.status}>
        {row !== undefined
          ? host(row.crewId, row.crew)
          : viewed === drafted
            ? host(drafted, unwritten(first.crew.snapshot, drafted))
            : null}
      </CrewPanelFrame>
    );
  }
  // New crew follows the last crew once every crew stands, for one who may change them.
  const offersNew =
    drafted === null &&
    removing === null &&
    accessOf(first.crew.snapshot).crew === null &&
    crews.every((row) => row.crew.status === "applied" && row.crew.snapshot?.crew != null);
  const fold = crewTabFold(
    [
      ...crews.map(({ crewId, crew }) => ({
        id: crewId,
        created: crew.status === "applied" && crew.snapshot?.crew != null,
        ready: crewCopiesStand(crew.snapshot?.crewmates ?? []),
        atWork: crewRunActive(crew.snapshot?.run ?? null),
        upNext: crew.snapshot?.upNext !== undefined,
      })),
      ...(drafted === null
        ? []
        : [{ id: drafted, created: false, ready: false, atWork: false, upNext: false }]),
    ],
    asked?.kind === "crew" ? asked.crew : inView,
  );
  return (
    <CrewPanelFrame status={first.crew.status}>
      <div className="flex flex-col gap-10 px-4 pt-5 pb-6 @lg:px-6">
        {fold.full.map((crewId) => {
          const row = crews.find((crew) => crew.crewId === crewId);
          return row !== undefined
            ? host(crewId, row.crew)
            : host(crewId, unwritten(mateSnapshot, crewId));
        })}
        {fold.folded.length === 0 ? null : (
          <div className="-mt-6 grid gap-1">
            {fold.folded.map((crewId) => {
              const snapshot = crews.find((crew) => crew.crewId === crewId)?.crew.snapshot;
              return snapshot?.crew == null ? null : (
                <CrewFold
                  crewmates={snapshot.crewmates}
                  key={crewId}
                  name={snapshot.crew.name}
                  onOpen={() => {
                    setView(null);
                    setInView(crewId);
                  }}
                />
              );
            })}
          </div>
        )}
        {offersNew ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  className="-mt-2 self-start"
                  onClick={() => {
                    const id = newCrewId(ids);
                    setDraft(id);
                    setInView(id);
                  }}
                  size="md"
                  variant="secondary"
                />
              }
            >
              <PlusIcon aria-hidden="true" />
              {CREW_WORDS.newCrew}
            </TooltipTrigger>
            <TooltipPopup>{CREW_WORDS.newCrewTip}</TooltipPopup>
          </Tooltip>
        ) : null}
      </div>
    </CrewPanelFrame>
  );
}

/** The order a folded crew's faces stand in, as its picture's groups do. */
const SEAT_ORDER: Readonly<Record<Crewmate["kind"], number>> = { lead: 0, writer: 1, reader: 2 };

/** A free crew folded under the one in view: its faces, its name, Free; pressed, it stands in view. */
function CrewFold({
  name,
  crewmates,
  onOpen,
}: {
  readonly name: string;
  readonly crewmates: ReadonlyArray<Crewmate>;
  readonly onOpen: () => void;
}) {
  const faces = crewmates.toSorted((a, b) => SEAT_ORDER[a.kind] - SEAT_ORDER[b.kind]);
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button className="-mx-3.75" onClick={onOpen} size="lg" variant="ghost" />}
      >
        <span aria-hidden="true" className="me-1 flex w-17 shrink-0 items-center">
          {faces.map((crewmate, index) => (
            <span className={index === 0 ? "relative" : "relative -ms-1"} key={crewmate.handle}>
              <MateFace size={20} state="idle" tint={crewmate.tint} />
            </span>
          ))}
        </span>
        <Text className="min-w-0 flex-1 text-start" render={<span />} truncate variant="heading">
          {name}
        </Text>
        <Text render={<span />} variant="remark">
          {CREW_WORDS.free}
        </Text>
        <ChevronDownIcon aria-hidden="true" className="ms-1 size-4" />
      </TooltipTrigger>
      <TooltipPopup>{crewOpenTip(name)}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * A crew New crew added, before anything of it is written: nobody sits and it has done nothing; the
 * Mate's places are the Mate's, as any crew of it reads them. Its feed takes over once its home is
 * written and the Mate's crews list it.
 */
function unwritten(snapshot: CrewSnapshot, crewId: string): CrewRead {
  const { starting: _starting, upNext: _upNext, ...mate } = snapshot;
  return {
    status: "none",
    snapshot: {
      ...mate,
      crewId,
      status: "none",
      crew: null,
      crewmates: [],
      board: { tasks: [] },
      run: null,
      attention: [],
      landedNotDelivered: 0,
      lastError: null,
    },
    view: null,
    current: true,
  };
}

/** The tab's scrolling column, the host in it — and a harness's view, drawn alone. */
export function CrewPanelFrame({
  status,
  children,
}: {
  readonly status: "none" | "applied";
  readonly children: ReactNode;
}) {
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const narrow = useNarrowerThan(frame, CREW_NARROW_BELOW_PX);
  return (
    <ScrollArea className="h-full">
      <div
        className="@container mx-auto flex min-h-full w-full max-w-3xl flex-col"
        data-crew-narrow={narrow ? "" : undefined}
        data-crew-panel={status}
        ref={setFrame}
      >
        <CrewNarrow value={narrow}>{children}</CrewNarrow>
      </div>
    </ScrollArea>
  );
}

/** Whether `element` is narrower than `px`, kept as it resizes; re-renders only when that flips. */
function useNarrowerThan(element: HTMLElement | null, px: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    if (element === null) return;
    const measure = () => setNarrow(element.clientWidth < px);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, px]);
  return narrow;
}
