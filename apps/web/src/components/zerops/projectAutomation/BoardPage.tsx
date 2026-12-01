/**
 * An application's Board on its own page, `/group/$groupId/board`: its head — the title, New task,
 * and its crew under it (`CrewLine`), or with none the way to the project page's *Add an automated
 * Mate* — then the whole Board (`BoardAutomation`), and the task picked (`?task=<id>`, so a task can be linked and survives a
 * reload) open in its panel beside it (`TaskPanel`). The page stands in the project page's column,
 * centred at its width, so its trail and title stay where the project page's were; with room for
 * both (1280 px of content) the panel stands beside the list and the column widens to hold the two,
 * still centred, easing aside as it does; with less, a sheet over it; on a phone, from the foot.
 * Esc closes it and gives the keyboard back to its row.
 *
 * The head's switch shows the Board as its lanes (List) or as its line (Flow, `BoardFlow`): the
 * address says which (`?view=flow`), else what this browser last chose, else List; the view eases
 * in where it changes.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { MOTION } from "@t3tools/shared/brand";
import { Link } from "@tanstack/react-router";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useAddAutomatedMates } from "~/zerops/newMate";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { useProjectFlows } from "~/zerops/projectFlows";
import { useOpenReview } from "~/zerops/review";
import { useHqAppDetail } from "~/zerops/useHqAppDetail";
import { cn } from "~/lib/utils";

import { InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { PageHeader } from "../../ui/page-header";
import { Sheet, SheetPopup } from "../../ui/sheet";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { nextReleaseView, PageTrail, readyOfFlow, usePageTrail } from "../system";
import { useGroupName } from "../ZeropsGroupDetail";
import { useReleaseOffer } from "../ZeropsReleaseVerb";
import { projectMateOffers } from "../SidebarProjectRow.logic";
import { BoardFlowLive, BoardViewSwitch, type BoardShown } from "./BoardFlow";
import type { BoardChangesView, BoardView } from "./boardView";
import { readBoardView, saveBoardView } from "./boardViewPreference";
import { NewBoardTask } from "./NewBoardTask";
import { BoardAutomation, CrewLine, CrewLineHeld, useAppBoard } from "./ProjectAutomation";
import { finalLaneLine, LANES, NO_CREW_WORDS, type BoardRow } from "./taskBoard.logic";
import { TaskPanel } from "./TaskPanel";
import { useAppChanges } from "./useAppChanges";

/**
 * How wide the page's content must be for the panel to stand beside the list: the panel's 440 px,
 * the 16 px between them and a list of at least 824 px (it runs to the column's 848 where there is
 * room).
 */
const PANE_ROOM = 1280;

/**
 * The page's column: the project page's (`Page`'s `page` width less its gutters), and with the
 * panel beside the list, that and the panel's 440 px and the 16 px between them.
 */
const COLUMN = "max-w-[calc(var(--container-4xl)_-_3rem)]";
const COLUMN_SPLIT = "max-w-[calc(var(--container-4xl)_-_3rem_+_456px)]";

export function BoardPage({
  groupId,
  task,
  onTask,
  view: asked,
  onView,
}: {
  readonly groupId: string;
  /** The task picked, from the address; `null`: none. */
  readonly task: string | null;
  /** Picks a task, or none, in the address. */
  readonly onTask: (task: string | null) => void;
  /** The view the address names (`?view=`); absent: none named. */
  readonly view: BoardShown | undefined;
  /** Names a view in the address. */
  readonly onView: (view: BoardShown) => void;
}) {
  const [shown, show] = useBoardShown(asked, onView);
  const name = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name }, here: "Board" });
  const { flows } = useProjectFlows(useMemo(() => [groupId], [groupId]));
  const flow = flows.get(groupId);
  const { board, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  // Automated Mates are added where the project's Mates are: its page, where the menu offers it.
  const door = useAddMateDoor();
  const addAutomated = projectMateOffers({
    door: door(groupId),
    automatedMates: true,
  }).automatedMates;
  const addAutomatedMates = useAddAutomatedMates();
  // The box offers the next release through the one door every page has (`NextRelease`'s words),
  // while one waits or is on its way.
  const release = useReleaseOffer(groupId, flow);
  const next = { release, ready: flow === undefined ? undefined : readyOfFlow(flow) };
  const ending = finalLaneLine(flow === undefined ? undefined : flow.outside !== undefined);
  const view: BoardView = {
    ...board,
    selected: task,
    onPick: (id) => onTask(id),
    ...(nextReleaseView(next).kind === "none" ? {} : { release: next }),
    ...(ending === null ? {} : { ending }),
  };
  const detail = useHqAppDetail(groupId);
  const openReview = useOpenReview();
  const { sections, mateOf } = useAppChanges(groupId, detail, board.faceOf);
  const changes: BoardChangesView = {
    sections,
    failure: flow?.changesFailure ?? detail.failure?.message,
    mateOf,
    onOpenChange: ({ repository, number }, from) =>
      openReview({ kind: "change", groupId, repository, number }, { from }),
    onReviewAll: (pulls, from) => {
      const queue = pulls.map(({ repository, number }) => ({
        kind: "change" as const,
        groupId,
        repository,
        number,
      }));
      const [first] = queue;
      if (first !== undefined) openReview(first, { from, queue });
    },
  };
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        actions={
          <>
            <BoardViewSwitch onShow={show} shown={shown} />
            {/* Keyed by the application: no draft follows the person to another one. */}
            <NewBoardTask appId={groupId} key={groupId} />
          </>
        }
        board={view}
        crew={
          // Its room is held until the pool and the lanes are read: which Mates are free, or
          // that there are none, is said once, never taken back.
          !poolKnown || view.read.state === "reading" ? (
            <CrewLineHeld />
          ) : (
            <CrewLine
              add={
                addAutomated ? (
                  <InlineButton
                    render={
                      <Link
                        params={{ groupId }}
                        to="/group/$groupId/flow"
                        onClick={(event) => {
                          if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey)
                            addAutomatedMates(groupId);
                        }}
                      />
                    }
                  >
                    {NO_CREW_WORDS.add}
                  </InlineButton>
                ) : undefined
              }
              board={view}
              onOpenMate={onOpenMate}
              pool={pool}
            />
          )
        }
        list={
          shown === "flow" ? (
            <BoardFlowLive
              board={view}
              changes={changes}
              groupId={groupId}
              onList={() => {
                show("list");
              }}
            />
          ) : (
            <BoardAutomation
              board={view}
              changes={changes}
              groupId={groupId}
              name={name}
              repos={flow?.codeRepos ?? flow?.repos}
            />
          )
        }
        onClose={() => {
          onTask(null);
        }}
        shown={shown}
        trail={<PageTrail trail={trail} />}
      />
    </ZeropsHostedFrame>
  );
}

/**
 * The Board's view: the one the address names, else the one this browser chose last, else List.
 * A choice is kept for the next visit and named in the address, so the view can be linked.
 */
function useBoardShown(
  asked: BoardShown | undefined,
  onView: (view: BoardShown) => void,
): readonly [BoardShown, (view: BoardShown) => void] {
  const [remembered, remember] = useState(readBoardView);
  return [
    asked ?? remembered ?? "list",
    (view) => {
      remember(view);
      saveBoardView(view);
      onView(view);
    },
  ];
}

/** Every row of the Board, by its task. */
function rowsOf(board: BoardView): ReadonlyMap<string, BoardRow> {
  if (board.read.state !== "known") return new Map();
  const { lanes } = board.read.board;
  return new Map(LANES.flatMap((lane) => lanes[lane.id].map((row) => [row.id, row] as const)));
}

/** The page drawn: its head, the list, and the picked task's panel where the Board holds it. */
export function BoardPageView({
  trail,
  actions,
  crew,
  list,
  board,
  onClose,
  shown = "list",
}: {
  readonly trail: ReactNode;
  /** The head's press: New task (`NewBoardTask`). */
  readonly actions?: ReactNode;
  /** The line under the title: the Board's crew (`CrewLine`). */
  readonly crew?: ReactNode;
  /** The Board's list (`BoardAutomation`, or the harness's view of it). */
  readonly list: ReactNode;
  readonly board: BoardView;
  readonly onClose: () => void;
  /** Which view `list` draws: a change of it eases the new one in (`useViewEase`). */
  readonly shown?: BoardShown;
}) {
  const rows = rowsOf(board);
  const row = board.selected == null ? undefined : rows.get(board.selected);
  const page = useRef<HTMLDivElement | null>(null);
  const column = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const wide = useWide(page);
  const phone = useIsMobile();
  // The row the panel was opened from gets the keyboard back as it closes.
  const close = () => {
    const id = board.selected;
    onClose();
    if (id == null) return;
    requestAnimationFrame(() => {
      body.current
        ?.querySelector<HTMLElement>(
          `[data-zerops-task="${CSS.escape(id)}"] :is([role=option], [data-press])`,
        )
        ?.focus();
    });
  };
  const listed = useRef<HTMLDivElement | null>(null);
  useViewEase(listed, shown);
  useRevealPicked(body, row?.id);
  const panel =
    row === undefined ? null : (
      <TaskPanel
        board={board}
        headingRef={heading}
        key={row.id}
        onClose={close}
        row={row}
        rows={rows}
      />
    );
  const split = wide && panel !== null;
  useColumnGlide(column, split);
  return (
    <div
      className="min-w-0"
      data-zerops-surface="board-page"
      ref={page}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || row === undefined || event.defaultPrevented) return;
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
      <div
        className={cn("mx-auto flex w-full min-w-0 flex-col gap-6", split ? COLUMN_SPLIT : COLUMN)}
        ref={column}
      >
        <PageHeader actions={actions} line={crew} title="Board" trail={trail} />
        <div
          className={cn(
            "grid min-w-0 items-start gap-4",
            split ? "grid-cols-[minmax(0,1fr)_440px]" : "grid-cols-[minmax(0,1fr)]",
          )}
          ref={body}
        >
          <div className="flex min-w-0 flex-col" data-zerops-board-shown={shown} ref={listed}>
            {list}
          </div>
          {split ? (
            // A pane beside the list, held in view as the list scrolls under the page's top.
            <div className="sticky top-6 flex max-h-[calc(100dvh-3rem)] min-w-0 flex-col motion-safe:animate-board-panel-in">
              <Card className="flex min-h-0 flex-col">{panel}</Card>
            </div>
          ) : null}
        </div>
      </div>
      {wide ? null : (
        <Sheet
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open={panel !== null}
        >
          <SheetPopup
            initialFocus={heading}
            showCloseButton={false}
            side={phone ? "bottom" : "right"}
          >
            {panel}
          </SheetPopup>
        </Sheet>
      )}
    </div>
  );
}

/** Whether the element has room for the panel beside the list (`PANE_ROOM`), as it is resized. */
function useWide(element: React.RefObject<HTMLElement | null>): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const node = element.current;
    if (node === null) return;
    const measure = () => {
      setWide(node.getBoundingClientRect().width >= PANE_ROOM);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  return wide;
}

/**
 * The column eases to where it stands as the panel opens beside the list or closes: centred, it
 * widens or narrows by both its sides, so it slides from where it stood (transform only, from
 * wherever a glide still under way had it), and under reduced motion it stands there at once.
 */
function useColumnGlide(element: React.RefObject<HTMLElement | null>, split: boolean) {
  const width = useRef<number | null>(null);
  useLayoutEffect(() => {
    const node = element.current;
    if (node === null) return;
    const measure = () => {
      width.current = node.getBoundingClientRect().width;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [element]);
  const was = useRef(split);
  useLayoutEffect(() => {
    const node = element.current;
    if (node === null || was.current === split) return;
    was.current = split;
    const before = width.current;
    const after = node.getBoundingClientRect().width;
    width.current = after;
    if (before === null || prefersReducedMotion()) return;
    const under = new DOMMatrixReadOnly(getComputedStyle(node).transform).m41;
    for (const glide of node.getAnimations()) glide.cancel();
    const from = (after - before) / 2 + under;
    if (Math.abs(from) < 1) return;
    node.animate([{ transform: `translateX(${String(from)}px)` }, { transform: "none" }], {
      duration: MOTION.duration.base,
      easing: MOTION.easing.out,
    });
  }, [element, split]);
}

/**
 * The view eases in where the head's switch changes it: it rises 6 px into place as it fades in,
 * from wherever an ease still under way had it; under reduced motion it fades alone.
 */
function useViewEase(element: React.RefObject<HTMLElement | null>, shown: BoardShown) {
  const was = useRef(shown);
  useLayoutEffect(() => {
    const node = element.current;
    if (node === null || was.current === shown) return;
    was.current = shown;
    const eases = node.getAnimations();
    // An ease cut short goes on from the opacity it had reached.
    const from = eases.length === 0 ? 0 : Number(getComputedStyle(node).opacity);
    for (const ease of eases) ease.cancel();
    node.animate(
      prefersReducedMotion()
        ? [{ opacity: from }, { opacity: 1 }]
        : [
            { opacity: from, transform: "translateY(6px)" },
            { opacity: 1, transform: "none" },
          ],
      { duration: MOTION.duration.base, easing: MOTION.easing.out },
    );
  }, [element, shown]);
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
