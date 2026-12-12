/**
 * A Mate's crew ask (`crew-ask` fence) as its card, and the card as the crew: the crew's name, its
 * line-up (a face opens that crewmate's job under it), what each task may use, and *Create crew*
 * with Edit (the crew in the Crew tab, where edits follow on this card; while the tab shows it the
 * card holds only the name and the line-up) and Not now. Created, the card is the set-up's steps,
 * ending in the lead's plan; once the crew stands it folds to one row, and the crew's run has its
 * own card. With another crew standing, the card offers one of the Mate's crews for this work
 * (*Use* it, `crewToUse`): a free one first, else a busy one, whose task then waits as its Up next.
 * Its height is settled from its first frame: until the Mate's own crew reads, HQ's last word on it
 * decides.
 */
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import {
  crewMetered,
  crewSpendOf,
  crewShowsPlan,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewRunActive,
  crewStartRefused,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewStartOf } from "@t3tools/client-runtime/zerops/crew/crewValues";
import { crewCardKind } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import { mateCrews } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type {
  CrewSetupProcess,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  type CrewCluster,
  crewLineUp,
  type CrewLineUpReader,
  type CrewLineUpSeat,
} from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  CREW_WORDS,
  crewAloneWord,
  crewAskRefused,
  crewFixCopyAsk,
  crewUseWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { Crewmate, ScopedThreadRef, ServerProvider, ZeropsAgentId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
  type CrewPlaces,
} from "@t3tools/shared/crewHome";
import { createContext, type ReactNode, use, useMemo, useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { create } from "zustand";

import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { useServerConfigs } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { withBrief } from "~/zerops/crew/crewHome";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrewValues } from "~/zerops/crew/crewValues";
import { useCrew, useCrewsOfMate, useMateCrew } from "~/zerops/crew/useCrew";
import { crewToUse } from "@t3tools/client-runtime/zerops/crew/crews";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewPressFailedWords, useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewHome } from "~/zerops/crew/useCrewHome";
import { useCrewPools } from "~/zerops/crew/useCrewPools";
import { useCrewReader, useCrewReviewer } from "../zerops/crew/useCrewReader";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { AnimatedHeight } from "../AnimatedHeight";
import { PROVIDER_ICON_BY_PROVIDER } from "../chat/providerIconUtils";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { Text } from "../ui/text";
import { CrewLineUp, FaceCluster } from "../zerops/primitives";
import { CREW_DEFAULT_LOGIN, crewDevHosts } from "../zerops/crew/CrewEditors.logic";
import { CrewTaskLimits, type CrewValuesRow } from "../zerops/crew/CrewTaskLimits";
import { ProcessLine } from "../zerops/process/ProcessLine";
import { crewProcessReader, crewSetupProcess } from "../zerops/crew/CrewSetupProcess.logic";
import { AskGlyph, ConversationCard, NotNowMenu } from "./AskCard";
import {
  type CrewAsk,
  crewAskMissing,
  crewAskMissingWords,
  crewAskRunsOn,
  crewAskSeats,
  crewAskStanding,
  crewDraftLine,
  parseCrewAsk,
} from "./crewAsk.logic";
import {
  type CrewCardJob,
  type CrewCardStep,
  crewCardHome,
  crewCardJobs,
  crewCardLine,
  crewProposalSeats,
  crewCardStart,
  crewCardStep,
  crewCardWrite,
} from "./crewCard.logic";
import { crewRunBrief, crewRunFrom } from "./crewRunAsk.logic";
import { WordsItemContext } from "../chat/chapterTask";
import { TimelineChangesLeftCtx } from "../chat/timelineContext";
import { crewRunBase } from "@t3tools/client-runtime/zerops/crew/crewRunBase";
import { useAgentLimitClock } from "../chat/agentUsageLimit";
import { crewAskLimited, crewAskLimitedWords } from "../zerops/crew/crewLimit.logic";
import { CrewRunCardView, useCrewRunCard } from "./CrewRunCard";

const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];

/** The conversation's sign-in dialog, opened on an agent; `null` where the conversation has none. */
export const CrewAskSignInContext = createContext<((agentId: ZeropsAgentId) => void) | null>(null);

/** A fence's card once its words are whole; words that set up no crew stay the code they are. */
export function CrewAskFence({
  code,
  isStreaming,
  threadRef,
  children,
}: {
  readonly code: string;
  readonly isStreaming: boolean;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly children: ReactNode;
}) {
  const ask = useMemo(() => (isStreaming ? null : parseCrewAsk(code)), [code, isStreaming]);
  // Half-written JSON is nothing to read: the card appears once the Mate finished it.
  if (isStreaming) return null;
  if (ask === null || threadRef === undefined) return children;
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4">
      <CrewAskCard ask={ask} threadRef={threadRef} />
    </div>
  );
}

function CrewAskCard({
  ask,
  threadRef,
}: {
  readonly ask: CrewAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  // The conversation's item the card stands in: a run it starts names it, which keeps it in view.
  const item = use(WordsItemContext);
  const whoLivesHere = useZeropsMate(environmentId);
  // `undefined` until the Mate's agents are read: a spend limit is offered until then.
  const catalog = useServerConfigs().get(environmentId)?.providers;
  const providers = catalog ?? NO_PROVIDERS;
  const agentAuth = useZeropsAgentAuth(environmentId);
  // Whose plan is used up, and until when as the reader reads it.
  const limitClock = useAgentLimitClock();
  // Which logins may run, as the model picker reads them: an installed agent signed out may not.
  const availability = useMemo(
    () =>
      resolveZeropsProviderAvailability({
        entries: providers.map((provider) => ({
          instanceId: provider.instanceId,
          driverKind: provider.driver,
        })),
        agentAuth,
      }),
    [agentAuth, providers],
  );
  // The crew this card set up, else the one it offers among the Mate's crews.
  const crews = useCrewsOfMate(environmentId);
  const crewId =
    crews.find((row) => row.crew.snapshot?.crew?.ask === ask.key)?.crewId ??
    crewToUse(
      crews.map((row) => ({
        id: row.crewId,
        atWork: crewRunActive(row.crew.snapshot?.run ?? null),
        upNext: row.crew.snapshot?.upNext !== undefined,
        hasLead: row.crew.snapshot?.crewmates.some((crewmate) => crewmate.kind === "lead") ?? false,
      })),
    ) ??
    crews[0]?.crewId ??
    "";
  const crew = useCrew(environmentId, crewId);
  // Until the Mate's own crew reads, the crew HQ holds of it, at rest.
  const projectId = useMateOfEnvironment(environmentId)?.projectId ?? null;
  const held = useMateCrew(crew.status === null ? projectId : null).status;
  const standing = crewAskStanding(
    { status: crew.status, ask: crew.snapshot?.crew?.ask },
    held,
    ask.key,
  );
  // Where its builders can work: the dev services its crew reads, and the project's dev pools.
  const pools = useCrewPools(environmentId);
  const snapshot = crew.snapshot;
  const places = useMemo((): CrewPlaces | null => {
    if (snapshot === null || pools === undefined) return null;
    const devHosts = crewDevHosts(snapshot);
    return {
      devHosts: devHosts.map((host) => host.host),
      databaseHosts: devHosts.flatMap((host) => (host.database === true ? [host.host] : [])),
      pools,
    };
  }, [pools, snapshot]);
  const signIn = use(CrewAskSignInContext);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? MATE_WORD;
  // Where its run builds: the Draft it names, main where it says so, else the conversation's own.
  const openDrafts = useMateOpenDrafts(mate);
  const runsIn = crewRunBase(ask.draft, openDrafts, use(TimelineChangesLeftCtx));
  const draft = crewDraftLine(runsIn.draft, openDrafts);
  // The crew's run this card started has its own card once the crew stands.
  const {
    card: run,
    dialog,
    ...runActions
  } = useCrewRunCard({
    threadRef,
    ask: ask.key,
    proposal: null,
    draftClosed: false,
    start: {
      key: ask.key,
      from: crewRunFrom(threadRef.threadId, null, item),
      ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
      before: async () => true,
      after: null,
    },
  });
  const commands = useCrewCommand(environmentId, mate?.tint, crewId, true);
  const home = useCrewHome(commands);
  const access = useCrewAccess(environmentId, snapshot);
  const reader = useCrewReader();
  const reviewer = useCrewReviewer(mate?.projectId);
  // The moment the set-up is read at: it shows no wait, so the card's first frame is enough.
  const [now] = useState(() => Date.now());
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const [values, pickValues] = useCrewValues(environmentId, snapshot?.run ?? null);
  const notNowKey = `${environmentId}:${ask.key}`;
  const notNow = useCrewCardNotNow((state) => state.put.has(notNowKey));
  // The crewmate whose job the person opened under the line-up.
  const [opened, setOpened] = useState<string | null>(null);
  // Why the last press was refused: kept until it is pressed again, never on a timer.
  const [refused, setRefused] = useState<string | null>(null);

  // The crew it proposes: the crew home once Edit wrote this card's crew there, else the card's.
  const follows = home.definition?.ask === ask.key ? home.definition : null;
  const definition =
    follows ??
    crewCardHome({
      ask,
      seats: crewAskSeats(ask, providers, availability, places, limitClock.now),
      places: places ?? { devHosts: [] },
      mateTint: mate?.tint,
    });
  const ours = standing?.from === "mate" && standing.status === "applied" && standing.ours;
  // Its set-up: the crew was made for this task, so its lead's plan comes next.
  const setup = crewSetupProcess({
    name: snapshot?.crew?.name ?? definition.name,
    createdAt: ours ? snapshot?.crew?.createdAt : undefined,
    crewmates: ours && snapshot !== null ? snapshot.crewmates : [],
    mate: {
      id: environmentId,
      name: mateName,
      tint: mate?.tint ?? "slate",
      shape: mate?.shape,
    },
    // The crew runs on one person's sign-ins: only they could have created it.
    by:
      reader === null || access.crew !== null
        ? undefined
        : { id: reader.id, name: reader.name, picture: reader.picture },
    next: "plan",
  });
  const copiesStand =
    snapshot?.starting === undefined && setup.builders.every((copy) => copy.state === "done");
  // Edit's crew stands in the Crew tab while that tab is the one shown beside this conversation.
  const crewTabShown = useRightPanelStore((state) => {
    const panel = selectThreadRightPanelState(state.byThreadKey, threadRef);
    return panel.isOpen && panel.activeSurfaceId === "crew";
  });
  const step = crewCardStep({
    standing,
    mateName: mate?.name,
    copiesStand,
    notNow,
    // The Crew tab's own answer: Edit wrote this card's crew on the Mate, never made (`written`).
    inCrewTab:
      crewCardKind({
        made: crew.status === "applied",
        held: false,
        seated: (follows?.members.length ?? 0) > 0,
      }) === "written" && crewTabShown,
  });
  // The standing crew where it is this card's or the one offered; else the crew it proposes.
  const standingShown = step.kind === "use" || ours;
  // Every crewmate the Mate's crews seat: one the card proposes beyond them is new to the Mate.
  const seated = useMemo(() => crews.map((row) => row.crew.snapshot?.crewmates ?? []), [crews]);
  const seats = crewProposalSeats({
    standing:
      standingShown && snapshot !== null
        ? {
            crewmates: snapshot.crewmates,
            working: new Set(
              crew.view === null
                ? []
                : crew.view.crewmates.flatMap((row) => (row.working ? [row.crewmate.handle] : [])),
            ),
          }
        : null,
    members: definition.members,
    mateTint: mate?.tint,
    mateHas: new Set(seated.flat().map((row) => row.handle)),
  });
  const logins = definition.members.map((member) => member.login ?? CREW_DEFAULT_LOGIN);
  const meter = crewMetered(logins, providers);
  const spend = crewSpendOf(meter, logins, catalog);
  const startOf = (hasLead: boolean) =>
    crewStartOf(values, {
      hasLead,
      spend,
      showsPlan: crewShowsPlan(meter),
    });
  const plan = (() => {
    if (places === null) return null;
    const { _tag, ...options } = startOf(
      definition.members.some((member) => member.kind === "lead"),
    );
    return crewCardStart({
      ask: { ...ask, draft: runsIn.draft },
      definition,
      places,
      options,
      from: crewRunFrom(threadRef.threadId, null, item),
    });
  })();
  const runsOn = ask.crew.map((crewmate) => ({
    crewmate,
    runsOn: crewAskRunsOn(crewmate, providers, availability, limitClock.now),
  }));
  const missing = crewAskMissing(runsOn);
  // An agent whose plan is used up is said before Create, with whom its crewmates start on instead;
  // with nothing to start on, Create waits: a crew never starts into a limit it already knows.
  const limited = crewAskLimited(runsOn);
  const limitedBlocks = limited.some((agent) => agent.instead === null);

  const createCrew = async () => {
    if (plan?.kind !== "ready") return;
    setRefused(null);
    const files = { files: renderCrewHome(plan.definition) };
    // A crew that stands is written under its id; any other is new, and the Mate names it: the id
    // the card holds then is only a placeholder, which may be a removed crew's.
    const created =
      crewCardWrite(crew.status) === "named"
        ? (await commands.writeFiles(files)) && (await commands.send(plan.apply)) !== null
        : (await commands.createCrew(files, undefined, plan.apply)) !== null;
    if (!created) setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  /** Edit: this card's crew in the crew home, then the Crew tab on it; the card follows it. */
  const edit = async () => {
    setRefused(null);
    if (follows === null) {
      const files = { files: renderCrewHome(definition) };
      const written =
        crewCardWrite(crew.status) === "named"
          ? await commands.writeFiles(files)
          : (await commands.writeNewCrew(files)) !== null;
      if (!written) {
        setRefused(crewPressFailedWords(commands.lastFailure()));
        return;
      }
    }
    openCrewTab(threadRef);
  };

  /** Use: the standing crew takes this card's goal, its run reporting to this conversation. */
  const useStanding = async () => {
    if (snapshot === null) return;
    setRefused(null);
    const goal = crewRunBrief(ask);
    const files = await commands.readFiles();
    const current = files === null ? undefined : parseCrewHome("crew", files.files).definition;
    const started =
      current !== undefined &&
      (await commands.writeFiles({
        files: renderCrewHome(withBrief(current, goal.title, goal.text)).filter(
          (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
        ),
      })) &&
      (await commands.send({ _tag: "briefSave", apply: "nextTurn" })) !== null &&
      (await commands.send({
        ...startOf(snapshot.crewmates.some((row) => row.kind === "lead")),
        ask: ask.key,
        from: crewRunFrom(threadRef.threadId, null, item),
        ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
        // The lead is told to plan it as the run begins: now, or once the crew at work is done.
        goal: goal.title,
      })) !== null;
    if (!started) setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  return (
    <div className="grid max-w-[46rem] gap-3">
      <CrewAskCardView
        busy={commands.pending}
        cluster={
          mateCrews(
            crews.map((row) => ({
              atWork: crewRunActive(row.crew.snapshot?.run ?? null),
              seats: (row.crew.snapshot?.crewmates ?? []).map((crewmate) => ({
                ...crewmate,
                name: crewmate.displayName,
                state: "idle" as const,
              })),
            })),
          ).cluster
        }
        createOff={plan?.kind !== "ready" || draft?.closed === true || limitedBlocks}
        jobs={step.kind === "propose" ? crewCardJobs(definition.members, providers) : null}
        limits={{ values, spend, onPick: pickValues }}
        line={step.kind === "propose" ? crewCardLine({ kind: "waiting" }, draft) : undefined}
        mateName={mateName}
        onOpen={setOpened}
        opened={opened}
        missing={
          step.kind === "propose"
            ? [
                ...missing.map((agent) => crewAskMissingWords(agent, mateName)),
                ...limited.map((agent) => crewAskLimitedWords(agent, limitClock.until)),
              ]
            : []
        }
        name={standingShown ? (snapshot?.crew?.name ?? definition.name) : definition.name}
        note={step.kind === "propose" && plan?.kind === "edit" ? plan.reason : null}
        onCreate={() => void createCrew()}
        onEdit={() => void edit()}
        onNotNow={() => useCrewCardNotNow.getState().putOff(notNowKey)}
        onSignIn={signIn}
        onUse={() => void useStanding()}
        // A press refused, or a start its Draft refused after it answered: said in place.
        refused={refused ?? crewStartRefused(snapshot, ask.key)}
        seats={seats}
        setup={
          step.kind === "setup" ? (
            snapshot !== null && setup.builders.some((copy) => copy.state === "failed") ? (
              <CrewCardSetupFix
                crewmates={snapshot.crewmates}
                environmentId={environmentId}
                mateName={mateName}
                onRebuild={(handle) => void commands.send({ _tag: "rebuildCopy", handle })}
                onRefused={setRefused}
                process={setup}
                reader={crewProcessReader(reader, now, timestampFormat)}
                threadRef={threadRef}
              />
            ) : (
              <ProcessLine
                process={setup}
                reader={crewProcessReader(reader, now, timestampFormat)}
                yours={null}
              />
            )
          ) : null
        }
        signIns={
          signIn === null || step.kind !== "propose"
            ? []
            : missing.flatMap(({ agent }) =>
                agent.agentId === undefined ? [] : [{ agentId: agent.agentId, name: agent.name }],
              )
        }
        step={step}
        you={reviewer}
      />
      {step.kind === "created" && run !== null ? (
        <>
          <CrewRunCardView {...runActions} card={run} title={ask.title} />
          {dialog}
        </>
      ) : null}
    </div>
  );
}

/**
 * The set-up with a copy that failed: its Ask <Mate> to fix it sends the Mate the copy's reason in
 * this conversation, and Rebuild its copy has the crew make a copy that is gone. Apart so the card
 * writes to its conversation only while a copy failed.
 */
function CrewCardSetupFix({
  environmentId,
  threadRef,
  crewmates,
  mateName,
  process,
  reader,
  onRebuild,
  onRefused,
}: {
  readonly environmentId: ScopedThreadRef["environmentId"];
  readonly threadRef: ScopedThreadRef;
  readonly crewmates: ReadonlyArray<Crewmate>;
  readonly mateName: string;
  readonly process: CrewSetupProcess;
  readonly reader: ProcessReader;
  readonly onRebuild: (handle: string) => void;
  readonly onRefused: (words: string) => void;
}) {
  const write = useMateWrite(environmentId, threadRef.threadId);
  const onPress = (press: ProcessPress) => {
    if (press.act === "rebuild-copy" && press.target !== undefined) onRebuild(press.target);
    if (press.act !== "ask-to-fix") return;
    const row = crewmates.find((crewmate) => crewmate.handle === press.target);
    const receipt =
      row === undefined
        ? undefined
        : write.send(crewFixCopyAsk(row.displayName, row.lane?.detail ?? null));
    if (receipt === undefined) {
      onRefused(crewAskRefused(mateName));
      return;
    }
    void receipt.then((result) => {
      if (result._tag === "Failure") onRefused(crewAskRefused(mateName));
    });
  };
  return <ProcessLine onPress={onPress} process={process} reader={reader} yours={null} />;
}

/** Cards the person put off with Not now, by Mate and card, while the page stays. */
const useCrewCardNotNow = create<{
  readonly put: ReadonlySet<string>;
  readonly putOff: (key: string) => void;
}>()((set) => ({
  put: new Set(),
  putOff: (key) => set((state) => ({ put: new Set(state.put).add(key) })),
}));

/**
 * The crew card as its step draws it (`crewCardStep`): while it proposes a crew or offers the
 * standing one, the crew's name, its line-up, what each task may use and the presses; while the
 * Crew tab holds the crew it proposes, the name and the line-up alone; once created, the name and
 * the set-up's steps; one row once the crew stands or the card was put off.
 */
export function CrewAskCardView({
  mateName,
  name,
  seats,
  you,
  jobs,
  opened,
  onOpen,
  cluster,
  limits,
  step,
  line,
  note,
  missing,
  signIns,
  busy,
  createOff,
  refused,
  setup,
  onCreate,
  onEdit,
  onNotNow,
  onUse,
  onSignIn,
}: {
  readonly mateName: string;
  readonly name: string;
  /** Who the line-up seats (`crewProposalSeats`). */
  readonly seats: ReadonlyArray<CrewLineUpSeat>;
  /** The person, who reviews while no crewmate does. */
  readonly you: CrewLineUpReader | null;
  /** Each proposed crewmate's job, which its face opens; `null`: faces open nothing. */
  readonly jobs: ReadonlyMap<string, CrewCardJob> | null;
  /** The crewmate whose job stands open under the line-up, one at a time; `null`: none. */
  readonly opened: string | null;
  /** A face pressed: its job opens, or closes when it is the one open. */
  readonly onOpen: (handle: string | null) => void;
  /** The Mate's crewmates, on the folded row (`mateCrews`). */
  readonly cluster: CrewCluster;
  /** What each task may use, changed here as in the Crew tab. */
  readonly limits: CrewValuesRow;
  readonly step: CrewCardStep;
  /** Where its Create would build, while it can still be pressed (`crewCardLine`). */
  readonly line: string | undefined;
  /** What Create waits for in the Crew tab; `null` for nothing. */
  readonly note: string | null;
  /** Each agent this Mate isn't signed in to, in its words. */
  readonly missing: ReadonlyArray<string>;
  /** One press per agent this viewer can sign this Mate in to here. */
  readonly signIns: ReadonlyArray<{ readonly agentId: ZeropsAgentId; readonly name: string }>;
  readonly busy: boolean;
  readonly createOff: boolean;
  readonly refused: string | null;
  /** The set-up's steps, once created. */
  readonly setup: ReactNode;
  readonly onCreate: () => void;
  readonly onEdit: () => void;
  readonly onNotNow: () => void;
  readonly onUse: () => void;
  readonly onSignIn: ((agentId: ZeropsAgentId) => void) | null;
}) {
  const job = jobs === null || opened === null ? null : (jobs.get(opened) ?? null);
  const refusedLine =
    refused === null ? null : (
      <Failure cause={refused} data-crew-ask-refused="" role="alert" size="line" />
    );
  const marks = { role: "group", "aria-label": name, "data-crew-ask": step.kind };
  const mark = <AskGlyph kind="crew" />;
  if (step.kind === "created" || step.kind === "told") {
    // Settled, the card keeps its head and says what became of it where its presses stood.
    return (
      <ConversationCard
        end={step.kind === "created" ? CREW_WORDS.createdRow : step.words}
        mark={mark}
        marks={marks}
        title={
          <span className="flex min-w-0 items-center gap-2">
            <span className="min-w-0 truncate">{name}</span>
            {cluster.faces.length === 0 ? null : (
              <FaceCluster faces={cluster.faces} ground="card" size={20} />
            )}
          </span>
        }
        told
      />
    );
  }
  if (step.kind === "setup") {
    return (
      <ConversationCard end={null} mark={mark} marks={marks} title={name} told={false}>
        {setup}
        {refusedLine}
      </ConversationCard>
    );
  }
  // While the Crew tab holds the crew, the card is its name and its line-up: nothing offered twice.
  const offers = step.kind !== "edited";
  return (
    <ConversationCard
      end={
        offers ? (
          step.kind === "use" ? (
            <>
              <Button className="@max-md:flex-1" disabled={busy} onClick={onUse} size="md">
                {crewUseWord(name)}
              </Button>
              <Button className="@max-md:basis-full" onClick={onNotNow} size="md" variant="ghost">
                {crewAloneWord(mateName)}
              </Button>
            </>
          ) : (
            <>
              <Button
                className="@max-md:flex-1"
                disabled={busy || createOff}
                onClick={onCreate}
                size="md"
              >
                {CREW_WORDS.create}
              </Button>
              <Button
                className="@max-md:flex-1"
                disabled={busy}
                onClick={onEdit}
                size="md"
                variant="secondary"
              >
                {CREW_WORDS.edit}
              </Button>
              {signIns.map((agent) => (
                <Button
                  key={agent.agentId}
                  onClick={() => onSignIn?.(agent.agentId)}
                  size="md"
                  variant="secondary"
                >
                  {`Sign in to ${agent.name}…`}
                </Button>
              ))}
            </>
          )
        ) : null
      }
      lines={
        line === undefined ? undefined : (
          <Text render={<p />} variant="remark">
            {line}
          </Text>
        )
      }
      mark={mark}
      marks={marks}
      more={
        offers && step.kind !== "use" ? (
          <NotNowMenu disabled={busy} onNotNow={onNotNow} />
        ) : undefined
      }
      title={name}
      told={false}
      waits={offers}
    >
      <div className="grid min-w-0">
        <CrewLineUp
          lineUp={crewLineUp({
            seats,
            you,
            editing: false,
            size: 44,
            open: job === null ? null : opened,
          })}
          onFace={
            offers && jobs !== null
              ? (handle) => onOpen(opened === handle ? null : handle)
              : undefined
          }
        />
        <AnimatedHeight>
          {offers && job !== null ? <CrewCardJobOpen job={job} /> : null}
        </AnimatedHeight>
      </div>
      {offers ? (
        <div className="grid min-w-0 gap-1.5">
          <Text render={<p />} variant="label">
            {CREW_WORDS.mayUse}
          </Text>
          <CrewTaskLimits {...limits} />
        </div>
      ) : null}
      {note === null ? null : (
        <Text render={<p />} variant="note">
          {note}
        </Text>
      )}
      {missing.map((words) => (
        <Text data-crew-ask-missing="" key={words} render={<p />} variant="note">
          {words}
        </Text>
      ))}
      {refusedLine}
    </ConversationCard>
  );
}

/** A crewmate's job, opened under the line-up: its words, then what it runs on. */
function CrewCardJobOpen({ job }: { readonly job: CrewCardJob }) {
  const Mark = job.driver === undefined ? undefined : PROVIDER_ICON_BY_PROVIDER[job.driver];
  return (
    <div className="pt-3">
      <Card size="sm" variant="well">
        <p className="text-body leading-5.5 whitespace-pre-line text-foreground">{job.text}</p>
        <Text className="flex min-w-0 items-center gap-1.5" render={<p />} variant="remark">
          {Mark === undefined ? null : <Mark aria-hidden="true" className="size-3.5 shrink-0" />}
          {job.runsOn}
        </Text>
      </Card>
    </div>
  );
}
