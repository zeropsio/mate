/**
 * An application's Board on its page: its box and every lane, read from HQ and
 * read again by the data layer as HQ's navigation says their tasks moved (`hqTaskBoardRefresh`),
 * and at its foot the sources its tasks come from — GitHub issues by label, a Slack or Discord
 * channel, webhooks, schedules — one row each, which opens its form, and *Add* to take tasks from
 * one more. Its head is the team line (`TeamLine`), and over its task sources the organization's
 * spend this month against its budget; the Mates themselves, and adding one, are the project
 * page's, with its other Mates. Project Settings shares the task source forms.
 *
 * An Owner or Admin sets up task sources. Other readers see the GitHub source.
 */
import { couldntRead } from "@t3tools/client-runtime/zerops/hq";
import { NO_MATE_ROWS, rowFace, rowName } from "~/zerops/mateRowFallback";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { appName } from "@t3tools/shared/hqGithub";
import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import { monthSpend } from "@t3tools/client-runtime/data";
import { useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { useAppIntake, useAutomatedKey } from "~/zerops/useAutomationSettings";
import {
  useAppTaskSource,
  useAppTaskStops,
  useBoardTaskWrites,
  useGithubApp,
  useOrgTaskSource,
} from "~/zerops/useTaskSourceSettings";
import {
  useBoardOffers,
  useMateFaces,
  useOpenTaskConversation,
  takenConversationsAtom,
  type BoardFace,
} from "~/zerops/useBoardTasks";
import { useOpenMate } from "~/zerops/useOpenMate";
import { openCrewTab } from "~/zerops/crew/crewTab";
import { useBoardCrewGive, useBoardTakeCrews } from "~/zerops/crew/useBoardCrewGive";
import { useZeropsCandidates } from "~/zerops/useZeropsCandidates";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { orgMateRows, projectMates } from "@t3tools/client-runtime/data/projections/mate";
import {
  projectDiscordDown,
  projectIntakeDown,
} from "@t3tools/client-runtime/data/projections/project";
import { Atom } from "effect/reactivity";
import { useAtomValue } from "@effect/atom-react";

import { Button } from "../../ui/button";
import { Loading } from "../../ui/loading";
import { Skeleton } from "../../ui/skeleton";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { appReaching } from "../../settings/automationSettings.logic";
import { mateAutomation, type MateAutomationLine } from "../SidebarMateRow.logic";
import { BoardLanes } from "./BoardList";
import { BoardPageHead } from "./BoardPageHead";
import { TaskSourcesView, SourcesChipWords } from "./TaskSourcesPage";
import type { BoardChangesView, BoardView } from "./boardView";
import {
  connectionMissing,
  sourceRows,
  sourcesChip,
  type SourceKind,
} from "./projectAutomation.logic";
import { AppChannelView, AppIntakeView, AppSchedulesView, AppWebhooksView } from "./sourceForms";
import { takeMenu, takeWriteOf } from "./takeMenu.logic";
import { taskRowPress, taskWordsPress } from "./taskBoard.logic";
import type { Board, BoardRow } from "@t3tools/client-runtime/data/projections/work";
import { takenConversationRoute } from "@t3tools/client-runtime/zerops/work/taskStatus";
import { useBoardRows } from "~/zerops/useBoardRows";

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
 * An application's Board, as both its pages read them: HQ's tasks of it with what its automated
 * Mates are on, and the way into a Mate.
 */
export function useAppBoard(groupId: string): {
  readonly board: BoardView;
  readonly onOpenMate: (projectId: string) => void;
} {
  const { pool } = usePool(groupId);
  const openMate = useOpenMate();
  const board = useTaskBoard(groupId, pool);
  return {
    board,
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

export function useBoardGlance(groupId: string): BoardGlance {
  const { pool } = usePool(groupId);
  const faces = useMateFaces();
  const { rows } = useBoardRows(groupId);
  const lanes = rows.state === "known" ? rows.board.lanes : null;
  return {
    progress: lanes?.progress ?? [],
    queued: lanes?.queued ?? [],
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
}) {
  if (sourcesPage === undefined) return <ProjectAutomationView board={board} changes={changes} />;
  return <ProjectSources groupId={groupId} name={name} page={sourcesPage} onGithub={onGithub} />;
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
  const reads = useSourceReads(groupId, automation);
  if (!automation) {
    if (reads.intake.read.intake === undefined) return <Loading label="Reading task sources" />;
    return <TaskSourcesView admin={undefined} onBoard={page.onBoard} sources={reads.sources} />;
  }
  return (
    <AdminSources
      groupId={groupId}
      reads={reads}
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
const NO_SOURCE_DOWN = Atom.make<ReturnType<typeof projectIntakeDown.derive>>(null);

/**
 * The pool: the project's automated Mates, as HQ places them, each with what it is on; and what
 * HQ's navigation says of the task each is on, by the task's id, for the board's live rows; and
 * whether the listing is read whole, so a pool of none is known to be none.
 */
function usePool(groupId: string): {
  readonly pool: ReadonlyArray<PoolMate>;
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
  const automated = useMemo(() => {
    const ids = new Set(
      (members ?? []).flatMap((member) =>
        member.automated && member.projectId !== null ? [member.projectId] : [],
      ),
    );
    return candidates
      .filter((candidate) => ids.has(candidate.project.id))
      .sort((a, b) =>
        rowName(mateRows, a.project.id).localeCompare(rowName(mateRows, b.project.id)),
      );
  }, [candidates, members, mateRows]);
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
  return { pool, complete: held.complete && members !== undefined };
}

/**
 * The application's Board: HQ's tasks of it, read while the section is drawn (and again by the
 * data layer as its Board revision or its pool's tasks move), live rows moving with navigation; the
 * organization's spend this month; who and which Mate each task names; and what the reader may do
 * with each task (`boardOffers`) — Take into one of their own Mates, Release, Done, Stop (asked in
 * its panel first) — each task's writes its own record (`appTaskWrites`), the one its conversation
 * reads too.
 */
function useTaskBoard(groupId: string, pool: ReadonlyArray<PoolMate>): BoardView {
  const { rows, again } = useBoardRows(groupId);
  const limits = useOrgTaskSource("hqTaskLimits");
  const navigate = useNavigate();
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
  const [asking, setAsking] = useState<string | null>(null);
  // The task whose words stand open in its panel, edited or told, and whether a save went since.
  const [words, setWords] = useState<{
    readonly taskId: string;
    readonly kind: "editing" | "telling";
    readonly sent: boolean;
  } | null>(null);
  const known = rows.state === "known" ? rows.board : null;
  const all = useMemo(() => (known === null ? [] : Object.values(known.lanes).flat()), [known]);
  // Where the Board's taken tasks' conversations open, from the Mates its own rows name.
  const takenConversations = useAtomValue(
    takenConversationsAtom(
      [
        ...new Set(
          all.flatMap((row) => (row.holder?.kind === "person" ? [row.holder.projectId] : [])),
        ),
      ]
        .sort()
        .join(","),
    ),
  );
  const openMate = useOpenMate();
  // The Board's first paint waits until HQ said where each merged task's change stands, so no row
  // moves lanes as that lands; a task that merges later stands merged until HQ answers for it.
  const [paintedFor, setPaintedFor] = useState<string | null>(null);
  const placed = rows.state === "known" && (paintedFor === groupId || rows.placed);
  if (placed && paintedFor !== groupId) setPaintedFor(groupId);
  const board = useMemo(() => {
    if (known === null || !placed) return null;
    // A task a person took opens at its card in the conversation this page holds it in.
    const opened = (laneRows: ReadonlyArray<BoardRow>) =>
      laneRows.map((row) => {
        const carried = takenConversations.get(row.id);
        return carried === undefined || row.holder?.kind !== "person"
          ? row
          : {
              ...row,
              route: takenConversationRoute(row.id, carried),
              conversationId: carried.conversationId,
            };
      });
    const lanes: Board["lanes"] = {
      queued: opened(known.lanes.queued),
      progress: opened(known.lanes.progress),
      review: opened(known.lanes.review),
      merged: opened(known.lanes.merged),
      live: opened(known.lanes.live),
      history: opened(known.lanes.history),
    };
    return { ...known, lanes };
  }, [known, placed, takenConversations]);
  const shownIds = useMemo(() => all.map((row) => row.id), [all]);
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
    appId: groupId,
    read:
      board !== null
        ? { state: "known", board }
        : rows.state === "failed"
          ? { state: "failed", words: couldntRead("its tasks", rows.words) }
          : rows.state === "none"
            ? { state: "none" }
            : { state: "reading" },
    // While its read is under way the head holds the meter's place, so it never jumps in.
    spend:
      limits.read.setting.state === "known"
        ? monthSpend(limits.read.setting.held)
        : limits.read.setting.state === "unread" || limits.read.setting.state === "reading"
          ? "reading"
          : null,
    onReadAgain: again,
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
            onApprove: (taskId) => {
              void writes?.approve(taskId);
            },
            onDismiss: (taskId) => {
              void writes?.dismiss(taskId);
            },
            onRetry: (taskId) => {
              void writes?.retry(taskId);
            },
            onHand: (taskId, mateProjectId) => {
              void writes?.hand(taskId, mateProjectId);
            },
            onTop: (taskId) => {
              void writes?.top(taskId);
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

/**
 * Every read of application `groupId`'s task sources, its rows (`sourceRows`) and which of them HQ
 * marks down: all of them for a reader who runs automation, else the GitHub intake alone.
 */
function useSourceReads(groupId: string, automation: boolean) {
  const intake = useAppIntake(groupId);
  const app = automation ? groupId : null;
  const slack = useAppTaskSource("hqAppSlack", app);
  const discord = useAppTaskSource("hqAppDiscord", app);
  const webhooks = useAppTaskSource("hqAppWebhooks", app);
  const schedules = useAppTaskSource("hqAppSchedules", app);
  const orgSlack = useOrgTaskSource("hqSlack", automation);
  const orgDiscord = useOrgTaskSource("hqDiscord", automation);
  const orgId = useAccountOrgId();
  const appKey = orgId === null ? null : { orgId, appId: groupId };
  const intakeDown = useProjection(projectIntakeDown, appKey, NO_SOURCE_DOWN);
  const discordDown = useProjection(projectDiscordDown, appKey, NO_SOURCE_DOWN);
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
    slack: automation ? slack.read.setting : WITHHELD,
    discord: automation ? discord.read.setting : WITHHELD,
    webhooks: automation ? webhooks.read.setting : WITHHELD,
    schedules: automation ? schedules.read.setting : WITHHELD,
    slackConnected: connected.slack,
    discordConnected: connected.discord,
  });
  return {
    intake,
    slack,
    discord,
    webhooks,
    schedules,
    orgSlack,
    intakeDown,
    discordDown,
    connected,
    sources,
  };
}

/**
 * The Board's head (`BoardPageHead`) with its sources segment at the end: its chip
 * (`sourcesChip`) over the same rows the page lists, a lone toggle that stands in the ink while
 * the sources page is open (`pressed`). A project with no source offers a quiet Add a task source
 * to a reader who may add one, and nothing to anyone else, so a head with no `line` either is
 * absent. While the sources are read the segment's place is held.
 */
export function BoardHead({
  groupId,
  line,
  pressed,
  onPress,
}: {
  readonly groupId: string;
  readonly line: ReactNode;
  readonly pressed: boolean;
  readonly onPress: () => void;
}) {
  const { automation } = viewerOffers(useZeropsSession());
  const { sources, intakeDown, discordDown } = useSourceReads(groupId, automation);
  const press = sources.reading ? (
    <Skeleton aria-hidden className="h-8 w-28" shape="pill" still />
  ) : sources.rows.length === 0 && !pressed ? (
    automation ? (
      <Button data-zerops-press="sources" onClick={onPress} size="sm" variant="ghost-muted">
        <PlusIcon />
        <span className="max-sm:hidden">Add a task source</span>
        <span className="sm:hidden">Source</span>
      </Button>
    ) : null
  ) : (
    <ToggleGroup
      onValueChange={onPress}
      size="segmented-body"
      value={pressed ? [SOURCES_VALUE] : []}
      variant="inked"
    >
      <Toggle data-zerops-press="sources" value={SOURCES_VALUE}>
        <SourcesChipWords
          chip={sourcesChip(sources.rows, {
            intake: intakeDown !== null,
            discord: discordDown !== null,
          })}
        />
      </Toggle>
    </ToggleGroup>
  );
  return <BoardPageHead actions={press} line={line} />;
}

const SOURCES_VALUE = "sources";

function AdminSources({
  groupId,
  name,
  onGithub,
  reads,
  page,
}: {
  readonly page: SourcesPage;
  readonly groupId: string;
  readonly name: string;
  /** The GitHub repositories the project mirrors to, by `owner/name`: where tasks can come from. */
  readonly onGithub: ReadonlyArray<string> | undefined;
  readonly reads: ReturnType<typeof useSourceReads>;
}) {
  const {
    intake,
    slack,
    discord,
    webhooks,
    schedules,
    orgSlack,
    intakeDown,
    discordDown,
    connected,
    sources,
  } = reads;
  const github = useGithubApp();
  // The app GitHub tells Mate through about the intake's repository.
  const reaching = appReaching(
    github.read.setting.state === "known" ? github.read.setting.held : null,
    intake.read.answer?.repo,
  );
  const githubApp = reaching === undefined ? undefined : appName(reaching);
  const navigate = useNavigate();
  const open = page.kind;
  // Read while the Slack channel's form is open: what its channel is picked from.
  const slackChannels = useOrgTaskSource(
    "hqSlackChannels",
    open === "slack" &&
      orgSlack.read.setting.state === "known" &&
      orgSlack.read.setting.held.connected,
  );
  const openSettings = () => {
    void navigate({ to: AUTOMATION_SETTINGS });
  };
  const choices = onGithub ?? [];
  const form = (kind: SourceKind) => {
    const missing = connectionMissing(kind, connected);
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
    switch (kind) {
      case "github":
        return (
          <ul className="grid">
            <AppIntakeView
              appId={groupId}
              choices={choices}
              down={intakeDown}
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
        return <AppChannelView choices={slackChannels} controls={slack} source="slack" />;
      case "discord":
        return <AppChannelView controls={discord} down={discordDown} source="discord" />;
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
          if (source === "slack") slack.again();
          else if (source === "discord") discord.again();
          else if (source === "webhook") webhooks.again();
          else if (source === "schedule") schedules.again();
        },
        onOpenSettings: openSettings,
      }}
      form={
        open === null
          ? undefined
          : { kind: open, body: form(open), onBack: () => page.onKind(null) }
      }
      onBoard={page.onBoard}
      sources={sources}
    />
  );
}

/**
 * The Board's page's list: the box and every lane. Where its tasks come from is its own page
 * (`TaskSourcesView`), opened from the Board's head.
 */
export function ProjectAutomationView({
  board,
  changes,
}: {
  readonly board: BoardView;
  readonly changes?: BoardChangesView | undefined;
}) {
  return (
    <section
      aria-label="Board"
      // The lanes keep the box rows' inset whether the box stands or not: nothing moves as it comes.
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8"
      data-zerops-surface="project-automation"
    >
      <BoardLanes board={board} changes={changes} />
    </section>
  );
}
