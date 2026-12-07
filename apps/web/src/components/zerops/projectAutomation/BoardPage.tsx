/**
 * An application's Board on its own page, `/group/$groupId/board`: the title and New task, with
 * the pool under them where an automated Mate works it (`PoolLine`), then the whole
 * Board (`ProjectAutomation`). The work picked in `?work=<Work key>` (HQ's: `t:<task>`, or
 * `c:<repo>:<n>` once it made a change in Mate) opens in its one sheet over the page (`WorkSheet`), which never moves for it:
 * the task's own before any change, the change's with the task's folds after, so a link or reload
 * restores it. The page stands in the project page's column, centred at its width, so its trail and
 * title stay where the project page's were. Esc closes the sheet and gives the keyboard back to
 * its row.
 */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from "react";

import { liveVersions } from "@t3tools/client-runtime/zerops";
import { useNavigate } from "@tanstack/react-router";
import { changeWorkKey, taskWorkKey, workReference } from "@t3tools/shared/hqWork";

import { useProjectFlows } from "~/zerops/projectFlows";
import { useNowMs } from "~/zerops/useNowMs";
import { useOpenReview } from "~/zerops/review";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";

import { PageHeader } from "../../ui/page-header";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { PageTrail, usePageTrail } from "../system";
import { githubConnectLocation } from "../gitMirror.logic";
import { useGroupName } from "../ZeropsGroupDetail";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import type { BoardChangesView, BoardView } from "./boardView";
import { NewBoardTask } from "./NewBoardTask";
import { ProjectAutomation, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import { useWorkSheetWide, WorkSheetCard, type ReviewWide } from "../review/WorkSheet";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { boardRows, LiveTaskSheet, TaskSheet, TaskWorkFolds } from "./TaskSheet";
import { useAppChanges } from "./useAppChanges";

/** The page's column: the project page's (`Page`'s `page` width less its gutters). */
const COLUMN = "max-w-[calc(var(--container-4xl)_-_3rem)]";

export function BoardPage({
  groupId,
  work,
  onWork,
}: {
  readonly groupId: string;
  /** The work picked, by HQ's Work key, from the address; `null`: none. */
  readonly work: string | null;
  /** Picks a work, by its Work key, or none, in the address. */
  readonly onWork: (work: string | null) => void;
}) {
  const name = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name }, here: "Board" });
  const appIds = useMemo(() => [groupId], [groupId]);
  const { flows } = useProjectFlows(appIds);
  const flow = flows.get(groupId);
  const { board, waits, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  // The Merged lane's heading offers the next release while one waits or is on its way.
  const release = useReleaseOffer(groupId, flow?.productionRelease);
  // Live's heading picks among the versions production ran, from the release history.
  const releases = flow?.releases;
  const nowMs = useNowMs(false);
  const versions = useMemo(
    () => (releases === undefined ? undefined : liveVersions(releases, nowMs)),
    [releases, nowMs],
  );
  const detail = useHqAppDetail(groupId);
  const openReview = useOpenReview();
  const navigate = useNavigate();
  const { sections, stages, mateOf, goesLive } = useAppChanges(
    groupId,
    detail,
    waits,
    board.faceOf,
  );
  const picked = work === null ? null : workReference(work);
  // The picked work's sheet, over the page: each work opens at the right edge.
  const wide = useWorkSheetWide(work);
  const rows = boardRows(board);
  // A change's key names the task that made it, where one did.
  const task =
    picked?.task ??
    (picked?.change == null
      ? null
      : ([...rows.values()].find(
          (row) =>
            row.change?.work?.repo === picked.change?.repo &&
            row.change?.work?.number === picked.change?.number,
        )?.id ?? null));
  const view: BoardView = {
    ...board,
    selected: task,
    // A task's key until it made a change in Mate; that change's from then on (HQ's Work key).
    onPick: (id) => {
      const made = rows.get(id)?.change?.work;
      onWork(made === undefined ? taskWorkKey(id) : changeWorkKey(made.repo, made.number));
    },
    goesLive,
    ...(release.offered || release.releasing ? { release } : {}),
    ...(versions === undefined || versions.length === 0 ? {} : { versions }),
  };
  const changes: BoardChangesView = {
    sections,
    stages,
    failure: flow?.changesFailure ?? detail.failure?.message,
    mateOf,
    onOpenChange: ({ repository, number }, from) =>
      openReview({ kind: "change", groupId, repository, number }, { from }),
    onReconnectGithub: (repo) => void navigate(githubConnectLocation(groupId, repo)),
  };
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        board={view}
        wide={wide}
        pool={
          // Its room is held until the pool and the lanes are read: which Mates are free is said
          // once, never taken back. Where no automated Mate works the Board, nothing stands there,
          // read or not.
          poolKnown && pool.length === 0 ? undefined : !poolKnown ||
            view.read.state === "reading" ? (
            <PoolLineHeld />
          ) : (
            <PoolLine board={view} onOpenMate={onOpenMate} pool={pool} />
          )
        }
        list={
          <ProjectAutomation
            board={view}
            changes={changes}
            groupId={groupId}
            name={name}
            repos={flow?.codeRepos ?? flow?.repos}
          />
        }
        newTask={
          // Keyed by the application: no draft follows the person to another one.
          <NewBoardTask appId={groupId} key={groupId} />
        }
        change={task === null && picked?.change != null ? picked.change : undefined}
        changeSheet={(change, folds, close) => (
          <ZeropsChangeReview
            onClose={close}
            target={{ kind: "change", groupId, repository: change.repo, number: change.number }}
            task={folds}
            titleId={undefined}
          />
        )}
        onClose={() => {
          onWork(null);
        }}
        taskSheet={LiveTaskSheet}
        trail={<PageTrail trail={trail} />}
      />
    </ZeropsHostedFrame>
  );
}

/** A change in Mate, as the sheet it is: its repository and number. */
export interface BoardChangeRef {
  readonly repo: string;
  readonly number: number;
}

/** The page drawn: its head, the list, and the picked work's sheet over it. */
export function BoardPageView({
  trail,
  newTask,
  pool,
  list,
  board,
  change,
  changeSheet,
  taskSheet: TaskSheetView = TaskSheet,
  wide,
  onClose,
}: {
  readonly trail: ReactNode;
  /** The New task action (`NewBoardTask`). */
  readonly newTask: ReactNode;
  /** The line under the title: the Board's pool (`PoolLine`). */
  readonly pool?: ReactNode;
  /** The Board's list with its task sources. */
  readonly list: ReactNode;
  readonly board: BoardView;
  /** A change picked that no task on the Board made. */
  readonly change?: BoardChangeRef | undefined;
  /**
   * A change in Mate as its sheet, with its task's folds where a task made it; absent where the
   * page cannot read changes (a harness), so a task's own sheet stands for it.
   */
  readonly changeSheet?:
    | ((change: BoardChangeRef, task: ReactNode, onClose: () => void) => ReactNode)
    | undefined;
  /** A task's own sheet: the product's reads its Now (`LiveTaskSheet`); a harness draws it bare. */
  readonly taskSheet?: ComponentType<Omit<ComponentProps<typeof TaskSheet>, "work">> | undefined;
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
  const made = row?.change?.work ?? change;
  const sheet =
    made !== undefined && changeSheet !== undefined ? (
      <WorkSheetCard
        key={`c:${made.repo}:${String(made.number)}`}
        label={row?.title ?? "Change"}
        wide={wide}
      >
        {changeSheet(
          made,
          row === undefined ? undefined : <TaskWorkFolds board={board} row={row} rows={rows} />,
          close,
        )}
      </WorkSheetCard>
    ) : row === undefined ? null : (
      <WorkSheetCard key={row.id} label={row.title} wide={wide}>
        <TaskSheetView board={board} headingRef={heading} onClose={close} row={row} rows={rows} />
      </WorkSheetCard>
    );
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
        <PageHeader actions={newTask} line={pool} title="Board" trail={trail} />
        <div className="flex min-w-0 flex-col" ref={body}>
          {list}
        </div>
      </div>
      {sheet}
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
