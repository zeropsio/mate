/**
 * An application's Board on its own page, `/group/$groupId/board`: the project's pill standing on
 * the Board over it (`ProjectPagePill`), then the head, which, like the project page's, repeats neither
 * the way up nor the name the pill already gives: the pool where an automated Mate works it
 * (`PoolLine`) and Task sources and New task at its end. Task sources is a toggle in that place, a
 * segment that stands in the ink while pressed over its page (`?sub=sources`), where a second
 * press or Esc gives the lanes back (`sourcesToggle`). Then the whole Board (`ProjectAutomation`). The work picked in `?work=<Work key>` (HQ's: `t:<task>`, or
 * `c:<repo>:<n>` once it made a change in Mate) opens in its one sheet over the page (`WorkSheet`), which never moves for it:
 * the task's own before any change, the change's (the one the chat opens) after, so a link or reload
 * restores it. The page stands in the project page's column, centred at its width, so its head
 * stays where the project page's tabs were. Esc closes the sheet and gives the keyboard back to
 * its row.
 */
import {
  projectBoardHistory,
  projectRepositories,
  type BoardHistory,
} from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { Atom } from "effect/reactivity";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { liveVersions } from "@t3tools/client-runtime/zerops";
import { unreadChangesWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { useNavigate } from "@tanstack/react-router";
import { changeWorkKey, taskWorkKey, workReference } from "@t3tools/shared/hqWork";

import { useProjectFlows } from "~/zerops/projectFlows";
import { useNowMs } from "~/zerops/useNowMs";
import { useCloseReview, useShownReview } from "~/zerops/review";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { ProjectPagePill } from "../ProjectPagePill";

import { Text } from "../../ui/text";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { StatusPage } from "../../ui/status-page";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { githubHoldLocation } from "../gitMirror.logic";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import type { BoardChangesView, BoardView } from "./boardView";
import { NewBoardTask } from "./NewBoardTask";
import { ProjectAutomation, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import { SOURCES_WORDS } from "./projectAutomation.logic";
import { sourcesToggle, type SourcesAt } from "./boardSearch";
import { useWorkSheetWide, WorkSheetCard, type ReviewWide } from "../review/WorkSheet";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { boardRows, TaskWorkSheet, type BoardChangeRef, type ChangeSheet } from "./TaskSheet";
import { taskSheetChange } from "./taskBoard.logic";
import { useAppChanges } from "./useAppChanges";
import { useProjectName } from "~/zerops/projectDoor";
import { placePageLocation } from "../../settingsNext/settingsNext.logic";
import { useWayPlaces } from "../workWay/useWayPlaces";
import { boardMates, boardOfMate } from "./boardMate.logic";
import { BoardWay } from "./BoardWay";

/** The one value of the head's Task sources segment. */
const SOURCES_VALUE = "sources";
/** The Board's history before its pages are read: nothing beyond the detail. */
const NO_BOARD_HISTORY = Atom.make<BoardHistory>({
  changes: [],
  unread: undefined,
  liveMore: false,
  releases: [],
  releasesMore: false,
});

/** The page's column: wide enough for the Backlog's column beside the other lanes (`BoardLanes`). */
const COLUMN = "max-w-[calc(var(--container-6xl)_-_3rem)]";

export function BoardPage({
  groupId,
  work,
  onWork,
  sources,
  onSources,
  mate,
  onMate,
}: {
  readonly groupId: string;
  /** The Mate whose work alone it shows, from the address; `null`: everyone's. */
  readonly mate: string | null;
  /** Shows one Mate's work alone, or everyone's (`null`), in the address. */
  readonly onMate: (mate: string | null) => void;
  /** The work picked, by HQ's Work key, from the address; `null`: none. */
  readonly work: string | null;
  /** Picks a work, by its Work key, or none, in the address. */
  readonly onWork: (work: string | null) => void;
  /** The Task sources page from the address, its form open for one kind; `null`: the Board. */
  readonly sources: SourcesAt;
  /** Opens the Task sources page, one kind's form on it, or the Board again (`null`). */
  readonly onSources: (next: SourcesAt) => void;
}) {
  const toggle = sourcesToggle(sources);
  const name = useProjectName(groupId);
  const appIds = useMemo(() => [groupId], [groupId]);
  const { flows, groupsRead } = useProjectFlows(appIds);
  const flow = flows.get(groupId);
  const orgId = useAccountOrgId();
  const { onGithub } = useProjection(
    projectRepositories,
    orgId === null ? null : { orgId, appId: groupId },
    UNREAD_REPOSITORIES,
  );
  const { board, waits, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  // The Merged lane's heading offers the next release while one waits or is on its way, or says
  // in HQ's words why none is offered.
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  const detail = useHqAppDetail(groupId);
  // The version Live holds, and what the Board reads of Live beyond the detail: every live change,
  // a page at a time, and the versions older than its newest ten, as many pages as the reader asked.
  const [pickedVersion, setPickedVersion] = useState<string | null>(null);
  const [livePages, setLivePages] = useState(1);
  const [releasePages, setReleasePages] = useState(0);
  const releases = flow?.releases;
  const history = useProjection(
    projectBoardHistory,
    orgId === null
      ? null
      : { orgId, appId: groupId, livePages, since: pickedVersion, releasePages },
    NO_BOARD_HISTORY,
  );
  const brought = useMemo(
    () => (history.live === undefined ? undefined : new Map(Object.entries(history.live.brought))),
    [history.live],
  );
  // Live's heading picks among the versions production ran, from the release history.
  const nowMs = useNowMs(false);
  const versions = useMemo(
    () =>
      releases === undefined
        ? undefined
        : liveVersions(
            [
              ...releases,
              ...history.releases.map((release) => ({
                tag: release.tag,
                verdict: release.state,
                standing: undefined,
                taggedAt: release.at,
              })),
            ],
            nowMs,
          ),
    [releases, history.releases, nowMs],
  );
  const navigate = useNavigate();
  // One sheet stands over the Board at a time, whichever opened last: picked work closes a review
  // open over the page, and a review opened over it (the Merged lane's release, a door in the
  // menu) takes the picked work's place.
  const closeReview = useCloseReview();
  const pickWork = (next: string | null) => {
    if (next !== null) closeReview();
    onWork(next);
  };
  const pickChange = (number: number) => pickWork(changeWorkKey(number));
  const shownReview = useShownReview();
  const reviewOpened = useEffectEvent(() => {
    if (work !== null) onWork(null);
  });
  useEffect(() => {
    if (shownReview !== null) reviewOpened();
  }, [shownReview]);
  const { read, stages, mateOf } = useAppChanges(
    groupId,
    detail,
    waits,
    board.faceOf,
    history.changes,
  );
  // Until HQ's navigation says the application, its releases and where its work ends are read, and
  // the changes with them.
  const navigationRead = flow !== undefined || groupsRead;
  const picked = work === null ? null : workReference(work);
  // The picked work's sheet, over the page: each work opens at the right edge.
  const wide = useWorkSheetWide(work);
  const rows = boardRows(board);
  // A change's key names the task that made it, where one did.
  const task =
    picked?.task ??
    (picked?.change == null
      ? null
      : ([...rows.values()].find((row) => taskSheetChange(row)?.number === picked.change)?.id ??
        null));
  const view: BoardView = {
    ...board,
    selected: task,
    // A task's key until it made a change in Mate; that change's from then on (HQ's Work key).
    onPick: (id) => {
      const row = rows.get(id);
      const made = row === undefined ? undefined : taskSheetChange(row);
      if (made === undefined) pickWork(taskWorkKey(id));
      else pickChange(made.number);
    },
    ...(release.offered || release.releasing || release.reason !== undefined ? { release } : {}),
    ...(!navigationRead || versions === undefined || versions.length === 0 ? {} : { versions }),
    history: {
      picked: pickedVersion,
      onPick: setPickedVersion,
      brought,
      unread: history.unread,
      onShowEarlier: () => {
        if (history.liveMore) setLivePages((pages) => pages + 1);
      },
      versionsMore: history.releasesMore,
      onShowEarlierVersions: () => {
        if (history.releasesMore) setReleasePages((pages) => pages + 1);
      },
    },
  };
  const changes: BoardChangesView = {
    read:
      navigationRead || read.state === "reading"
        ? read
        : { state: "reading", sections: read.sections },
    stages,
    failure:
      flow?.changesFailure ?? detail.failure?.message ?? unreadChangesWords(detail.unreadChanges),
    reconnecting: detail.reconnecting,
    appId: groupId,
    mateOf,
    // A change no task made opens in the Board's one sheet too, by its Work key.
    onOpenChange: ({ number }) => pickChange(number),
    onReconnectGithub: (hold) => void navigate(githubHoldLocation(groupId, hold)),
  };
  // Whose work it shows: the Mates with work on it to pick from, and the Board for the one picked.
  const mates = boardMates(view.read, changes.read.sections).flatMap((projectId) => {
    const face = view.faceOf?.(projectId) ?? mateOf(projectId);
    return face === undefined
      ? []
      : [{ projectId, name: face.name, tint: face.tint ?? "slate", shape: face.shape }];
  });
  const shown = boardOfMate(view, changes, mate);
  const places = useWayPlaces(groupId);
  const pill = <ProjectPagePill groupId={groupId} page="board" projectName={name} />;
  // HQ refuses this project to the reader: the page says so, and draws no Board under it.
  if (detail.failure?.kind === "denied")
    return (
      <ZeropsHostedFrame pill={pill} width="full">
        <StatusPage data-board="denied" title="You can't open this Board">
          {detail.failure.message}
        </StatusPage>
      </ZeropsHostedFrame>
    );
  return (
    <ZeropsHostedFrame pill={pill} width="full">
      <BoardPageView
        board={view}
        wide={wide}
        pool={
          // Its room is held until the pool and the lanes are read: which Mates are free is said
          // once, never taken back. Where no automated Mate works the Board, nothing stands there,
          // read or not.
          poolKnown && pool.length === 0 ? undefined : !poolKnown ||
            view.read.state === "reading" ||
            changes.read.state === "reading" ? (
            <PoolLineHeld />
          ) : (
            <PoolLine board={view} onOpenMate={onOpenMate} pool={pool} />
          )
        }
        list={
          <ProjectAutomation
            board={shown.board}
            changes={shown.changes}
            groupId={groupId}
            head={(way) => (
              <BoardWay
                mates={mates}
                merged={release.carries ?? null}
                onPick={onMate}
                onPlace={(place) => {
                  if (place.page !== undefined)
                    void navigate(placePageLocation(groupId, place.page));
                }}
                picked={mate}
                places={places}
                way={way}
              />
            )}
            name={name}
            onGithub={onGithub}
            sourcesPage={
              sources === null
                ? undefined
                : {
                    kind: sources.kind,
                    onKind: (kind) => onSources({ kind }),
                    onBoard: () => onSources(null),
                  }
            }
          />
        }
        newTask={
          <span className="flex items-center gap-2">
            {/* A lone segment on its track; pressed, it stands in the ink,
                so the open sources page reads as the chosen one at a glance. */}
            <ToggleGroup
              onValueChange={() => onSources(toggle.next)}
              size="segmented-body"
              value={toggle.pressed ? [SOURCES_VALUE] : []}
              variant="inked"
            >
              <Toggle value={SOURCES_VALUE}>{SOURCES_WORDS.name}</Toggle>
            </ToggleGroup>
            {/* Keyed by the application: no draft follows the person to another one. */}
            <NewBoardTask appId={groupId} key={groupId} />
          </span>
        }
        change={task === null && picked?.change != null ? { number: picked.change } : undefined}
        changeSheet={(change, close) => (
          <ZeropsChangeReview
            onClose={close}
            target={{
              kind: "change",
              groupId,
              number: change.number,
              builtMs: change.builtMs,
            }}
            titleId={undefined}
          />
        )}
        onClose={() => {
          onWork(null);
        }}
      />
    </ZeropsHostedFrame>
  );
}

/** The page drawn: its head, the list, and the picked work's sheet over it. */
export function BoardPageView({
  newTask,
  pool,
  list,
  board,
  change,
  changeSheet,
  wide,
  onClose,
}: {
  /** The head's actions: Task sources and New task (`NewBoardTask`). */
  readonly newTask: ReactNode;
  /** The head's line: the Board's pool (`PoolLine`). */
  readonly pool?: ReactNode;
  /** The Board's list with its task sources. */
  readonly list: ReactNode;
  readonly board: BoardView;
  /** A change picked that no task on the Board made. */
  readonly change?: BoardChangeRef | undefined;
  /**
   * A change in Mate as its sheet, the one the chat opens; absent where the page cannot read
   * changes (a harness), so a task's own sheet stands for it.
   */
  readonly changeSheet?: ChangeSheet | undefined;
  /** The sheet's width, its page's. */
  readonly wide: ReviewWide;
  readonly onClose: () => void;
}) {
  const rows = boardRows(board);
  const row = board.selected == null ? undefined : rows.get(board.selected);
  const body = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  // The row the sheet was opened from gets the keyboard back as it closes.
  const close = () => {
    const id = board.selected;
    onClose();
    if (id == null) return;
    requestAnimationFrame(() => {
      body.current
        ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(id)}"] [role=option]`)
        ?.focus();
    });
  };
  useRevealPicked(body, row?.id);
  // The task's sheet is the one it opens as (`TaskWorkSheet`); a change no task made, its own.
  const made = row === undefined ? change : taskSheetChange(row);
  const sheetKey = made === undefined ? row?.id : `#${String(made.number)}`;
  const sheet =
    row !== undefined ? (
      <WorkSheetCard key={sheetKey} label={row.title} wide={wide}>
        <TaskWorkSheet
          board={board}
          changeSheet={changeSheet}
          headingRef={heading}
          onClose={close}
          row={row}
          rows={rows}
        />
      </WorkSheetCard>
    ) : change !== undefined && changeSheet !== undefined ? (
      <WorkSheetCard key={sheetKey} label="Change" wide={wide}>
        {changeSheet(change, close)}
      </WorkSheetCard>
    ) : null;
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [row?.id]);
  return (
    <div
      className="min-w-0"
      data-zerops-surface="board-page"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || sheet === null || event.defaultPrevented) return;
        // Escape in a field or a menu is theirs.
        if (
          event.target instanceof HTMLElement &&
          event.target.closest("input, textarea, [role=menu]")
        )
          return;
        event.preventDefault();
        close();
      }}
    >
      <div className={`mx-auto flex w-full min-w-0 flex-col gap-6 ${COLUMN}`}>
        <BoardPageHead actions={newTask} pool={pool} />
        <div className="flex min-w-0 flex-col" ref={body}>
          {list}
        </div>
      </div>
      {sheet}
    </div>
  );
}

/**
 * The Board's head under its pill: the pool, then the Board's actions at the line's end. No trail
 * and no title: the pill names the project and the Board, and its project part is the way up.
 */
export function BoardPageHead({
  pool,
  actions,
}: {
  /** The Board's pool (`PoolLine`); absent where no automated Mate works the Board. */
  readonly pool?: ReactNode;
  /** Task sources and New task (`NewBoardTask`). */
  readonly actions: ReactNode;
}) {
  return (
    <div className="flex min-h-8 min-w-0 items-start gap-3">
      <Text className="min-w-0 flex-1" render={<div />} variant="description">
        {pool}
      </Text>
      <div className="flex min-h-8 shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}

/** The picked task's row, brought into view once as the page opens at it (a link, a reload). */
function useRevealPicked(element: React.RefObject<HTMLElement | null>, id: string | undefined) {
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || id === undefined) return;
    revealed.current = true;
    element.current
      ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [element, id]);
}
