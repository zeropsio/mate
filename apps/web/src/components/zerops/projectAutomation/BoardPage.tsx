/**
 * An application's home, `/group/$groupId/board`: the title, Settings and the person filter,
 * with the pool under them where an automated Mate works it (`PoolLine`), then the whole
 * Board (`ProjectAutomationView`). The task picked in `?task=<id>` opens in its panel (`TaskPanel`), so
 * a link or reload can restore it. The page stands in the project page's column,
 * centred at its width, so its trail and title stay where the project page's were; with room for
 * both (1280 px of content) the panel stands beside the list and the column widens to hold the two,
 * still centred, easing aside as it does; with less, a sheet over it; on a phone, from the foot.
 * Esc closes it and gives the keyboard back to its row.
 */
import { productionProjectOf } from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";

import { MOTION } from "@t3tools/shared/brand";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useAddMate } from "~/zerops/newMate";
import { cn } from "~/lib/utils";

import { Button, InlineButton } from "../../ui/button";
import { Card } from "../../ui/card";
import { PageHeader } from "../../ui/page-header";
import { Sheet, SheetPopup } from "../../ui/sheet";
import { Toggle, ToggleGroup } from "../../ui/toggle-group";
import { ZeropsHostedFrame } from "../landing/ZeropsHostedFrame";
import { projectSettingsSections } from "../project/projectSettings.logic";
import { useProjectSettings } from "../project/useProjectSettings";
import { PageTrail, usePageTrail } from "../system";
import { useApplicationPlaceRead } from "../system/useApplicationPlaces";
import { ProductionDomainLink, WorkDomainStep, useProductionDomain } from "../work/WorkDomainStep";
import { useGroupName } from "../ZeropsGroupDetail";
import { boardProductionTrouble } from "./boardPage.logic";
import type { BoardView } from "./boardView";
import { ProjectAutomationView, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import type { BoardPersonFilter } from "./taskBoard.logic";
import { boardRows, TaskPanel } from "./TaskPanel";
import { useBoardRows } from "./useBoardRows";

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
  domainOpen,
  groupId,
  onDomain,
  task,
  onTask,
}: {
  readonly domainOpen: boolean;
  readonly groupId: string;
  readonly onDomain: (open: boolean) => void;
  /** The task picked, from the address; `null`: none. */
  readonly task: string | null;
  /** Picks a task, or none, in the address. */
  readonly onTask: (task: string | null) => void;
}) {
  const name = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name } });
  const { flow, facts } = useApplicationPlaceRead(groupId);
  const { board, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  const releaseFailure = facts?.releases.kind === "answered" ? facts.releases.failure : undefined;
  const { changes, release, fixRelease, onOpenAsk, hasMate } = useBoardRows(
    groupId,
    board,
    onTask,
    releaseFailure,
  );
  const { attention } = useProjectSettings(groupId, flow, release.offered);
  const settingsCount = projectSettingsSections(attention).filter(
    (section) => section.attention,
  ).length;
  const trouble = boardProductionTrouble(facts);
  const domain = useProductionDomain(
    flow === undefined ? undefined : productionProjectOf(flow.environments),
  );
  const live = changes.work?.answer?.live;
  const [person, setPerson] = useState<BoardPersonFilter>("everyone");
  const addMate = useAddMate();
  const addDoor = useAddMateDoor()(groupId);
  const emptyProject =
    hasMate === false && name !== undefined
      ? {
          name,
          onAdd: addDoor.kind === "offered" ? () => addMate(groupId) : undefined,
          addWhy: addDoor.kind === "off" ? addDoor.why : undefined,
        }
      : undefined;
  const view: BoardView = {
    ...board,
    selected: task,
    onPick: onTask,
    emptyProject,
    release,
    fixRelease,
    onOpenAsk,
  };
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        board={view}
        domainLine={
          domain?.offer === "line" ? (
            <ProductionDomainLink domain={domain} onOpen={() => onDomain(true)} />
          ) : undefined
        }
        domainStep={
          domainOpen && domain !== undefined ? (
            <WorkDomainStep
              domain={domain}
              onClose={() => onDomain(false)}
              release={live == null ? undefined : { tag: live.tag, since: live.at ?? undefined }}
            />
          ) : undefined
        }
        name={name}
        onPersonChange={setPerson}
        person={person}
        productionTag={live?.tag}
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
          <ProjectAutomationView
            board={view}
            changes={{ ...changes, failure: flow?.changesFailure ?? changes.failure }}
            person={person}
          />
        }
        onClose={() => {
          if (domainOpen) onDomain(false);
          else onTask(null);
        }}
        settings={{
          count: settingsCount,
          link: <Link params={{ groupId }} to="/group/$groupId/flow" />,
        }}
        trail={<PageTrail trail={trail} />}
        trouble={
          trouble === undefined
            ? undefined
            : {
                text: trouble.text,
                link: (
                  <Link
                    params={{ groupId }}
                    search={{
                      setup: "places",
                      ...(trouble.place === undefined ? {} : { place: trouble.place }),
                    }}
                    to="/group/$groupId/flow"
                  />
                ),
              }
        }
      />
    </ZeropsHostedFrame>
  );
}

/** The page drawn: its head, the list, and the picked task's panel where the Board holds it. */
export function BoardPageView({
  name,
  trail,
  settings,
  person,
  onPersonChange,
  pool,
  productionTag,
  trouble,
  domainLine,
  domainStep,
  list,
  board,
  onClose,
}: {
  readonly name: string | undefined;
  readonly trail: ReactNode;
  readonly settings: { readonly count: number; readonly link: ReactElement };
  readonly person: BoardPersonFilter;
  readonly onPersonChange: (person: BoardPersonFilter) => void;
  /** The line under the title: the Board's pool (`PoolLine`). */
  readonly pool?: ReactNode;
  readonly productionTag?: string | undefined;
  readonly trouble?: { readonly text: string; readonly link: ReactElement } | undefined;
  readonly domainLine?: ReactNode;
  readonly domainStep?: ReactNode;
  /** The Board's list (`ProjectAutomationView`, or the harness's view of it). */
  readonly list: ReactNode;
  readonly board: BoardView;
  readonly onClose: () => void;
}) {
  const rows = boardRows(board);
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
        ?.querySelector<HTMLElement>(`[data-zerops-task="${CSS.escape(id)}"] [role=option]`)
        ?.focus();
    });
  };
  useRevealPicked(body, row?.id);
  const panel =
    domainStep ??
    (row === undefined ? null : (
      <TaskPanel
        board={board}
        headingRef={heading}
        key={row.id}
        onClose={close}
        row={row}
        rows={rows}
      />
    ));
  const split = wide && panel !== null;
  useColumnGlide(column, split);
  return (
    <div
      className="min-w-0"
      data-zerops-surface="board-page"
      ref={page}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || panel === null || event.defaultPrevented) return;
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
        <PageHeader
          actions={
            <>
              <Button render={settings.link} size="sm" variant="ghost">
                {settings.count === 0 ? "Settings" : `Settings · ${settings.count}`}
              </Button>
              <ToggleGroup
                aria-label="Whose work"
                value={[person]}
                onValueChange={([next]) => {
                  if (next === "everyone" || next === "mine") onPersonChange(next);
                }}
              >
                <Toggle value="everyone">Everyone</Toggle>
                <Toggle value="mine">Mine</Toggle>
              </ToggleGroup>
            </>
          }
          line={
            <>
              {pool}
              {trouble === undefined && domainLine === undefined ? null : (
                <span
                  className="block wrap-anywhere"
                  data-zerops-surface={
                    trouble === undefined ? "board-production-domain" : "board-production-trouble"
                  }
                >
                  {"Production · "}
                  {domainLine === undefined || productionTag === undefined
                    ? null
                    : `${productionTag} · `}
                  {trouble === undefined ? null : (
                    <>
                      {`${trouble.text} · `}
                      <InlineButton render={trouble.link}>Places</InlineButton>
                      {domainLine === undefined ? null : " · "}
                    </>
                  )}
                  {domainLine}
                </span>
              )}
            </>
          }
          title={name}
          trail={trail}
        />
        <div
          className={cn(
            "grid min-w-0 items-start gap-4",
            split ? "grid-cols-[minmax(0,1fr)_440px]" : "grid-cols-[minmax(0,1fr)]",
          )}
          ref={body}
        >
          <div className="flex min-w-0 flex-col">{list}</div>
          {split ? (
            // A pane beside the list, held in view as the list scrolls under the page's top. Its one
            // row fits the task up to a height that leaves room for the page's head above it, so its
            // foot is never below the window; that row is a definite height, so a long task scrolls
            // inside the panel (a max-height alone gives its scroll area nothing to fill).
            <div className="sticky top-6 grid min-w-0 grid-rows-[fit-content(calc(100dvh-9rem))] motion-safe:animate-board-panel-in">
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
