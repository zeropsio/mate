/**
 * A Mate's crew ask (`crew-ask` fence) as its card, and the card as the crew: the Mate's face and
 * the crew's name with the values each task holds, the crew's seats across the card in flow order,
 * and *Create crew* with Edit (the crew in the Crew tab, where edits follow on this card) and Not
 * now. Created, the card is the set-up's steps, ending in the lead's plan; once the crew stands it
 * folds to one row, and the crew's run has its own card. With another crew standing, the card
 * offers one of the Mate's crews for this work (*Use* it, `crewToUse`): a free one first, else a
 * busy one, whose task then waits as its Up next. Its height is settled from its first frame: until
 * the Mate's own crew reads, HQ's last word on it decides.
 */
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import {
  crewMetered,
  crewShowsMoney,
  crewShowsPlan,
} from "@t3tools/client-runtime/zerops/crew/crewMeter";
import {
  crewRunActive,
  crewStartRefused,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewStartOf, type CrewValues } from "@t3tools/client-runtime/zerops/crew/crewValues";
import type {
  CrewSetupProcess,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import {
  CREW_WORDS,
  crewAskRefused,
  crewFixCopyAsk,
  crewBudgetWord,
  crewHoursWord,
  crewUseWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { Crewmate, ScopedThreadRef, ServerProvider, ZeropsAgentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
  type CrewPlaces,
} from "@t3tools/shared/crewHome";
import { ClockIcon, DollarSignIcon, MessageCircleIcon } from "lucide-react";
import { createContext, type ReactNode, use, useMemo, useState } from "react";

import { useClientSettings } from "../../hooks/useSettings";
import { create } from "zustand";

import { useServerConfigs } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { withBrief } from "~/zerops/crew/crewHome";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrewValues } from "~/zerops/crew/crewValues";
import { useCrew, useCrewsOfMate, useMateCrew } from "~/zerops/crew/useCrew";
import { crewToUse } from "@t3tools/client-runtime/zerops/crew/crews";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewHome } from "~/zerops/crew/useCrewHome";
import { useCrewPools } from "~/zerops/crew/useCrewPools";
import { useCrewReader } from "../zerops/crew/useCrewReader";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useMateWrite } from "~/zerops/useMateWrite";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Failure } from "../ui/failure";
import { Text } from "../ui/text";
import { MateFace } from "../zerops/primitives";
import { crewDevHosts } from "../zerops/crew/CrewEditors.logic";
import { CrewSeats, type CrewSeat, type CrewSeatsReader } from "../zerops/crew/CrewSeats";
import { ProcessBlock } from "../zerops/process/ProcessBlock";
import {
  CREW_DEFAULT_LOGIN,
  crewProcessReader,
  crewSeatsOf,
  crewSetupProcess,
} from "../zerops/crew/CrewSeats.logic";
import { NOT_NOW } from "./ask.logic";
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
  type CrewCardStep,
  crewCardHome,
  crewCardLine,
  crewCardStart,
  crewCardStep,
  crewPressFailedWords,
} from "./crewCard.logic";
import { crewRunBrief } from "./crewRunAsk.logic";
import { CrewRunCardView, useCrewRunCard } from "./CrewRunCard";
import { CrewWorkCard, useCrewWork } from "./CrewWorkCard";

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
  const whoLivesHere = useZeropsMate(environmentId);
  const providers = useServerConfigs().get(environmentId)?.providers ?? NO_PROVIDERS;
  const agentAuth = useZeropsAgentAuth(environmentId);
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
  const mateName = mate?.name ?? "this Mate";
  const draft = crewDraftLine(ask.draft, useMateOpenDrafts(mate));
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
      from: { conversationId: threadRef.threadId },
      ...(ask.draft === undefined ? {} : { draft: ask.draft }),
      before: async () => true,
      after: null,
    },
  });
  // While its crew plans and builds, the task's own card holds the run's steps.
  const work = useCrewWork({ threadRef, ask: ask.key, title: ask.title, place: "chat" });
  const commands = useCrewCommand(environmentId, mate?.tint, crewId);
  const home = useCrewHome(commands);
  const access = useCrewAccess(environmentId, snapshot);
  const reader = useCrewReader();
  // The moment the set-up is read at: it shows no wait, so the card's first frame is enough.
  const [now] = useState(() => Date.now());
  const timestampFormat = useClientSettings((s) => s.timestampFormat);
  const [values] = useCrewValues(environmentId, snapshot?.run ?? null);
  const notNowKey = `${environmentId}:${ask.key}`;
  const notNow = useCrewCardNotNow((state) => state.put.has(notNowKey));
  // Why the last press was refused: kept until it is pressed again, never on a timer.
  const [refused, setRefused] = useState<string | null>(null);

  // The crew it proposes: the crew home once Edit wrote this card's crew there, else the card's.
  const follows = home.definition?.ask === ask.key ? home.definition : null;
  const definition =
    follows ??
    crewCardHome({
      ask,
      seats: crewAskSeats(ask, providers, availability, places),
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
  const step = crewCardStep({ standing, mateName: mate?.name, copiesStand, notNow });
  // The standing crew where it is this card's or the one offered; else the crew it proposes.
  const standingShown = step.kind === "use" || ours;
  const seats = crewSeatsOf({
    crewmates: standingShown && snapshot !== null ? snapshot.crewmates : [],
    members: standingShown ? [] : definition.members,
    mateTint: mate?.tint,
    providers,
    atWork: standingShown && crewRunActive(snapshot?.run ?? null),
  });
  const meter = crewMetered(
    definition.members.map((member) => member.login ?? CREW_DEFAULT_LOGIN),
    providers,
  );
  const startOf = (hasLead: boolean) =>
    crewStartOf(values, {
      hasLead,
      showsMoney: crewShowsMoney(meter),
      showsPlan: crewShowsPlan(meter),
    });
  const plan = (() => {
    if (places === null) return null;
    const { _tag, ...options } = startOf(
      definition.members.some((member) => member.kind === "lead"),
    );
    return crewCardStart({
      ask,
      definition,
      places,
      options,
      conversationId: threadRef.threadId,
    });
  })();
  const missing = crewAskMissing(
    ask.crew.map((crewmate) => ({
      crewmate,
      runsOn: crewAskRunsOn(crewmate, providers, availability),
    })),
  );

  const createCrew = async () => {
    if (plan?.kind !== "ready") return;
    setRefused(null);
    const created =
      (await commands.writeFiles({ files: renderCrewHome(plan.definition) })) &&
      (await commands.send(plan.apply)) !== null;
    if (!created) setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  /** Edit: this card's crew in the crew home, then the Crew tab on it; the card follows it. */
  const edit = async () => {
    setRefused(null);
    if (follows === null && !(await commands.writeFiles({ files: renderCrewHome(definition) }))) {
      setRefused(crewPressFailedWords(commands.lastFailure()));
      return;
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
        from: { conversationId: threadRef.threadId },
        ...(ask.draft === undefined ? {} : { draft: ask.draft }),
        // The lead is told to plan it as the run begins: now, or once the crew at work is done.
        goal: goal.title,
      })) !== null;
    if (!started) setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  return (
    <div className="grid max-w-[46rem] gap-3">
      <CrewAskCardView
        busy={commands.pending}
        createOff={plan?.kind !== "ready" || draft?.closed === true}
        line={step.kind === "propose" ? crewCardLine({ kind: "waiting" }, draft) : undefined}
        mate={mate}
        missing={
          step.kind === "propose"
            ? missing.map((agent) => crewAskMissingWords(agent, mateName))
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
        reader={reader}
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
              <ProcessBlock
                process={setup}
                reader={crewProcessReader(reader, now, timestampFormat)}
              />
            )
          ) : null
        }
        showsMoney={crewShowsMoney(meter)}
        signIns={
          signIn === null || step.kind !== "propose"
            ? []
            : missing.flatMap(({ agent }) =>
                agent.agentId === undefined ? [] : [{ agentId: agent.agentId, name: agent.name }],
              )
        }
        step={step}
        values={values}
      />
      {step.kind === "created" && run !== null ? (
        <>
          {work.card === null ? (
            <CrewRunCardView {...runActions} card={run} title={ask.title} />
          ) : (
            <CrewWorkCard card={work.card} work={work} />
          )}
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
  return <ProcessBlock onPress={onPress} process={process} reader={reader} />;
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
 * The crew card as its step draws it (`crewCardStep`): the head, the seats and the presses while
 * it proposes a crew or offers the standing one; the head, the seats and the set-up's steps once
 * created; one row once the crew stands or the card was put off.
 */
export function CrewAskCardView({
  mate,
  name,
  seats,
  reader,
  values,
  showsMoney,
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
  readonly mate:
    | { readonly name: string; readonly tint: MateTintId; readonly shape?: MateShapeId | undefined }
    | undefined;
  readonly name: string;
  readonly seats: ReadonlyArray<CrewSeat>;
  /** The person, who reviews while no crewmate does. */
  readonly reader: CrewSeatsReader | null;
  readonly values: CrewValues;
  readonly showsMoney: boolean;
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
  if (step.kind === "created" || step.kind === "told") {
    return (
      <Card data-crew-ask={step.kind} variant="flat">
        <div className="flex min-w-0 items-center gap-2.5 px-4 py-3">
          <span className="flex shrink-0 -space-x-1">
            {seats.slice(0, 5).map((seat) => (
              <MateFace key={seat.key} shape={seat.shape} size={20} state="idle" tint={seat.tint} />
            ))}
          </span>
          <Text render={<p />} truncate variant="heading">
            {name}
          </Text>
          <span className="grow" />
          <Text render={<span />} variant="remark">
            {step.kind === "created" ? CREW_WORDS.createdRow : step.words}
          </Text>
        </div>
      </Card>
    );
  }
  const asks = step.kind === "propose" || step.kind === "use";
  return (
    <Card
      data-crew-ask={step.kind}
      tone={asks ? "attention" : "default"}
      variant={asks ? "wash" : "flat"}
    >
      <div className="grid min-w-0 gap-3 p-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {mate === undefined ? null : (
            <MateFace shape={mate.shape} size={24} state="idle" tint={mate.tint} />
          )}
          <Text render={<p />} truncate variant="heading">
            {name}
          </Text>
          <span className="grow" />
          {step.kind === "propose" || step.kind === "setup" ? (
            <CrewCardValues showsMoney={showsMoney} values={values} />
          ) : null}
        </div>
        {line === undefined ? null : (
          <Text render={<p />} variant="remark">
            {line}
          </Text>
        )}
        <CrewSeats reader={reader} seats={seats} size={32} variant="bed" />
        {setup}
        {asks ? (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {step.kind === "use" ? (
              <Button disabled={busy} onClick={onUse} size="md">
                {crewUseWord(name)}
              </Button>
            ) : (
              <>
                <Button disabled={busy || createOff} onClick={onCreate} size="md">
                  {CREW_WORDS.create}
                </Button>
                <Button disabled={busy} onClick={onEdit} size="md" variant="secondary">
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
            )}
            <span className="grow" />
            <Button onClick={onNotNow} size="md" variant="ghost">
              {NOT_NOW}
            </Button>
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
        {refused === null ? null : (
          <Failure cause={refused} data-crew-ask-refused="" role="alert" size="line" />
        )}
      </div>
    </Card>
  );
}

/** The values each task holds, read-only at the card's head: the Crew tab changes them. */
function CrewCardValues({
  values,
  showsMoney,
}: {
  readonly values: CrewValues;
  readonly showsMoney: boolean;
}) {
  return (
    <Text className="flex shrink-0 items-center gap-3 [&_svg]:size-3.5" variant="remark">
      {showsMoney ? (
        <span className="flex items-center gap-1">
          <DollarSignIcon aria-hidden="true" />
          {crewBudgetWord(values.budgetUsd)}
        </span>
      ) : null}
      <span className="flex items-center gap-1">
        <ClockIcon aria-hidden="true" />
        {crewHoursWord(values.timeLimitHours)}
      </span>
      {values.asksFirst ? (
        <span className="flex items-center gap-1">
          <MessageCircleIcon aria-hidden="true" />
          {CREW_WORDS.asksFirst}
        </span>
      ) : null}
    </Text>
  );
}
