/**
 * A Mate's crew ask (`crew-ask` fence) as its task's lifecycle card (`CrewRunChangeCard`): the
 * task in its goal's own words, never the fence's verb for setting a crew up; under its path the
 * crew the Mate proposes for it — its name, its line-up (a face opens that crewmate's job), what
 * this task may use — and one press, *Create crew and start*, with Edit crew (the crew in the Crew
 * tab, which the card follows; while the tab holds it the card offers nothing the tab offers) and
 * Not now behind ···. Where its fence names one of the Mate's crews as it stands the card offers
 * that crew instead (*Start with* it, `useCrewOfAsk`), whose task waits as its Up next while it
 * works; its Edit crew opens that crew in the Crew tab, and the Mate alone stands behind ···. Any
 * other fence proposes its own crew, new beside the Mate's crews. The press
 * turns the card into the task's own where it stands: the builders' copies being made, the lead's
 * plan, the pieces, and on as every piece of work goes. A crew is never a card of its own.
 */
import type { CrewAsk } from "@t3tools/shared/agentCards";
import { MATE_WORD } from "@t3tools/client-runtime/zerops/mateWord";
import { resolveZeropsProviderAvailability } from "@t3tools/client-runtime/data";
import { crewMetered } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewAtWorkNow } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import {
  crewCreateHeld,
  crewRunRead,
  crewStartOptions,
  crewStartRefused,
  crewStartHeld,
  type CrewStartHeld,
} from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { crewCardKind } from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import {
  CREW_TASK_WORDS,
  crewFixCopyAsk,
  crewLandingAsk,
  crewShipAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ScopedThreadRef, ServerProvider, ZeropsAgentId } from "@t3tools/contracts";
import {
  CREW_BRIEF_FILE,
  CREW_HOME_FILE,
  parseCrewHome,
  renderCrewHome,
  type CrewPlaces,
} from "@t3tools/shared/crewHome";
import { createContext, use, useMemo, useState } from "react";

import { selectThreadRightPanelState, useRightPanelStore } from "~/rightPanelStore";
import { useServerConfigs } from "~/state/entities";
import { useMateOfEnvironment } from "~/zerops/accountEnvironments";
import { useCrewCardTask } from "~/zerops/crew/crewCardTask";
import { withBrief } from "~/zerops/crew/crewHome";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrewCardStart } from "~/zerops/crew/crewCardStart";
import { useCrew, useCrewAheadOf, useCrewOfAsk, useMateCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewPressFailedWords, useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useCrewHome } from "~/zerops/crew/useCrewHome";
import { useCrewPools } from "~/zerops/crew/useCrewPools";
import { useMateOpenDrafts } from "~/zerops/useMateOpenDrafts";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";
import { useZeropsAgentAuth } from "~/zerops/useZeropsFeeds";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { CREW_DEFAULT_LOGIN, crewDevHosts } from "../zerops/crew/CrewEditors.logic";
import { crewSetupProcess } from "../zerops/crew/CrewSetupProcess.logic";
import {
  crewAskMissing,
  crewAskMissingWords,
  crewAskRunsOn,
  crewAskSeats,
  crewAskStanding,
  crewDraftLine,
} from "./crewAsk.logic";
import {
  crewCardHome,
  crewCardJobs,
  crewProposalSeats,
  crewCardStart,
  crewCardStep,
  crewCardWrite,
} from "./crewCard.logic";
import { crewCardCrew, crewRunBrief, crewRunFrom } from "./crewRunAsk.logic";
import { ChapterTaskContext, WordsItemContext } from "../chat/chapterTask";
import { TimelineChangesLeftCtx } from "../chat/timelineContext";
import { crewRunBase } from "@t3tools/client-runtime/zerops/crew/crewRunBase";
import { useAgentLimitClock } from "../chat/agentUsageLimit";
import { crewAskLimited, crewAskLimitedWords } from "../zerops/crew/crewLimit.logic";
import {
  CrewRunChangeCard,
  PlacedCrewCard,
  useCrewRunCard,
  useCrewTaskCardHold,
} from "./CrewRunCard";
import { TaskHeadWays, type TaskWaysRead } from "../zerops/TaskHeadWays";
import { useCrewLandingRead } from "~/zerops/crew/useCrewLandingRead";
import type { CrewProposal } from "./crewOnCard.logic";
import {
  editStandingCrew,
  useCrewCardAsk,
  useCrewCardNotNow,
  useCrewTaskFrame,
  useCrewWorkGoes,
} from "./useCrewTaskCard";

const NO_PROVIDERS: ReadonlyArray<ServerProvider> = [];

/** The conversation's sign-in dialog, opened on an agent; `null` where the conversation has none. */
export const CrewAskSignInContext = createContext<((agentId: ZeropsAgentId) => void) | null>(null);

/** The card where its fence stands in the answer (`AgentCardFence`). */
export function CrewAskFence({
  ask,
  threadRef,
}: {
  readonly ask: CrewAsk;
  readonly threadRef: ScopedThreadRef;
}) {
  return (
    // The card sits in an answer's words; it keeps its own rhythm, not the answer's paragraphs.
    <div className="chat-markdown-island my-4">
      <PlacedCrewCard ask={ask} environmentId={threadRef.environmentId}>
        {(placed) => <CrewAskCard ask={placed} threadRef={threadRef} />}
      </PlacedCrewCard>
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
  // The taken Board task whose chapter it stands in: the card is that task's, and Start names it.
  const chapter = use(ChapterTaskContext);
  // The Board task its Start is for: the taken one its fence names, else its chapter's.
  const task = useCrewCardTask(environmentId, threadRef.threadId, ask.task, chapter);
  const whoLivesHere = useZeropsMate(environmentId);
  const catalog = useServerConfigs().get(environmentId)?.providers;
  const providers = catalog ?? NO_PROVIDERS;
  const agentAuth = useZeropsAgentAuth(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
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
        viewerSubject,
      }),
    [agentAuth, providers, viewerSubject],
  );
  // The crew that holds this card (its run's, its start's, its report's, the one it made), else
  // the one it offers among the Mate's crews: a card a crew took is never an offer again.
  const taken = useCrewTaskCardHold(environmentId, {
    key: ask.key,
    crew: crewCardCrew(ask.name),
    item,
  });
  const { hold } = taken;
  const runsOn = ask.crew.map((crewmate) => ({
    crewmate,
    runsOn: crewAskRunsOn(crewmate, providers, availability, limitClock.now),
  }));
  const offered = useCrewOfAsk(environmentId, {
    key: ask.key,
    name: ask.name,
    seats: runsOn.map((seat) => ({ kind: seat.crewmate.kind, login: seat.runsOn.login?.id })),
  });
  const unheld = hold.kind === "offer" || hold.kind === "proposedAgain" || taken.removed;
  // While a crew of the Mate is unread the card offers nothing: it reads the crew it would offer.
  const crewId = unheld || hold.kind === "unread" ? offered.feed : (hold.crewId ?? offered.feed);
  // The crew it proposes is new and nothing of it is on the Mate: the feed read is another
  // crew's, for the Mate's dev services alone, and the card reads no crew.
  const fresh = unheld && offered.fresh;
  const read = useCrew(environmentId, crewId);
  const crew = useMemo(
    () => (fresh ? { ...read, status: "none" as const, snapshot: null, view: null } : read),
    [fresh, read],
  );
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
  const mateSnapshot = read.snapshot;
  const places = useMemo((): CrewPlaces | null => {
    if (mateSnapshot === null || pools === undefined) return null;
    const devHosts = crewDevHosts(mateSnapshot);
    return {
      devHosts: devHosts.map((host) => host.host),
      databaseHosts: devHosts.flatMap((host) => (host.database === true ? [host.host] : [])),
      pools,
    };
  }, [mateSnapshot, pools]);
  const signIn = use(CrewAskSignInContext);
  const mate = whoLivesHere.kind === "mate" ? whoLivesHere.mate : undefined;
  const mateName = mate?.name ?? MATE_WORD;
  // Where its run builds: the Draft it names, main where it says so, else the conversation's own.
  const openDrafts = useMateOpenDrafts(mate);
  const runsIn = crewRunBase(ask.draft, openDrafts, use(TimelineChangesLeftCtx));
  // Taken by a crew, its work goes in the Draft its run or its start names, whatever opened since.
  const takenBy = [snapshot?.run, snapshot?.starting].find((taken) => taken?.ask === ask.key);
  const draft = crewDraftLine(takenBy == null ? runsIn.draft : takenBy.draft, openDrafts);
  // The crew's run this card started has its own card once the crew stands.
  const {
    card: run,
    dialog,
    refused: runRefused,
    endedAt,
    ...runActions
  } = useCrewRunCard({
    threadRef,
    crewId,
    ask: ask.key,
    proposal: null,
    draftHeld: draft?.held === true ? draft.words : null,
    start: {
      key: ask.key,
      from: crewRunFrom(threadRef.threadId, task, item),
      ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
      after: null,
    },
  });
  const commands = useCrewCommand(environmentId, mate?.tint, crewId, true);
  const home = useCrewHome(commands);
  const access = useCrewAccess(environmentId, snapshot);
  const frame = useCrewTaskFrame(environmentId);
  const reviewer = frame.you;
  // A crew still to be made whose start the crew refused for where it lands: held as a standing
  // crew's start is, until the Mate it asks to move the dev service is done.
  const [createHeld, setCreateHeld] = useState<CrewStartHeld | null>(null);
  // What the card asks of its Mate here: a builder's copy fixed, the crew's last work shipped.
  const mateAsk = useCrewCardAsk(threadRef, mateName, () => setCreateHeld(null));
  // The press that gives the task to a crew, under way until the crew's record shows it.
  const start = useCrewCardStart(environmentId, ask.key, hold.kind, snapshot);
  // Edit crew's press, while the proposed crew is written for the Crew tab.
  const [opening, setOpening] = useState(false);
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
    by: undefined,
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
  // The crew this card made stands, its start never taken (or dropped when its turn came): it is
  // offered as any standing crew is.
  const made = (hold.kind === "made" || hold.kind === "missed") && step.kind !== "setup";
  const offers =
    made ||
    // Its start waits its turn: the crew it is for stands on the card until then.
    hold.kind === "upNext" ||
    (hold.kind === "offer" &&
      (step.kind === "propose" || step.kind === "use" || step.kind === "edited"));
  // A crew that stands is what the card offers: its Start with, and Edit opens it as it stands.
  const offersStanding = made || step.kind === "use";
  const behind = useCrewAheadOf(environmentId, offersStanding ? crewId : null);
  // The standing crew where it is this card's or the one offered; else the crew it proposes.
  const standingShown = step.kind === "use" || ours;
  const seats = crewProposalSeats({
    standing:
      standingShown && snapshot !== null
        ? {
            crewmates: snapshot.crewmates,
            working: crewAtWorkNow(crew),
          }
        : null,
    members: definition.members,
    mateTint: mate?.tint,
    providers,
  });
  const logins = definition.members.map((member) => member.login ?? CREW_DEFAULT_LOGIN);
  const meter = crewMetered(logins, providers);
  const hasLead = definition.members.some((member) => member.kind === "lead");
  const startOf = () => ({ _tag: "start" as const, ...crewStartOptions(meter, hasLead) });
  const plan = (() => {
    if (places === null) return null;
    const { _tag, ...options } = startOf();
    return crewCardStart({
      ask: { ...ask, draft: runsIn.draft },
      definition,
      places,
      options,
      from: crewRunFrom(threadRef.threadId, task, item),
    });
  })();
  const missing = crewAskMissing(runsOn);
  // An agent whose plan is used up is said before Create, with whom its crewmates start on instead;
  // with nothing to start on, Create waits: a crew never starts into a limit it already knows.
  const limited = crewAskLimited(runsOn);
  const limitedBlocks = limited.some((agent) => agent.instead === null);

  // The task, in its goal's own first words: the card's title, and the brief a standing crew takes.
  const goal = crewRunBrief(ask);

  const createCrew = async () => {
    if (plan?.kind !== "ready") return;
    setRefused(null);
    const files = { files: renderCrewHome(plan.definition) };
    // A crew that stands is written under its id; any other is new, and the Mate names it: the id
    // the card holds then is only a placeholder, which may be a removed crew's.
    const created = await start.press(async () =>
      crewCardWrite(crew.status) === "named"
        ? await commands.writeFiles(files, [plan.apply])
        : (await commands.createCrew(files, undefined, plan.apply)) !== null,
    );
    if (created) return;
    const failure = commands.lastFailure();
    const held = crewCreateHeld(failure);
    if (held === null) setRefused(crewPressFailedWords(failure));
    else setCreateHeld(held);
  };

  /**
   * Edit: a standing crew offered opens in the Crew tab as it stands; a crew proposed is written
   * into the crew home first, and the card follows it there.
   */
  const edit = async () => {
    setRefused(null);
    if (offersStanding) {
      editStandingCrew(threadRef, crewId);
      return;
    }
    if (follows === null) {
      // Its press holds until the places are read (`placesUnread`): never a crew written without
      // the places its Mate named.
      if (places === null) return;
      const files = { files: renderCrewHome(definition) };
      setOpening(true);
      const written =
        crewCardWrite(crew.status) === "named"
          ? await commands.writeFiles(files)
          : (await commands.writeNewCrew(files)) !== null;
      setOpening(false);
      if (!written) {
        setRefused(crewPressFailedWords(commands.lastFailure()));
        return;
      }
    }
    openCrewTab(threadRef);
  };

  /** Use: the standing crew takes this card's goal, its run reporting to this conversation. */
  const takeStanding = async () => {
    if (snapshot === null) return;
    setRefused(null);
    const started = await start.press(async () => {
      const files = await commands.readFiles();
      const current = files === null ? undefined : parseCrewHome("crew", files.files).definition;
      // The brief written, saved and the run started as one job of the Mate's.
      return (
        current !== undefined &&
        (await commands.writeFiles(
          {
            files: renderCrewHome(withBrief(current, goal.title, goal.text)).filter(
              (file) => file.path === CREW_HOME_FILE || file.path === CREW_BRIEF_FILE,
            ),
          },
          [
            { _tag: "briefSave", apply: "nextTurn" },
            {
              ...startOf(),
              ask: ask.key,
              from: crewRunFrom(threadRef.threadId, task, item),
              ...(runsIn.draft === undefined ? {} : { draft: runsIn.draft }),
              // The lead is told to plan it as the run begins: now, or once the crew at work is done.
              goal: goal.title,
            },
          ],
        ))
      );
    });
    if (!started) setRefused(crewPressFailedWords(commands.lastFailure()));
  };

  /** A copy that could not be made: the Mate is asked to fix it, in this conversation. */
  const fixCopy = (handle: string) => {
    const row = snapshot?.crewmates.find((crewmate) => crewmate.handle === handle);
    if (row !== undefined) mateAsk.ask(crewFixCopyAsk(row.displayName, row.lane?.detail ?? null));
  };

  const where = useCrewWorkGoes(unheld && !start.starting, draft);
  const proposal: CrewProposal | null = !offers
    ? null
    : {
        name: standingShown ? (snapshot?.crew?.name ?? definition.name) : definition.name,
        kind: offersStanding ? "use" : "create",
        atWork: offersStanding && crewRunRead(snapshot).open,
        behind,
        seats,
        you: reviewer,
        jobs: step.kind === "propose" ? crewCardJobs(definition.members, providers) : null,
        held:
          draft?.held === true
            ? { words: draft.words, edit: false }
            : step.kind !== "propose" || plan === null
              ? null
              : plan.kind !== "ready"
                ? { words: plan.reason, edit: plan.kind === "edit" }
                : limitedBlocks
                  ? {
                      words: limited
                        .filter((agent) => agent.instead === null)
                        .map((agent) => crewAskLimitedWords(agent, limitClock.until))
                        .join(" "),
                      edit: true,
                    }
                  : null,
        where,
        missing:
          step.kind === "propose"
            ? [
                ...missing.map((agent) => crewAskMissingWords(agent, mateName)),
                // An agent whose plan is used up, with whom its crewmates start on instead.
                ...limited
                  .filter((agent) => agent.instead !== null)
                  .map((agent) => crewAskLimitedWords(agent, limitClock.until)),
              ]
            : [],
        signIns:
          signIn === null || step.kind !== "propose"
            ? []
            : missing.flatMap(({ agent }) =>
                agent.agentId === undefined ? [] : [{ agentId: agent.agentId, name: agent.name }],
              ),
        mateName,
        // While the Crew tab holds the crew, the card offers nothing the tab offers.
        acts: step.kind !== "edited" && access.reach({ kind: "crew" }) === null,
        inCrewTab: step.kind === "edited",
        opening,
        placesUnread: places === null,
      };
  // What a start with the crew that stands waits on the Mate for, as the crew says it before
  // any press; a crew still to be made has said nothing, and a card proposed again offers no start.
  const standingHeld =
    hold.kind !== "proposedAgain" && (offersStanding || ours)
      ? crewStartHeld(snapshot, ask.key, runsIn.draft !== undefined)
      : null;
  useCrewLandingRead(
    environmentId,
    snapshot?.crewId,
    standingHeld?.kind === "offMain" ? standingHeld.refusal : null,
  );
  const startHeld = (step.kind === "propose" ? createHeld : null) ?? standingHeld;
  const drawn = (taskWays: TaskWaysRead | undefined) => (
    <CrewRunChangeCard
      {...runActions}
      taskWays={taskWays}
      card={fresh ? null : run}
      copies={
        step.kind === "setup" && hold.kind !== "ended" && snapshot !== null
          ? {
              rows: setup.builders.map((copy) => ({
                handle:
                  snapshot.crewmates.find((row) => row.displayName === copy.mate.name)?.handle ??
                  copy.mate.id,
                name: copy.mate.name,
                state: copy.state,
                reason: copy.reason,
                gone: copy.gone,
              })),
              ...(snapshot.crew?.createdAt === undefined ? {} : { since: snapshot.crew.createdAt }),
            }
          : null
      }
      endedAt={endedAt}
      frame={frame}
      onPropose={(act) => {
        switch (act.kind) {
          case "create":
            return void createCrew();
          case "use":
            return void takeStanding();
          case "edit":
            return void edit();
          case "notNow":
          case "alone":
            return useCrewCardNotNow.getState().putOff(notNowKey);
          case "fixCopy":
            return fixCopy(act.handle);
          case "ship":
            return mateAsk.ask(crewShipAsk(act.refusal));
          case "move":
            return mateAsk.ask(crewLandingAsk(act.refusal));
          case "signIn":
            return signIn?.(act.agentId);
        }
      }}
      pressed={start.starting}
      where={where}
      proposal={proposal}
      // A press refused, or a start its Draft refused after it answered: said in place. What the
      // crew holds the start on is said with its press, and a press it refused adds nothing.
      refused={
        startHeld === null
          ? (refused ?? mateAsk.refused ?? crewStartRefused(snapshot, ask.key) ?? runRefused)
          : mateAsk.refused
      }
      held={startHeld}
      asked={mateAsk.asked}
      // A task whose report names a crew that is gone: its card outlives the crew.
      removed={taken.removed}
      unread={!taken.removed && (hold.kind === "unread" || read.status === null)}
      upNext={
        hold.kind === "upNext"
          ? {
              crew: snapshot?.crew?.name ?? definition.name,
              behind: hold.behind,
              key: snapshot?.upNext?.key,
            }
          : null
      }
      missed={hold.kind === "missed"}
      putOff={
        hold.kind === "proposedAgain"
          ? CREW_TASK_WORDS.proposedAgain
          : hold.kind === "offer" && step.kind === "told"
            ? step.words
            : null
      }
      takenAgain={chapter?.takenAgain}
      // A task taken from the Board keeps its own title; a chat's is its goal's first words.
      title={chapter?.title ?? goal.title}
      task={{
        key: `${environmentId}:${ask.key}`,
        chapterTask: chapter?.taskId ?? null,
        brief: goal.text,
      }}
    />
  );
  return (
    <>
      {/* In a taken Board task's chapter it is that task's one card: the task's ways are its. */}
      {chapter === null ? (
        drawn(undefined)
      ) : (
        <TaskHeadWays
          conversationId={threadRef.threadId}
          environmentId={environmentId}
          task={chapter.source}
          taskId={chapter.taskId}
        >
          {drawn}
        </TaskHeadWays>
      )}
      {dialog}
    </>
  );
}
