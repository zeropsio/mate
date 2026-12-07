/**
 * An application's Board on its page: its box and every lane, read from HQ and
 * read again by the data layer as HQ's navigation says their tasks moved (`hqTaskBoardRefresh`),
 * and at its foot the sources its tasks come from — GitHub issues by label, a Slack or Discord
 * channel, webhooks, schedules — one row each, which opens its form, and *Add* to take tasks from
 * one more. Its head names its pool (`PoolLine`): the automated Mates, which are free, and the
 * organization's spend this month against its budget; the Mates themselves, and adding one, are
 * the project page's, with its other Mates. Project Settings shares the task source forms.
 *
 * An Owner or Admin sets up task sources. Other readers see the GitHub source.
 */
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { appName } from "@t3tools/shared/hqGithub";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import {
  assignCandidateMateTints,
  changeStandingLine,
  mateShapeOf,
  projectNameInApp,
} from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import {
  shownMateVisibilitiesAtom,
  workReference,
  type NeedsYouItem,
} from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";

import { useAppIntake, useAutomatedKey } from "~/zerops/useAutomationSettings";
import {
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
  useBoardWaits,
  useGithubApp,
  useOrgTaskSource,
} from "~/zerops/useTaskSourceSettings";
import { useReleaseStanding, useStageStanding } from "~/zerops/useAppWork";
import { useMateTaskChangeStanding, useOpenTaskChanges } from "~/zerops/useTaskChangeStanding";
import {
  useBoardOffers,
  useMateFaces,
  useMatesWorking,
  useOpenTaskConversation,
  takenConversationsAtom,
  type BoardFace,
} from "~/zerops/useBoardTasks";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { useBoardNeedsYou, workAsksOf } from "~/zerops/useNeedsYou";
import { useOpenMate } from "~/zerops/useOpenMate";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useBoardCrewGive, useBoardTakeCrews } from "~/zerops/crew/useBoardCrewGive";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { hqMateVersionsAtom, hqPlacementsAtom } from "~/state/zerops";
import { useNowMs } from "~/zerops/useNowMs";
import { useAtomValue } from "@effect/atom-react";

import { Button } from "../../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../ui/dialog";
import { intakeRepoChoices } from "../../settings/automatedMatesSettings.logic";
import { appReaching } from "../../settings/automationSettings.logic";
import { MateFace } from "../primitives";
import { lineChangeKey } from "../system/projectLine.logic";
import { mateAutomation, type MateAutomationLine } from "../SidebarMateRow.logic";
import { BoardLanes } from "./BoardList";
import { BoardSources } from "./BoardSources";
import type { BoardChangesView, BoardView, Predicted, SourceControls } from "./boardView";
import {
  connectionMissing,
  poolMateLine,
  poolMateMark,
  sourceRows,
  type SourceKind,
  type SourceRow,
} from "./projectAutomation.logic";
import { AppChannelView, AppIntakeView, AppSchedulesView, AppWebhooksView } from "./sourceForms";
import { SpendMeterLine } from "./SpendMeterLine";
import { takeMenu, takeWriteOf } from "./takeMenu.logic";
import {
  boardOf,
  boardRead,
  heldOnItsChange,
  predictedBoard,
  spendMeter,
  taskRowPress,
  taskWordsPress,
  type BoardRow,
} from "./taskBoard.logic";

/** Where the organization's connections are set: Settings › Automation. */
const AUTOMATION_SETTINGS = "/settings/automation" as const;

/** One automated Mate of the pool, as its row draws it. */
export interface PoolMate {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId | undefined;
  /** What it is on, as HQ says it (`mateAutomation`): its row's line and face read it. */
  readonly automation: MateAutomationLine;
}

/**
 * An application's Board and its pool, as both its pages read them: HQ's tasks of it, the pool of
 * its automated Mates and what each is on — `poolKnown` once the listing is read whole, so a pool
 * of none is known to be none — and the way into a pool Mate.
 */
export function useAppBoard(groupId: string): {
  readonly board: BoardView;
  readonly waits: ReadonlyArray<NeedsYouItem>;
  readonly pool: ReadonlyArray<PoolMate>;
  readonly poolKnown: boolean;
  readonly onOpenMate: (projectId: string) => void;
} {
  const { pool, live, tasks, complete } = usePool(groupId);
  const intake = useAppIntake(groupId);
  const openMate = useOpenMate();
  const waits = useBoardNeedsYou(groupId);
  const board = useTaskBoard(
    groupId,
    live,
    predictedBoard(tasks, intake.read.intake?.waiting ?? 0, useTakenCount(groupId)),
    pool,
    waits,
  );
  return {
    board,
    waits,
    pool,
    poolKnown: pool.length > 0 || complete,
    onOpenMate: (projectId) => {
      openMate({ projectId });
    },
  };
}

/**
 * An application's Board at a glance, for its card on the Overview: what is under way (In progress)
 * and what nobody has started (Backlog), each task the row the Board makes of it (`boardOf`), from
 * HQ's tasks of the application as the card read them, and nothing the other lanes need: where a
 * merged change went, the spend, the reader's offers.
 */
export interface BoardGlance {
  readonly progress: ReadonlyArray<BoardRow>;
  readonly queued: ReadonlyArray<BoardRow>;
  /** A Mate's face by its project: a pool Mate's, or a person's own; `undefined` unknown. */
  readonly faceOf: (projectId: string) => BoardFace | undefined;
}

/** HQ's tasks of an application, as the Board reads them (`boardOf`). */
export type BoardTasks = Parameters<typeof boardOf>[0];

export function useBoardGlance(groupId: string, tasks: BoardTasks): BoardGlance {
  const { pool, live } = usePool(groupId);
  const faces = useMateFaces();
  const { user, activeOrganization } = useZeropsSession();
  const personName = useHqPersonNames(activeOrganization?.id);
  const nowMs = useNowMs();
  const working = useMatesWorking(tasks, faces);
  const viewerId = user?.id;
  const inLine = pool.length > 0;
  const { lanes } = useMemo(
    () =>
      boardOf(tasks, nowMs, {
        appId: groupId,
        inLine,
        live,
        viewerId,
        personName,
        mateName: (projectId) => faces.get(projectId)?.name,
        working,
      }),
    [tasks, nowMs, groupId, inLine, live, viewerId, personName, faces, working],
  );
  return {
    progress: lanes.progress,
    queued: lanes.queued,
    faceOf: (projectId) => {
      const mate = pool.find((each) => each.projectId === projectId);
      return mate ?? faces.get(projectId);
    },
  };
}

/**
 * The project's task sources, with the lanes when drawn on the Board. An Owner or Admin can
 * open each source's form; other readers see the sources HQ lets them read.
 */
export function ProjectAutomation({
  groupId,
  name,
  repos,
  board,
  changes,
}: {
  readonly groupId: string;
  /** The project's name; undefined while the listing has not named it. */
  readonly name: string | undefined;
  /** Its repositories, where GitHub issues come from once one mirrors there; undefined unread. */
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
}) {
  const { automation } = viewerOffers(useZeropsSession());
  const intake = useAppIntake(groupId);
  if (!automation) {
    const { rows, withheld } = sourceRows({
      intake: intake.read.intake,
      slack: WITHHELD,
      discord: WITHHELD,
      webhooks: WITHHELD,
      schedules: WITHHELD,
      slackConnected: undefined,
      discordConnected: undefined,
    });
    return (
      <ProjectAutomationView
        board={board}
        changes={changes}
        sources={{ rows, reading: intake.read.intake === undefined, withheld }}
      />
    );
  }
  return (
    <AdminAutomation
      board={board}
      changes={changes}
      groupId={groupId}
      intake={intake}
      name={name ?? "This project"}
      repos={repos}
    />
  );
}

/**
 * How many tasks people took for their own Mates in the application, as navigation carries them on
 * each Mate's row: how many rows In progress will hold while the Board reads.
 */
function useTakenCount(groupId: string): number {
  const placements = useAtomValue(hqPlacementsAtom);
  let count = 0;
  if (placements !== null)
    for (const placement of placements.values())
      if (placement.appId === groupId) count += placement.mate?.taken?.length ?? 0;
  return count;
}

/**
 * How many automated Mates the project has, for what is offered to run on them; `null` while the
 * listing, read only in part, may still hold one.
 */
export function useAutomatedMateCount(groupId: string): number | null {
  const { mates, complete } = useAutomatedMatePool(groupId);
  return mates.length > 0 || complete ? mates.length : null;
}

/** Whether the listing has finished can distinguish a full pool from its first arrivals. */
function useAutomatedMatePool(groupId: string) {
  const { pool, complete } = usePool(groupId);
  return { mates: pool, complete };
}

const WITHHELD = { state: "withheld" } as const;

/**
 * The pool: the project's automated Mates, as HQ places them, each with what it is on; and what
 * HQ's navigation says of the task each is on — by the task's id, for the board's live rows, and
 * as a list, for how many rows the board will hold while it reads; and whether the listing is
 * read whole, so a pool of none is known to be none.
 */
function usePool(groupId: string): {
  readonly pool: ReadonlyArray<PoolMate>;
  readonly live: ReadonlyMap<string, HqNavigationMateTask>;
  readonly tasks: ReadonlyArray<HqNavigationMateTask | null>;
  readonly complete: boolean;
} {
  const { listing } = useZeropsCandidates();
  const key = useAutomatedKey();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidates = held.rows;
  const tints = useMemo(() => assignCandidateMateTints(candidates), [candidates]);
  const automated = useMemo(
    () =>
      candidates
        .filter(
          (candidate) =>
            candidate.project.hq?.appId === groupId &&
            candidate.project.hq.mate?.automated === true,
        )
        .sort((a, b) => projectNameInApp(a.project).localeCompare(projectNameInApp(b.project))),
    [candidates, groupId],
  );
  const pool = automated.map((candidate) => {
    const tint = tints.get(candidate.project.id) ?? "slate";
    return {
      projectId: candidate.project.id,
      name: projectNameInApp(candidate.project),
      tint,
      shape: mateShapeOf(candidate.project, tint),
      automation: mateAutomation(candidate.project.hq?.mate, key) ?? { task: null },
    };
  });
  const tasks = automated.map((candidate) => candidate.project.hq?.mate?.task ?? null);
  // One map while the listing holds the same: the board's rows are made again only as it moves.
  const live = useMemo(
    () =>
      new Map(
        automated.flatMap((candidate) => {
          const task = candidate.project.hq?.mate?.task;
          return task == null ? [] : [[task.id, task] as const];
        }),
      ),
    [automated],
  );
  return { pool, live, tasks, complete: held.complete };
}

/**
 * How the ended lanes and the held tasks last landed, per application, while this page lives:
 * navigation names only each Mate's latest task and counts no held one, so the next read's
 * placeholders take their sizes from the last answer.
 */
const landed = new Map<
  string,
  {
    readonly merged: number;
    readonly mergedMore: boolean;
    readonly live: number;
    readonly liveMore: boolean;
    readonly done: number;
    readonly doneMore: boolean;
    readonly stopped: number;
    readonly stoppedMore: boolean;
    /**
     * Its tasks that wait for others, a need of theirs broken or not (Backlog): HQ's navigation
     * does not count them, so the next read's placeholders take them from the last answer.
     */
    readonly held: number;
  }
>();

/** The placeholders while the Board reads: navigation's counts, with what the last answer held. */
function predictedFor(groupId: string, predicted: Predicted): Predicted {
  const last = landed.get(groupId);
  if (last === undefined) return predicted;
  return {
    ...predicted,
    queued: predicted.queued + last.held,
    merged: last.merged,
    mergedMore: last.mergedMore,
    live: last.live,
    liveMore: last.liveMore,
    done: last.done,
    doneMore: last.doneMore,
    stopped: last.stopped,
    stoppedMore: last.stoppedMore,
  };
}

/**
 * The application's Board: HQ's tasks of it, read while the section is drawn (and again by the
 * data layer as its Board revision or its pool's tasks move), live rows moving with navigation; the
 * organization's spend this month; who and which Mate each task names; and what the reader may do
 * with each task (`boardOffers`) — Take into one of their own Mates, Release, Done, Stop (asked in
 * its panel first) — each task's writes its own record (`appTaskWrites`), the one its conversation
 * reads too.
 */
function useTaskBoard(
  groupId: string,
  live: ReadonlyMap<string, HqNavigationMateTask>,
  predicted: Predicted,
  pool: ReadonlyArray<PoolMate>,
  waits: ReadonlyArray<NeedsYouItem>,
): BoardView {
  const tasks = useAppTaskSource("hqAppTasks", groupId);
  const { asksYou: answers } = useBoardWaits(groupId);
  const waitingTasks = useMemo(
    () =>
      new Set(
        waits.flatMap((item) => {
          if (item.kind !== "work" && item.kind !== "board") return [];
          const { task } = workReference(item.sourceKey);
          return task === null ? [] : [task];
        }),
      ),
    [waits],
  );
  const asks = useMemo(() => workAsksOf(waits), [waits]);
  const { changes } = useHqAppDetail(groupId);
  const changeLabels = useMemo(
    () =>
      new Map(
        changes?.map((change) => [
          lineChangeKey({ repository: change.repo, number: change.number }),
          changeStandingLine(change)?.numberLabel ?? `#${change.number}`,
        ]),
      ),
    [changes],
  );
  const released = useReleaseStanding(groupId);
  const onStage = useStageStanding(groupId);
  const limits = useOrgTaskSource("hqTaskLimits");
  // HQ holds a Mate on its open change only where it runs a version before its change per task.
  const versions = useAtomValue(hqMateVersionsAtom);
  const nowMs = useNowMs();
  const navigate = useNavigate();
  const viewerId = useZeropsSession().user?.id;
  const { activeOrganization } = useZeropsSession();
  const personName = useHqPersonNames(activeOrganization?.id);
  const faces = useMateFaces();
  const offers = useBoardOffers(groupId);
  const writes = useBoardTaskWrites(groupId);
  // The reader's Mates a Take may open in, whose crews it offers: only those are held open.
  const takeable = useMemo(
    () =>
      [...new Set(Object.values(offers?.tasks ?? {}).flatMap((offer) => offer.takeInto))].sort(),
    [offers],
  );
  const takeCrews = useBoardTakeCrews(takeable);
  const crewGive = useBoardCrewGive(groupId);
  const openConversation = useOpenTaskConversation();
  const takenConversations = useAtomValue(takenConversationsAtom);
  const [asking, setAsking] = useState<string | null>(null);
  // The task whose words stand open in its panel, edited or told, and whether a save went since.
  const [words, setWords] = useState<{
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null>(null);
  const setting = tasks.read.setting;
  const openChanges = useOpenTaskChanges(groupId);
  const held = setting.state === "known" ? setting.held : null;
  const working = useMatesWorking(held, faces);
  // Whether each Mate a taken task's crew works in opens for the reader, as HQ says it.
  const crewMates = useMemo(
    () =>
      [
        ...new Set(
          held?.flatMap((task) =>
            task.taker?.kind === "person" && task.progress != null
              ? [task.taker.mateProjectId]
              : [],
          ),
        ),
      ]
        .sort()
        .join(","),
    [held],
  );
  const crewOpens = useAtomValue(shownMateVisibilitiesAtom(crewMates));
  const openMate = useOpenMate();
  // The Board's first paint waits until HQ said where each merged task's change stands, so no row
  // moves lanes as that lands; a task that merges later stands merged until HQ answers for it.
  const [paintedFor, setPaintedFor] = useState<string | null>(null);
  const placed =
    held !== null &&
    (paintedFor === groupId ||
      held.every((task) => task.state !== "merged" || released(task) !== undefined));
  if (placed && paintedFor !== groupId) setPaintedFor(groupId);
  const board = useMemo(() => {
    if (held === null || !placed) return null;
    const made = boardOf(held, nowMs, {
      appId: groupId,
      inLine: pool.length > 0,
      live,
      openChanges,
      answers,
      waitingTasks,
      asks,
      changeLabels,
      released,
      onStage,
      held: (projectId) => heldOnItsChange(versions[projectId]),
      viewerId,
      personName,
      mateName: (projectId) => faces.get(projectId)?.name,
      working,
      takenConversation: (taskId) => takenConversations.get(taskId),
      mateOpens: (projectId) => crewOpens[projectId] === "open",
    });
    landed.set(groupId, {
      merged: Math.min(made.lanes.merged.length, made.shown.merged),
      mergedMore: made.lanes.merged.length > made.shown.merged,
      live: Math.min(made.lanes.live.length, made.shown.live),
      liveMore: made.lanes.live.length > made.shown.live,
      done: Math.min(made.lanes.done.length, made.shown.done),
      doneMore: made.lanes.done.length > made.shown.done,
      stopped: Math.min(made.lanes.stopped.length, made.shown.stopped),
      stoppedMore: made.lanes.stopped.length > made.shown.stopped,
      held: made.lanes.queued.filter((row) => row.status === "held").length,
    });
    return made;
  }, [
    held,
    placed,
    nowMs,
    groupId,
    live,
    openChanges,
    answers,
    waitingTasks,
    asks,
    changeLabels,
    released,
    onStage,
    versions,
    viewerId,
    personName,
    faces,
    working,
    takenConversations,
    crewOpens,
    pool.length,
  ]);
  const shownIds = useMemo(() => (held === null ? [] : held.map((task) => task.id)), [held]);
  const stops = useAppTaskStops(groupId, shownIds);
  const poolFaces = useMemo(
    () => new Map(pool.map((mate) => [mate.projectId, mate] as const)),
    [pool],
  );
  const mateName = (projectId: string) => faces.get(projectId)?.name ?? "Your Mate";
  const takeMenuOf = (taskId: string) =>
    takeMenu({
      takeInto: offers?.tasks?.[taskId]?.takeInto ?? [],
      mateName,
      crewsOf: (projectId) => takeCrews.get(projectId)?.crews,
    });
  return {
    read:
      board !== null
        ? { state: "known", board }
        : setting.state === "failed"
          ? { state: "failed", words: couldntRead("its tasks", setting.words) }
          : setting.state === "withheld"
            ? { state: "none" }
            : { state: "reading", predicted: predictedFor(groupId, predicted) },
    spend: limits.read.setting.state === "known" ? spendMeter(limits.read.setting.held) : null,
    onReadAgain: tasks.again,
    onOpen: (route) => {
      void navigate({ href: route });
    },
    onOpenConversation: openConversation,
    onOpenCrew: (projectId) => {
      openMate({ projectId }, (conversation) => {
        openCrewTab(conversation);
      });
    },
    faceOf: (projectId) => poolFaces.get(projectId) ?? faces.get(projectId),
    verbs:
      offers === undefined
        ? undefined
        : {
            offerOf: (taskId) => offers.tasks?.[taskId],
            takeMenuOf,
            pressOf: (taskId) =>
              taskRowPress({
                taskId,
                asking,
                action: takeWriteOf(crewGive.givingOf(taskId), stops.stops[taskId]),
              }),
            onAsk: (taskId) => {
              setAsking(taskId);
            },
            onKeep: () => {
              setAsking(null);
            },
            onStop: (taskId) => {
              setAsking(null);
              stops.stop(taskId);
            },
            onTake: (taskId, mateProjectId) => {
              crewGive.forget(taskId);
              void writes?.take(taskId, mateProjectId);
            },
            onGive: (taskId, mateProjectId, crewId) => {
              const menu = takeMenuOf(taskId);
              const crew =
                menu.kind === "menu"
                  ? menu.mates
                      .find((mate) => mate.projectId === mateProjectId)
                      ?.crews.find((each) => each.crewId === crewId)
                  : undefined;
              const environmentId = takeCrews.get(mateProjectId)?.environmentId;
              if (crew === undefined || environmentId === undefined) return;
              crewGive.give(
                taskId,
                { environmentId, crewId, mateProjectId, mateName: mateName(mateProjectId) },
                crew.start,
              );
            },
            onRelease: (taskId) => {
              void writes?.release(taskId);
            },
            onDone: (taskId) => {
              void writes?.done(taskId);
            },
            onRetry: (taskId) => {
              void writes?.retry(taskId);
            },

            onDropNeed: (taskId, neededId) => {
              void writes?.dropNeed(taskId, neededId);
            },
            wordsOf: (taskId) =>
              taskWordsPress({ taskId, open: words, action: stops.stops[taskId] }),
            onWords: (taskId, kind) => {
              setWords({ taskId, kind, sent: false });
            },
            onWordsClose: () => {
              setWords(null);
            },
            onSaveWords: (taskId, request) => {
              setWords({ taskId, kind: "editing", sent: true });
              void writes?.edit(taskId, request).then((task) => {
                // Saved: its words stand in the Board's row already; the fields close.
                if (task !== null)
                  setWords((now) =>
                    now?.taskId === taskId && now.kind === "editing" ? null : now,
                  );
              });
            },
          },
  };
}

function AdminAutomation({
  groupId,
  name,
  repos,
  intake,
  board,
  changes,
}: {
  readonly board: BoardView;
  readonly changes: BoardChangesView | undefined;
  readonly groupId: string;
  readonly name: string;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly intake: ReturnType<typeof useAppIntake>;
}) {
  const slack = useAppTaskSource("hqAppSlack", groupId);
  const discord = useAppTaskSource("hqAppDiscord", groupId);
  const webhooks = useAppTaskSource("hqAppWebhooks", groupId);
  const schedules = useAppTaskSource("hqAppSchedules", groupId);
  const github = useGithubApp();
  // The app GitHub tells Mate through about the intake's repository.
  const reaching = appReaching(
    github.read.setting.state === "known" ? github.read.setting.held : null,
    intake.read.answer?.repo,
  );
  const githubApp = reaching === undefined ? undefined : appName(reaching);
  const orgSlack = useOrgTaskSource("hqSlack");
  const orgDiscord = useOrgTaskSource("hqDiscord");
  const navigate = useNavigate();
  const [open, setOpen] = useState<SourceKind | null>(null);
  // Read while the Slack channel's dialog is open: what its channel is picked from.
  const slackChannels = useOrgTaskSource(
    "hqSlackChannels",
    open === "slack" &&
      orgSlack.read.setting.state === "known" &&
      orgSlack.read.setting.held.connected,
  );
  const connected = {
    slack:
      orgSlack.read.setting.state === "known" ? orgSlack.read.setting.held.connected : undefined,
    discord:
      orgDiscord.read.setting.state === "known"
        ? orgDiscord.read.setting.held.connected
        : undefined,
  };
  const sources = sourceRows({
    intake: intake.read.intake,
    slack: slack.read.setting,
    discord: discord.read.setting,
    webhooks: webhooks.read.setting,
    schedules: schedules.read.setting,
    slackConnected: connected.slack,
    discordConnected: connected.discord,
  });
  const openSettings = () => {
    setOpen(null);
    void navigate({ to: AUTOMATION_SETTINGS });
  };
  const choices = intakeRepoChoices(repos);
  return (
    <>
      <ProjectAutomationView
        changes={changes}
        admin={{
          sources: {
            onTakeFrom: setOpen,
            onEdit: (row) => {
              setOpen(row.kind === "failed" ? row.source : row.kind);
            },
            onReadAgain: (source) => {
              if (source === "slack") slack.again();
              else if (source === "discord") discord.again();
              else if (source === "webhook") webhooks.again();
              else if (source === "schedule") schedules.again();
            },
            onOpenSettings: openSettings,
          },
        }}
        board={board}
        sources={sources}
      />
      {open === null ? null : (
        <SourceDialog
          kind={open}
          onClose={() => {
            setOpen(null);
          }}
        >
          {(() => {
            const missing = connectionMissing(open, connected);
            if (missing !== null)
              return (
                <div className="grid gap-3">
                  <p className="text-body text-foreground">{missing}</p>
                  <div>
                    <Button onClick={openSettings} size="sm" variant="secondary">
                      Open Settings › Automation
                    </Button>
                  </div>
                </div>
              );
            switch (open) {
              case "github":
                return (
                  <ul className="grid">
                    <AppIntakeView
                      appId={groupId}
                      choices={choices}
                      githubApp={githubApp}
                      name={name}
                      onSet={intake.set}
                      onStop={intake.stop}
                      read={intake.read}
                      reposRead={repos !== undefined}
                    />
                  </ul>
                );
              case "slack":
                return <AppChannelView choices={slackChannels} controls={slack} source="slack" />;
              case "discord":
                return <AppChannelView controls={discord} source="discord" />;
              case "webhook":
                return <AppWebhooksView controls={webhooks} name={name} />;
              case "schedule":
                return <AppSchedulesView controls={schedules} name={name} />;
            }
          })()}
        </SourceDialog>
      )}
    </>
  );
}

const DIALOG_WORDS: Record<SourceKind, { readonly title: string; readonly description: string }> = {
  github: {
    title: "Take tasks from GitHub issues",
    description:
      "Issues carrying the label on one of the project's GitHub repositories become tasks for its automated Mates.",
  },
  slack: {
    title: "Take tasks from a Slack channel",
    description:
      "A message that mentions Mate in the channel becomes a task; its thread follows it.",
  },
  discord: {
    title: "Take tasks from a Discord channel",
    description: "`/mate` in the channel starts a task in a thread the bot opens.",
  },
  webhook: {
    title: "Webhooks",
    description:
      "Anything that can send a signed request starts a task: POST JSON with title and body, signed with the webhook's secret.",
  },
  schedule: {
    title: "Schedules",
    description: "A brief the project's automated Mates get as a task each time it is due.",
  },
};

export function SourceDialog({
  kind,
  onClose,
  children,
}: {
  readonly kind: SourceKind;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const words = DIALOG_WORDS[kind];
  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      open
    >
      <DialogPopup data-zerops-surface="project-source-dialog">
        <DialogHeader>
          <DialogTitle>{words.title}</DialogTitle>
          <DialogDescription>{words.description}</DialogDescription>
        </DialogHeader>
        <DialogPanel>{children}</DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** A pool Mate's face in the Board's head (`poolMateMark`), its activity read live. */
function PoolFace({
  mate,
  held,
  onOpen,
}: {
  readonly mate: PoolMate;
  readonly held: boolean;
  readonly onOpen: (projectId: string) => void;
}) {
  const activity = useAtomValue(mateActivityAtom(mate.projectId));
  const placement = useAtomValue(hqPlacementsAtom, (placements) => placements?.get(mate.projectId));
  const linkedStanding = useMateTaskChangeStanding(placement?.appId ?? null, placement?.mate?.task);
  const { task } = mate.automation;
  const automation =
    task === null ? mate.automation : { ...mate.automation, task: { ...task, linkedStanding } };
  return (
    <PoolFaceView
      held={held}
      mate={{ ...mate, automation }}
      onOpen={onOpen}
      working={activity?.kind === "working"}
    />
  );
}

/** Its face opens it; its name and what it is on are its tooltip. */
function PoolFaceView({
  mate,
  working,
  held,
  onOpen,
}: {
  readonly mate: PoolMate;
  readonly working: boolean;
  readonly held: boolean;
  readonly onOpen: (projectId: string) => void;
}) {
  return (
    <Button
      aria-label={`${mate.name}: ${poolMateLine(mate.automation, working)}`}
      data-zerops-surface="project-automation-mate"
      onClick={() => {
        onOpen(mate.projectId);
      }}
      shape="round"
      size="icon-xs"
      variant="ghost"
    >
      <MateFace
        shape={mate.shape}
        size={20}
        state={poolMateMark({ working, task: mate.automation.task, held })}
        tint={mate.tint}
      />
    </Button>
  );
}

/**
 * The Board's pool, under its title: its automated Mates' faces, each opening its Mate and saying
 * whether it is free (`poolMateMark`), then the organization's spend this month as a meter
 * (`SpendMeterLine`). A Board with none has no line under its title.
 */
export function PoolLine({
  pool,
  board,
  onOpenMate,
  workingOf,
}: {
  readonly pool: ReadonlyArray<PoolMate>;
  readonly board: BoardView;
  readonly onOpenMate: (projectId: string) => void;
  /** Which pool Mates work, supplied by the harness. */
  readonly workingOf?: ((projectId: string) => boolean) | undefined;
}) {
  const held = new Set(
    (board.read.state === "known" ? board.read.board.blocked : []).map(
      ({ projectId }) => projectId,
    ),
  );
  // No automated Mate works the Board: its head is its title and New task alone.
  if (pool.length === 0) return null;
  return (
    <span className={POOL_LINE} data-zerops-surface="board-pool">
      <span className="-ms-1 flex flex-none">
        {pool.map((mate) =>
          workingOf === undefined ? (
            <PoolFace
              held={held.has(mate.projectId)}
              key={mate.projectId}
              mate={mate}
              onOpen={onOpenMate}
            />
          ) : (
            <PoolFaceView
              held={held.has(mate.projectId)}
              key={mate.projectId}
              mate={mate}
              onOpen={onOpenMate}
              working={workingOf(mate.projectId)}
            />
          ),
        )}
      </span>
      {board.spend === null ? null : <SpendMeterLine spend={board.spend} />}
    </span>
  );
}

/** The pool line's box: as tall as a face's press, so its words never move the page as it lands. */
const POOL_LINE = "flex min-h-6 min-w-0 items-center gap-2";

/** The pool line's room, held while the pool or the lanes are read: nothing it would take back. */
export function PoolLineHeld() {
  return <span aria-hidden="true" className={POOL_LINE} data-zerops-surface="board-pool-held" />;
}

/**
 * What the reader may set up on the Board's page: for an Owner or Admin, the sources. Absent:
 * they read it.
 */
export interface AutomationControls {
  readonly sources?: SourceControls | undefined;
}

/**
 * The Board's page's list: the box and every lane, then where its tasks come from — drawn once the
 * lanes and the sources have both been read, so the foot never stands under lanes still held.
 */
export function ProjectAutomationView({
  board,
  changes,
  admin,
  sources,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  readonly admin?: AutomationControls | undefined;
  readonly sources?: {
    readonly rows: ReadonlyArray<SourceRow>;
    readonly reading: boolean;
    readonly withheld: boolean;
  };
}) {
  const landed = boardRead(board.read, changes?.sections, board.versions);
  return (
    <section
      aria-label="Board"
      // The lanes keep the box rows' inset whether the box stands or not: nothing moves as it comes.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8"
      data-zerops-surface="project-automation"
    >
      <BoardLanes board={board} changes={changes} />
      {/* Where its tasks come from, set off from its lanes. */}
      {sources === undefined || sources.reading || !landed ? null : (
        <div className="mt-6 grid min-w-0 grid-cols-[minmax(0,1fr)] empty:hidden">
          <BoardSources admin={admin?.sources} sources={sources} />
        </div>
      )}
    </section>
  );
}
