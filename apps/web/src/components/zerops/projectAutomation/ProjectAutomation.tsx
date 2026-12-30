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
import { NO_MATE_ROWS, rowFace, rowName } from "~/zerops/mateRowFallback";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { appName } from "@t3tools/shared/hqGithub";
import type { HqNavigationMateTask } from "@t3tools/shared/hqStream";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { changeStandingLine } from "@t3tools/client-runtime/zerops";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { monthSpend, shownMateVisibilitiesAtom } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { Suspense, useMemo, useState, type ReactNode } from "react";

import { openCodeChanges } from "~/components/chat/draftlessPanel";

import { useAppIntake, useAutomatedKey } from "~/zerops/useAutomationSettings";
import {
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
  useGithubApp,
  useOrgTaskSource,
} from "~/zerops/useTaskSourceSettings";
import { useReleaseStanding, useStageStanding } from "~/zerops/useAppWork";
import { useMateTaskChangeStanding } from "~/zerops/useTaskChangeStanding";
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
import { useAppNeedsYou, type AppNeedsYou } from "~/zerops/useNeedsYou";
import { useOpenMate } from "~/zerops/useOpenMate";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useCrewOnTask } from "~/zerops/crew/useBoardCrewGive";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { hqPlacementsAtom } from "~/state/zerops";
import { useNowMs } from "~/zerops/useNowMs";
import { usePutBackInLine } from "~/zerops/useComposerTask";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { orgMateRows, projectMates } from "@t3tools/client-runtime/data/projections/mate";
import { slackRefusal } from "../../settings/taskSourcesSettings.logic";
import { SourceReading } from "../../settings/SourceReading";
import { Atom } from "effect/reactivity";
import { useAtomValue } from "@effect/atom-react";

import { appLazy } from "../../../lib/appChunks";
import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { appReaching } from "../../settings/automationSettings.logic";
import { MateFace } from "../primitives";
import { lineChangeKey } from "../system/ChangeRow.logic";
import { mateAutomation, type MateAutomationLine } from "../SidebarMateRow.logic";
import { BoardLanes, type BoardWayFacts } from "./BoardList";
import type { NewTaskAt } from "./NewBoardTask";
import { TaskSourcesView } from "./TaskSourcesPage";
import type { BoardChangesView, BoardView } from "./boardView";
import {
  connectionMissing,
  poolMateLine,
  poolMateMark,
  sourceRows,
  webhookDisplay,
  type SourceKind,
} from "./projectAutomation.logic";
import { SpendMeterLine } from "./SpendMeterLine";
import { useTaskTake } from "./useTaskTake";
import { boardOf, taskRowPress, taskWordsPress, type BoardRow } from "./taskBoard.logic";

/** A source's form is drawn on a press, never on the first screen: its code comes in the background. */
const sourceForms = () => import("./sourceForms");
const AppIntakeView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppIntakeView })),
);
const AppChannelView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppChannelView })),
);
const AppWebhooksView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppWebhooksView })),
);
const AppSchedulesView = appLazy(() =>
  sourceForms().then((forms) => ({ default: forms.AppSchedulesView })),
);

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
  readonly waits: AppNeedsYou;
  readonly pool: ReadonlyArray<PoolMate>;
  readonly poolKnown: boolean;
  readonly onOpenMate: (projectId: string) => void;
} {
  const { pool, live, complete } = usePool(groupId);
  const openMate = useOpenMate();
  const waits = useAppNeedsYou(groupId);
  const board = useTaskBoard(groupId, live, pool, waits);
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
 * An application's Board at a glance, for its card on the Overview: what is under way (Drafts)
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

/** Where the Board's Task sources page stands: its form open for one kind, or the list. */
export interface SourcesPage {
  readonly kind: SourceKind | null;
  readonly onKind: (kind: SourceKind | null) => void;
  readonly onBoard: () => void;
}

/**
 * The Board's list, or its Task sources page where the address opens it (`sourcesPage`). An Owner
 * or Admin opens each source's form there; other readers see the sources HQ lets them read.
 */
export function ProjectAutomation({
  groupId,
  name,
  onGithub,
  board,
  changes,
  sourcesPage,
  head,
  newTask,
}: {
  readonly groupId: string;
  /** The project's name; undefined while the listing has not named it. */
  readonly name: string | undefined;
  /** Its repositories, where GitHub issues come from once one mirrors there; undefined unread. */
  /** The GitHub repositories the project mirrors to, by `owner/name`: where tasks can come from. */
  readonly onGithub: ReadonlyArray<string> | undefined;
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  readonly sourcesPage?: SourcesPage | undefined;
  /** What stands over the lanes (`BoardLanes`' head), and over the sources page without the drawing. */
  readonly head?: ((way: BoardWayFacts | null | undefined) => ReactNode) | undefined;
  /** New task as it stands at a place (`BoardLanes`). */
  readonly newTask?: ((at: NewTaskAt) => ReactNode) | undefined;
}) {
  if (sourcesPage === undefined)
    return <ProjectAutomationView board={board} changes={changes} head={head} newTask={newTask} />;
  return (
    <div className="grid min-w-0 gap-12">
      {head?.(undefined)}
      <ProjectSources groupId={groupId} name={name} page={sourcesPage} onGithub={onGithub} />
    </div>
  );
}

function ProjectSources({
  groupId,
  name,
  onGithub,
  page,
}: {
  readonly groupId: string;
  readonly name: string | undefined;
  /** The GitHub repositories the project mirrors to, by `owner/name`: where tasks can come from. */
  readonly onGithub: ReadonlyArray<string> | undefined;
  readonly page: SourcesPage;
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
    if (intake.read.intake === undefined) return <Loading label="Reading task sources" />;
    return (
      <TaskSourcesView admin={undefined} onBoard={page.onBoard} sources={{ rows, withheld }} />
    );
  }
  return (
    <AdminSources
      groupId={groupId}
      intake={intake}
      name={name ?? "This project"}
      page={page}
      onGithub={onGithub}
    />
  );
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

const NO_MATES = Atom.make<ReturnType<typeof projectMates.derive>>(undefined);

/**
 * The pool: the project's automated Mates, as HQ places them, each with what it is on; and what
 * HQ's navigation says of the task each is on, by the task's id, for the board's live rows; and
 * whether the listing is read whole, so a pool of none is known to be none.
 */
function usePool(groupId: string): {
  readonly pool: ReadonlyArray<PoolMate>;
  readonly live: ReadonlyMap<string, HqNavigationMateTask>;
  readonly complete: boolean;
} {
  const { listing } = useZeropsCandidates();
  const key = useAutomatedKey();
  const held = useMemo(() => heldCandidates(listing), [listing]);
  const candidates = held.rows;
  // The application's automated Mates are HQ's list (`projectMates`), each drawn from its row.
  const orgId = useAccountOrgId();
  const members = useProjection(projectMates, orgId === null ? null : { orgId, groupId }, NO_MATES);
  const mateRows = useProjection(orgMateRows, orgId, NO_MATE_ROWS);
  const automatedIds = useMemo(
    () =>
      new Set(
        (members ?? []).flatMap((member) =>
          member.automated && member.projectId !== null ? [member.projectId] : [],
        ),
      ),
    [members],
  );
  const automated = useMemo(
    () =>
      candidates
        .filter((candidate) => automatedIds.has(candidate.project.id))
        .sort((a, b) =>
          rowName(mateRows, a.project.id).localeCompare(rowName(mateRows, b.project.id)),
        ),
    [candidates, automatedIds, mateRows],
  );
  const pool = automated.map((candidate) => {
    const { tint, shape } = rowFace(mateRows, candidate.project.id);
    return {
      projectId: candidate.project.id,
      name: rowName(mateRows, candidate.project.id),
      tint,
      shape,
      automation: mateAutomation(candidate.project.hq?.mate, key) ?? { task: null },
    };
  });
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
  // The pool is HQ's automated Mates: where HQ names none, it is none, whatever the listing
  // still reads; where it names some, it is whole once the listing is.
  return {
    pool,
    live,
    complete: members !== undefined && (automatedIds.size === 0 || held.complete),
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
  pool: ReadonlyArray<PoolMate>,
  { answers, asks, tasks: waitingTasks }: AppNeedsYou,
): BoardView {
  const tasks = useAppTaskSource("hqAppTasks", groupId);
  const { changes } = useHqAppDetail(groupId);
  const changeLabels = useMemo(
    () =>
      new Map(
        changes?.map((change) => [
          lineChangeKey({ number: change.number }),
          changeStandingLine(change)?.numberLabel ?? `#${change.number}`,
        ]),
      ),
    [changes],
  );
  const released = useReleaseStanding(groupId);
  const onStage = useStageStanding(groupId);
  const limits = useOrgTaskSource("hqTaskLimits");
  const nowMs = useNowMs();
  const navigate = useNavigate();
  const viewerId = useZeropsSession().user?.id;
  const { activeOrganization } = useZeropsSession();
  const personName = useHqPersonNames(activeOrganization?.id);
  const faces = useMateFaces();
  const offers = useBoardOffers(groupId);
  const writes = useBoardTaskWrites(groupId);
  const openConversation = useOpenTaskConversation();
  const [asking, setAsking] = useState<string | null>(null);
  // The task whose words stand open in its panel, edited or told, and whether a save went since.
  const [words, setWords] = useState<{
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null>(null);
  const setting = tasks.read.setting;
  const held = setting.state === "known" ? setting.held : null;
  const shownIds = useMemo(() => (held === null ? [] : held.map((task) => task.id)), [held]);
  // Take, as every place a task stands offers it; also whether each Mate holding a task is at work.
  const take = useTaskTake(groupId, { taskIds: shownIds, held });
  // Put back in line, on a task that ended stopped or dropped: its put stands in the task's press.
  const putBack = usePutBackInLine(groupId, held);
  const { takeable, working, takeMenuOf } = take;
  // The crew of the reader's Mate that holds each row's task, which the row and its sheet name.
  const crewOnOf = useCrewOnTask(takeable);
  // Where the Board's taken tasks' conversations open, from the Mates its own rows name.
  const takenConversations = useAtomValue(
    takenConversationsAtom(
      [
        ...new Set(
          held?.flatMap((task) =>
            task.taker?.kind === "person" ? [task.taker.mateProjectId] : [],
          ),
        ),
      ]
        .sort()
        .join(","),
    ),
  );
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
    return boardOf(held, nowMs, {
      appId: groupId,
      inLine: pool.length > 0,
      live,
      answers,
      waitingTasks,
      asks,
      changeLabels,
      released,
      onStage,
      viewerId,
      personName,
      mateName: (projectId) => faces.get(projectId)?.name,
      working,
      takenConversation: (taskId) => takenConversations.get(taskId),
      mateOpens: (projectId) => crewOpens[projectId] === "open",
    });
  }, [
    held,
    placed,
    nowMs,
    groupId,
    live,
    answers,
    waitingTasks,
    asks,
    changeLabels,
    released,
    onStage,
    viewerId,
    personName,
    faces,
    working,
    takenConversations,
    crewOpens,
    pool.length,
  ]);
  const stops = useAppTaskStops(groupId, shownIds);
  const poolFaces = useMemo(
    () => new Map(pool.map((mate) => [mate.projectId, mate] as const)),
    [pool],
  );
  return {
    appId: groupId,
    read:
      board !== null
        ? {
            state: "known",
            board,
            unread: setting.state === "known" ? setting.unread : undefined,
          }
        : setting.state === "failed"
          ? { state: "failed", words: couldntRead("its tasks", setting.words) }
          : setting.state === "withheld"
            ? { state: "none" }
            : { state: "reading" },
    spend: limits.read.setting.state === "known" ? monthSpend(limits.read.setting.held) : null,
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
    onOpenCode: (projectId) => {
      openMate({ projectId }, (conversation) => {
        openCodeChanges(conversation);
      });
    },
    faceOf: (projectId) => poolFaces.get(projectId) ?? faces.get(projectId),
    crewOnOf,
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
                action: putBack.writeOf(taskId) ?? take.writeOf(taskId),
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
            onTake: take.onTake,
            onGive: take.onGive,
            onRelease: (taskId) => {
              void writes?.release(taskId);
            },
            onDone: (taskId) => {
              void writes?.done(taskId);
            },
            onApprove: (taskId, wordsMark) => {
              void writes?.approve(taskId, wordsMark);
            },
            onDismiss: (taskId) => {
              void writes?.dismiss(taskId);
            },
            onRetry: (taskId) => {
              void writes?.retry(taskId);
            },

            onDropNeed: (taskId, neededId) => {
              void writes?.dropNeed(taskId, neededId);
            },
            onPutBack: putBack.press,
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

function AdminSources({
  groupId,
  name,
  onGithub,
  intake,
  page,
}: {
  readonly page: SourcesPage;
  readonly groupId: string;
  readonly name: string;
  /** The GitHub repositories the project mirrors to, by `owner/name`: where tasks can come from. */
  readonly onGithub: ReadonlyArray<string> | undefined;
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
  const open = page.kind;
  // Read while the Slack channel's form is open: what its channel is picked from.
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
  const refusal =
    orgSlack.read.setting.state === "known" ? slackRefusal(orgSlack.read.setting.held) : undefined;
  const sources = sourceRows({
    refusal,
    intake: intake.read.intake === null ? intake.read.answer : intake.read.intake,
    slack: slack.read.setting,
    discord: discord.read.setting,
    webhooks: webhookDisplay(webhooks.read).setting,
    schedules: schedules.read.setting,
    slackConnected: connected.slack,
    discordConnected: connected.discord,
  });
  if (open === null && sources.reading && sources.rows.length === 0)
    return <Loading label="Reading task sources" />;
  const openSettings = () => {
    void navigate({ to: AUTOMATION_SETTINGS });
  };
  const choices = onGithub ?? [];
  const form = (kind: SourceKind) => {
    const missing = connectionMissing(kind, connected);
    if (missing !== null) {
      const reading = sources.rows.find((row) => row.kind === kind)?.reading;
      return (
        <div className="grid gap-3">
          {reading && <SourceReading reading={reading} />}
          <p className="text-body text-foreground">{missing}</p>
          <div>
            <Button onClick={openSettings} size="sm" variant="secondary">
              Open Settings › Automation
            </Button>
          </div>
        </div>
      );
    }
    switch (kind) {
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
              reposRead={onGithub !== undefined}
            />
          </ul>
        );
      case "slack":
        return (
          <AppChannelView
            choices={slackChannels}
            controls={slack}
            refusal={refusal}
            source="slack"
          />
        );
      case "discord":
        return <AppChannelView controls={discord} source="discord" />;
      case "webhook":
        return <AppWebhooksView controls={webhooks} name={name} />;
      case "schedule":
        return <AppSchedulesView controls={schedules} name={name} />;
    }
  };
  return (
    <TaskSourcesView
      admin={{
        onTakeFrom: page.onKind,
        onEdit: (row) => {
          page.onKind(row.kind === "failed" ? row.source : row.kind);
        },
        onReadAgain: (source) => {
          if (source === "slack") {
            slack.again();
            orgSlack.again();
          } else if (source === "discord") {
            discord.again();
            orgDiscord.again();
          } else if (source === "webhook") webhooks.again();
          else if (source === "schedule") schedules.again();
        },
        onOpenSettings: openSettings,
      }}
      form={
        open === null
          ? undefined
          : {
              kind: open,
              body: (
                <Suspense fallback={<Loading label="Reading task sources" />}>
                  {form(open)}
                </Suspense>
              ),
              onBack: () => page.onKind(null),
            }
      }
      onBoard={page.onBoard}
      sources={sources}
    />
  );
}

/** A pool Mate's face in the Board's head (`poolMateMark`), its activity read live. */
function PoolFace({
  mate,
  onOpen,
}: {
  readonly mate: PoolMate;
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
  onOpen,
}: {
  readonly mate: PoolMate;
  readonly working: boolean;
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
        state={poolMateMark({ working, task: mate.automation.task })}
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
  // No automated Mate works the Board: its head is its title and New task alone.
  if (pool.length === 0) return null;
  return (
    <span className={POOL_LINE} data-zerops-surface="board-pool">
      <span className="-ms-1 flex flex-none">
        {pool.map((mate) =>
          workingOf === undefined ? (
            <PoolFace key={mate.projectId} mate={mate} onOpen={onOpenMate} />
          ) : (
            <PoolFaceView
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
 * The Board's page's list: the box and every lane. Where its tasks come from is its own page
 * (`TaskSourcesView`), opened from the Board's head.
 */
export function ProjectAutomationView({
  board,
  changes,
  head,
  newTask,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
  /** What stands over the lanes (`BoardLanes`' head). */
  readonly head?: ((way: BoardWayFacts | null | undefined) => ReactNode) | undefined;
  /** New task as it stands at a place (`BoardLanes`). */
  readonly newTask?: ((at: NewTaskAt) => ReactNode) | undefined;
}) {
  return (
    <section
      aria-label="Board"
      // The lanes keep the box rows' inset whether the box stands or not: nothing moves as it comes.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8"
      data-zerops-surface="project-automation"
    >
      <BoardLanes board={board} changes={changes} head={head} newTask={newTask} />
    </section>
  );
}
