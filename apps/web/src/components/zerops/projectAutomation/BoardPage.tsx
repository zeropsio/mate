/**
 * An application's Board on its own page, `/group/$groupId/board`: its close alone at the end of the
 * line over it (`useCloseBoard`), no pill, then the Board's head (`BoardWay`): its title, whose work
 * it shows, all of it or some Mates', over one well holding the way that work goes and the pool where an automated Mate works it
 * (`PoolLine`). Task sources is a press at the title's end
 * (`SourcesPress`) to its page (`?sub=sources`), where the same place, Board, or Esc gives the lanes
 * back (`sourcesToggle`). Then the whole Board (`ProjectAutomation`), New task at its
 * Backlog. The work picked in `?work=<Work key>` (HQ's: `t:<task>`, or
 * `c:<repo>:<n>` once it made a change in Mate) opens in its one sheet over the page (`WorkSheet`), which never moves for it:
 * the task's own before any change, the change's (the one the chat opens) after, so a link or reload
 * restores it. The page stands in the project page's column, centred at its width, so its head
 * stays where the project page's tabs were. Esc closes the sheet and gives the keyboard back to
 * its row.
 */
import { projectRepositories } from "@t3tools/client-runtime/data/projections/project";
import { UNREAD_REPOSITORIES } from "~/zerops/projectDoor";
import { MATE_BAR_WORDS } from "@t3tools/client-runtime/zerops/mateBar";
import { XIcon } from "lucide-react";
import { AppBarSeat } from "~/components/chat/appBar/MateAppBar";
import { Button } from "~/components/ui/button";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { flowReleaseOf, liveVersions } from "@t3tools/client-runtime/zerops";
import { unreadChangesWords } from "@t3tools/client-runtime/zerops/phaseWords";
import { useNavigate } from "@tanstack/react-router";
import { changeWorkKey, taskWorkKey, workReference } from "@t3tools/shared/hqWork";

import { useProjectFlows } from "~/zerops/projectFlows";
import { useNowMs } from "~/zerops/useNowMs";
import { useCloseReview, useShownReview } from "~/zerops/review";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";

import { StatusPage } from "../../ui/status-page";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { githubHoldLocation } from "../gitMirror.logic";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import type { BoardChangesView, BoardView } from "./boardView";
import { NewBoardTaskOver } from "./NewBoardTask";
import { ProjectAutomation, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import { sourcesToggle, type SourcesAt } from "./boardSearch";
import { useWorkSheetWide, WorkSheetCard, type ReviewWide } from "../review/WorkSheet";
import { ZeropsChangeReview } from "../review/ZeropsChangeReview";
import { boardRows, TaskWorkSheet, type BoardChangeRef, type ChangeSheet } from "./TaskSheet";
import { mainHistoryLinks, taskSheetChange } from "./taskBoard.logic";
import { useAppChanges } from "./useAppChanges";
import { useProjectName } from "~/zerops/projectDoor";
import { useBoardHistory } from "~/zerops/useBoardHistory";
import { placePageLocation } from "../../settingsNext/settingsNext.logic";
import { useWayPlaces } from "../workWay/useWayPlaces";
import { ReleaseAhead } from "~/zerops/useReleaseServicePlan";
import { useCloseBoard } from "./boardClose";
import { boardMates, boardOfMate } from "./boardMate.logic";
import { BoardWay, SourcesPress } from "./BoardWay";

/** The page's column: the project page's (`Page`'s `page` width less its gutters). */
const COLUMN = "max-w-[calc(var(--container-4xl)_-_3rem)]";

export function BoardPage({
  groupId,
  work,
  onWork,
  sources,
  onSources,
  mates: picks,
  onMates,
}: {
  readonly groupId: string;
  /** The Mates whose work alone it shows, from the address; none: everyone's. */
  readonly mates: ReadonlyArray<string>;
  /** Shows some Mates' work alone, or everyone's (none), in the address. */
  readonly onMates: (mates: ReadonlyArray<string>) => void;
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
  const closeBoard = useCloseBoard(groupId);
  const appIds = useMemo(() => [groupId], [groupId]);
  const { flows, groupsRead } = useProjectFlows(appIds);
  const flow = flows.get(groupId);
  const orgId = useAccountOrgId();
  const { onGithub, shown: repositories } = useProjection(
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
  const history = useBoardHistory(groupId, { livePages, since: pickedVersion, releasePages });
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
        : liveVersions([...releases, ...history.releases.map(flowReleaseOf)], nowMs),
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
    ...(release.offered ||
    release.releasing ||
    release.ask !== undefined ||
    release.reason !== undefined
      ? { release }
      : {}),
    mainHistory: mainHistoryLinks(groupId, repositories),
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
      flow?.changesFailure ??
      detail.failure?.message ??
      unreadChangesWords(detail.unreadChanges + (history.unreadable ?? 0)),
    reconnecting: detail.reconnecting,
    appId: groupId,
    mateOf,
    // A change no task made opens in the Board's one sheet too, by its Work key.
    onOpenChange: ({ number }) => pickChange(number),
    onReconnectGithub: (hold) => void navigate(githubHoldLocation(groupId, hold)),
  };
  // Whose work it shows: the Mates with work on it to pick from, and the Board for those picked;
  // a Mate picked keeps its place while none of its work is left.
  const mates = [...new Set([...boardMates(view.read, changes.read.sections), ...picks])].flatMap(
    (projectId) => {
      const face = view.faceOf?.(projectId) ?? mateOf(projectId);
      return face === undefined
        ? []
        : [{ projectId, name: face.name, tint: face.tint ?? "slate", shape: face.shape }];
    },
  );
  const shown = boardOfMate(view, changes, picks);
  const places = useWayPlaces(groupId);
  // Its line holds the way back to the page it was opened from, and nothing else.
  const pill = (
    <AppBarSeat>
      <Button
        aria-label={MATE_BAR_WORDS.closeBoard}
        className="ms-auto [-webkit-app-region:no-drag]"
        onClick={closeBoard}
        shape="round"
        size="icon-md"
        variant="ghost-muted"
      >
        <XIcon aria-hidden="true" />
      </Button>
    </AppBarSeat>
  );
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
    <NewBoardTaskOver appId={groupId}>
      {(newTask) => (
        <ZeropsHostedFrame pill={pill} width="full">
          {release.offered ? <ReleaseAhead groupId={groupId} /> : null}
          <BoardPageView
            board={view}
            wide={wide}
            list={
              <ProjectAutomation
                board={shown.board}
                changes={shown.changes}
                groupId={groupId}
                head={(way) => (
                  <BoardWay
                    mates={mates}
                    merged={release.carries ?? null}
                    onPick={onMates}
                    onPlace={(place) => {
                      if (place.page !== undefined)
                        void navigate(placePageLocation(groupId, place.page));
                    }}
                    picked={picks}
                    places={places}
                    pool={
                      // Its room is held until the pool and the lanes are read: which Mates are free
                      // is said once, never taken back. Where no automated Mate works the Board,
                      // nothing stands there, read or not.
                      poolKnown && pool.length === 0 ? undefined : !poolKnown ||
                        view.read.state === "reading" ||
                        changes.read.state === "reading" ? (
                        <PoolLineHeld />
                      ) : (
                        <PoolLine board={view} onOpenMate={onOpenMate} pool={pool} />
                      )
                    }
                    sources={
                      <SourcesPress onPress={() => onSources(toggle.next)} open={toggle.pressed} />
                    }
                    way={way}
                  />
                )}
                name={name}
                newTask={newTask.press}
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
          {newTask.dialog}
        </ZeropsHostedFrame>
      )}
    </NewBoardTaskOver>
  );
}

/** The page drawn: the list under its head, and the picked work's sheet over it. */
export function BoardPageView({
  list,
  board,
  change,
  changeSheet,
  wide,
  onClose,
}: {
  /** The Board's list under its head, with its task sources. */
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
  const page = useRef<HTMLDivElement | null>(null);
  // The task's sheet is the one it opens as (`TaskWorkSheet`); a change no task made, its own.
  const made = row === undefined ? change : taskSheetChange(row);
  const sheetKey = made === undefined ? row?.id : `#${String(made.number)}`;
  const sheet =
    row !== undefined ? (
      <WorkSheetCard key={sheetKey} label={row.title} onClose={close} wide={wide}>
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
      <WorkSheetCard key={sheetKey} label="Change" onClose={close} wide={wide}>
        {changeSheet(change, close)}
      </WorkSheetCard>
    ) : null;
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [row?.id]);
  useLeaveSheet(page, sheet !== null, close, onClose);
  return (
    <div className="min-w-0" data-zerops-surface="board-page" ref={page}>
      <div className={`mx-auto flex w-full min-w-0 flex-col ${COLUMN}`}>
        <div className="flex min-w-0 flex-col" ref={body}>
          {list}
        </div>
      </div>
      {sheet}
    </div>
  );
}

/** A press on one of these acts, and the sheet stays: another row shows its own work in it. */
const ACTS = "a, button, input, textarea, select, label, [role=option], [role=button], [tabindex]";
/** What stands over the page and answers its own keys and presses. */
const OVER = "[role=dialog], [role=menu], [role=listbox], [data-base-ui-portal]";

/**
 * The page's sheet closed from the page itself: Escape wherever the keyboard stands, since a sheet
 * its address opened holds no focus, and a press on the page's bare ground.
 */
function useLeaveSheet(
  page: React.RefObject<HTMLElement | null>,
  open: boolean,
  onEscape: () => void,
  onBeside: () => void,
) {
  const escaped = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // Escape in a field or in what stands over the page is theirs.
    if (event.target instanceof Element && event.target.closest(`input, textarea, ${OVER}`)) return;
    event.preventDefault();
    onEscape();
  });
  const pressed = useEffectEvent((event: MouseEvent) => {
    const { target } = event;
    if (!(target instanceof Element) || event.defaultPrevented) return;
    const ground = page.current?.closest("[data-slot=sidebar-inset]") ?? page.current;
    if (ground?.contains(target) !== true) return;
    if (target.closest(`[data-board-sheet], ${OVER}`) !== null) return;
    const acts = target.closest(ACTS);
    // What holds the whole page (its scroll area takes focus too) is ground, no control on it.
    if (acts !== null && !acts.contains(page.current)) return;
    // Words selected on the page are read beside the sheet.
    if (window.getSelection()?.isCollapsed === false) return;
    onBeside();
  });
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => escaped(event);
    const onClick = (event: MouseEvent) => pressed(event);
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [open]);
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
