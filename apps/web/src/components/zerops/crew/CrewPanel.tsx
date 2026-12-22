/**
 * The Crew tab — right-panel kind `crew` — the home of a Mate's crews (the owner,
 * 2026-09-29: "shouldn't we put the 'setup crew' screen from the zerops tab to
 * the 'crew' tab?"). It is offered for every Mate whose crew mode is on, crew
 * or not (`rightPanelKinds.ts`), so setting one up has a home: one card per
 * crew in the order they were made, nothing folded and nothing moving when one
 * is pressed, then New crew — or, in place of the crews, one crewmate
 * (`CrewSectionHost`). A new crew is the page's own card until Create crew
 * writes it. The Mate's crews work one at a time.
 *
 * A tab kept open after crew mode went off says so; a feed not read yet draws
 * nothing.
 *
 * The crew is exactly as closed as its conversations (D6, `crewAccess`): a
 * viewer who may not run its logins reads it, and is offered nothing that
 * runs or changes it — each card's line says why, with the one way out.
 *
 * A Mate nobody has signed in has no crew to set up yet: the tab shows the one
 * "no agent yet" screen its conversation shows, word for word — its face,
 * "Connect your AI provider" and the sign-in itself (`ZeropsMateEmptyState`).
 */
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import { mateSignInNeeded } from "@t3tools/client-runtime/zerops/mateSignIn";
import { useMateSignIn } from "~/zerops/useMateSignIn";
import type { CrewAccess, CrewLoginLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewAskUnavailable,
  crewLockWords,
  crewRefusalSentence,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { crewHeldAfter, type CrewCardMode } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import type {
  CrewSnapshot,
  EnvironmentId,
  ScopedThreadRef,
  ServerProvider,
  ZeropsAgentId,
} from "@t3tools/contracts";
import {
  MATE_SHAPE_OF_TINT,
  MATE_TINT_IDS,
  type MateShapeId,
  type MateTintId,
} from "@t3tools/shared/brand";
import { mateCrewLines } from "@t3tools/client-runtime/data/projections/mate";
import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import type { CrewDefinition } from "@t3tools/shared/crewHome";
import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";

import { ScrollArea } from "~/components/ui/scroll-area";
import { useMateSettingsLocation } from "~/components/settingsNext/mates/useMateSettingsLocation";
import { useMateMakesCrews } from "~/zerops/crew/useMateMakesCrews";
import { useServerConfigs, useThreadShells } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";
import {
  CREW_WORDS,
  crewUpdateMatePress,
  crewUpdateToMake,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { useState } from "react";

import { Button } from "~/components/ui/button";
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
import type { ArrivalOffer } from "~/zerops/mateArrival";

import { ZeropsMateEmptyState } from "../ZeropsMateEmptyState";
import { crewDevHosts } from "./CrewEditors.logic";
import { CrewNow, type CrewNowCrew } from "./CrewNow";
import { CrewSectionHost } from "./CrewSectionHost";
import { useCrewCardRuns } from "./crewPulseReads";
import { useCrewReviewer } from "./useCrewReader";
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
  // The Mate names a new crew; an older one is updated first, where its update stands.
  const makesCrews = useMateMakesCrews(environmentId);
  const mateSettings = useMateSettingsLocation(
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.groupId : null,
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.projectId : null,
  );
  const reader = useCrewReviewer(
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.projectId : undefined,
  );
  // An ask for the Mate goes into this chat when it is a person chat, else the main one:
  // offered only where that chat is the viewer's to run.
  const askChat = askMateThread(
    useThreadShells().filter((thread) => thread.environmentId === environmentId),
    threadId,
  );
  const askLock = askChat === undefined ? null : access.login(askChat.modelSelection.instanceId);
  const write = useMateWrite(
    environmentId,
    askChat?.id ?? null,
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.name : "The Mate",
  );
  const signIn = useMateSignIn(
    whoLivesHere.kind === "mate" ? whoLivesHere.mate.projectId : undefined,
  );
  const now = useCrewNow(
    environmentId,
    crews,
    whoLivesHere.kind === "mate" ? whoLivesHere.mate : null,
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
    // The ask is the conversation's write act; this section says its end in its own line.
    return new Promise<string | null>((resolve) => {
      const pressed = write.send(
        draft,
        () => {
          if (askChat.id !== threadId) {
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(scopeThreadRef(environmentId, askChat.id)),
            });
          }
          resolve(null);
        },
        "ask",
        resolve,
      );
      if (!pressed) resolve(crewAskUnavailable(name));
    });
  };
  return (
    <CrewPanelBody
      accessOf={accessOf}
      costOf={costOf}
      crews={crews}
      environmentId={environmentId}
      makesCrews={makesCrews}
      mate={mate}
      onUpdateMate={mateSettings === null ? null : () => void navigate(mateSettings)}
      // Every draft for the Mate goes into the chat the tab is open beside
      // when it is a person chat, else the main one.
      onAskMate={askMate}
      onSignIn={(lock) => onSignIn(lock.agentId)}
      now={now}
      providers={providers}
      reader={reader}
    />
  );
}

/**
 * What each crew with a pulse does now: its line as HQ's word of the Mate says it, the overview's
 * (`mateCrewLines`, a wait on a colleague's Mate naming its person), and its pieces under way as
 * the crews card lists them (`useCrewCardRuns`).
 */
function useCrewNow(
  environmentId: EnvironmentId,
  crews: ReadonlyArray<CrewOfMate>,
  mate: { readonly name: string; readonly projectId?: string | undefined } | null,
): ReadonlyArray<CrewNowCrew> {
  const runs = useCrewCardRuns(environmentId, mate?.name ?? MATE_WORD);
  const orgId = useAccountOrgId();
  const projectId = mate?.projectId;
  const lines = useProjection(
    mateCrewLines,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NO_CREW_LINES,
  );
  return lines.flatMap((line) => {
    const snapshot = crews.find((row) => row.crewId === line.crewId)?.crew.snapshot ?? null;
    return [
      {
        crewId: line.crewId,
        line,
        run: runs[line.crewId],
        seats: (snapshot?.crewmates ?? []).map((crewmate) => {
          const tint = MATE_TINT_IDS.find((id) => id === crewmate.tint) ?? MATE_TINT_IDS[0];
          return {
            handle: crewmate.handle,
            name: crewmate.displayName,
            tint,
            shape: MATE_SHAPE_OF_TINT[tint],
          };
        }),
      },
    ];
  });
}

const NO_CREW_LINES = Atom.make<ReadonlyArray<CrewPulseLine>>([]);

/** The page's key for a new crew before the Mate names it: never a crew id, so never sent as one. */
const NEW_CREW = "new crew";

interface CrewPanelBodyProps {
  readonly environmentId: EnvironmentId;
  /** The Mate's crews in their order, each as its feed reads it (`useCrewsOfMate`). */
  readonly crews: ReadonlyArray<CrewOfMate>;
  /** The Mate who lives here, named wherever the crew's words name it. */
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId }
    | undefined;
  /** The person, who reviews while no crewmate does; `null` while not signed in. */
  readonly reader: CrewLineUpReader | null;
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
  /** The Mate names a new crew; an older one offers its update in New crew's place. */
  readonly makesCrews: boolean;
  /** Opens where the Mate is updated; `null` where that place is not known yet. */
  readonly onUpdateMate: (() => void) | null;
  /** What each crew with a pulse does now, standing over the crews' cards (`CrewNow`). */
  readonly now?: ReadonlyArray<CrewNowCrew> | undefined;
  /** The page as it opens: a crew edited or asked to be removed, a new crew held (a harness's states). */
  readonly opened?: {
    readonly editing?: string;
    readonly removing?: string;
    readonly draft?: CrewDraft;
  };
}

/**
 * A new crew the page holds; nothing of it is written yet. `id` keys it on the page: the first
 * crew's feed id for a Mate with none, else `NEW_CREW`, until Create crew answers the id the Mate
 * picked.
 */
export interface CrewDraft {
  readonly id: string;
  /** `null` until something is seated or named. */
  readonly definition: CrewDefinition | null;
}

/** The page's own state of a standing crew's card. */
type CardMode = Exclude<CrewCardMode, "new">;

/**
 * The tab's column for the crews it is handed — what a harness draws too: one card per crew in the
 * order they were made, then New crew; or, in place of the crews, one crewmate.
 */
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
  makesCrews,
  onUpdateMate,
  opened,
  now = [],
}: CrewPanelBodyProps) {
  const [asked, setView] = useCrewView(environmentId);
  // The one card being edited or asked to be removed: a crew's id and what is asked of it.
  const [moded, setModed] = useState<{ readonly crewId: string; readonly mode: CardMode } | null>(
    opened?.removing !== undefined
      ? { crewId: opened.removing, mode: "removing" }
      : opened?.editing !== undefined
        ? { crewId: opened.editing, mode: "editing" }
        : null,
  );
  // A new crew New crew added: the page's own until Create crew writes it and the Mate applies it.
  const [held, setDraft] = useState<CrewDraft | null>(opened?.draft ?? null);
  const first = crews[0];
  if (first === undefined || first.crew.status === null) return null;
  if (!hasCrewSurface(first.crew.status) || first.crew.snapshot === null) {
    return (
      <Text className="p-4" render={<p />} variant="description" data-crew-panel="off">
        {crewRefusalSentence("unavailable", null)}
      </Text>
    );
  }
  const ids = crews.map((row) => row.crewId);
  const created = (row: CrewOfMate) => row.crew.status === "applied" && row.crew.view !== null;
  // A new crew the page held is spent once the Mate made it: removing that crew later leaves none.
  const draft = crewHeldAfter(held, new Set(crews.filter(created).map((row) => row.crewId)));
  if (draft !== held) setDraft(draft);
  // A Mate with no crew writes its first under the id its one feed names; another, the next free.
  const firstFree = crews.length === 1 && !created(first);
  // The draft stands as a card of its own until the Mate lists it; the first crew's is that crew's.
  const drafted = draft !== null && !ids.includes(draft.id) ? draft : null;
  const several = crews.length + (drafted === null ? 0 : 1) > 1;
  const devHosts = crewDevHosts(first.crew.snapshot);
  // A crewmate shown in place of the crews is of the crew it names, else the Mate's first.
  const crewmateAsked = asked?.kind === "crewmate" ? asked : null;
  const viewed = crewmateAsked === null ? null : (crewmateAsked.crew ?? first.crewId);
  const standing = crews.find(created)?.crewId ?? null;
  // The crew a task's ask that names none is for: the one at work, else the first.
  const atWork =
    crews.find((row) => crewRunActive(row.crew.snapshot?.run ?? null))?.crewId ?? first.crewId;
  const heldOf = (crewId: string) =>
    draft?.id === crewId
      ? {
          definition: draft.definition,
          onChange: (definition: CrewDefinition) => setDraft({ id: crewId, definition }),
          onCreated: (made: string) => setDraft({ id: made, definition: draft.definition }),
        }
      : null;
  const host = (crewId: string, crew: CrewRead | null) => (
    <CrewSectionHost
      access={accessOf(crew?.snapshot ?? null)}
      cost={costOf(crew?.snapshot ?? null)}
      crewId={crewId}
      current={crew?.current ?? true}
      devHosts={devHosts}
      elsewhere={crews
        .filter((row) => row.crewId !== crewId)
        .map((row) => row.crew.snapshot?.crewmates.map((crewmate) => crewmate.handle) ?? [])}
      environmentId={environmentId}
      held={heldOf(crewId)}
      // A new crew has no files on the Mate yet: the Mate's crewmates are read through the first
      // crew that stands.
      crewmatesFrom={heldOf(crewId) === null ? crewId : standing}
      otherNames={crews
        .filter((row) => row.crewId !== crewId)
        .map((row) => row.crew.snapshot?.crew?.name ?? "")}
      inView={asked?.kind === "crew" && asked.crew === crewId}
      showsTask={asked?.kind === "task" && (asked.crew ?? atWork) === crewId}
      key={crewId}
      mate={mate}
      mode={moded?.crewId === crewId ? moded.mode : "shown"}
      onAskMate={onAskMate}
      onGone={() => {
        if (draft?.id === crewId) setDraft(null);
        setModed(null);
        setView(null);
      }}
      onMode={(mode) => setModed(mode === "shown" ? null : { crewId, mode })}
      onNew={
        firstFree && draft === null && accessOf(null).crew === null && makesCrews
          ? () => setDraft({ id: crewId, definition: null })
          : null
      }
      onSignIn={onSignIn}
      providers={providers}
      reader={reader}
      setView={setView}
      several={several}
      snapshot={crew?.snapshot ?? null}
      tabView={viewed === crewId ? crewmateAsked : null}
      view={crew?.status === "applied" ? crew.view : null}
    />
  );
  if (viewed !== null) {
    const row = crews.find((crew) => crew.crewId === viewed);
    return (
      <CrewPanelFrame status={first.crew.status}>
        {row !== undefined
          ? host(row.crewId, row.crew)
          : viewed === drafted?.id
            ? host(drafted.id, null)
            : null}
      </CrewPanelFrame>
    );
  }
  // New crew follows the last card, for one who may change the crews, while no new one is held.
  const offersNew = draft === null && !firstFree && accessOf(null).crew === null;
  return (
    <CrewPanelFrame status={first.crew.status}>
      <div className="flex flex-col gap-4 px-5 pt-5 pb-6">
        <CrewNow crews={now} />
        {crews.map((row) => host(row.crewId, row.crew))}
        {drafted === null ? null : host(drafted.id, null)}
        {/* A Mate that cannot name a new crew offers its update in New crew's place. */}
        {(offersNew || (firstFree && draft === null)) && !makesCrews ? (
          <div className="flex flex-wrap items-center gap-2">
            <Text variant="description">{crewUpdateToMake(mate?.name ?? MATE_WORD)}</Text>
            {onUpdateMate === null ? null : (
              <Button onClick={onUpdateMate} size="sm" variant="secondary">
                {crewUpdateMatePress(mate?.name ?? MATE_WORD)}
              </Button>
            )}
          </div>
        ) : offersNew ? (
          <Button
            className="self-start"
            onClick={() => setDraft({ id: NEW_CREW, definition: null })}
            size="sm"
            variant="secondary"
          >
            {CREW_WORDS.newCrew}
          </Button>
        ) : null}
      </div>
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
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col" data-crew-panel={status}>
        {children}
      </div>
    </ScrollArea>
  );
}
