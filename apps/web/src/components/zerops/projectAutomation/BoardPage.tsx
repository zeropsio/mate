/**
 * An application's home, `/group/$groupId/board`: the title, Settings and the person filter,
 * with the pool and places under them, then the whole Board (`ProjectAutomationView`).
 * The work picked in the address opens the same detail as the conversation. The page stands in the project page's column,
 * centred at its width, so its trail and title stay where the project page's were; with room for
 * both (1280 px of content) the panel stands beside the list and the column widens to hold the two,
 * still centred, easing aside as it does; with less, a sheet over it; on a phone, from the foot.
 * Esc closes it and gives the keyboard back to its row.
 */
import { productionProjectOf } from "@t3tools/client-runtime/zerops";
import { Link } from "@tanstack/react-router";
import { changeWorkKey } from "@t3tools/client-runtime/data";
import { ArrowUpRightIcon } from "lucide-react";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";

import { MOTION } from "@t3tools/shared/brand";

import { useIsMobile } from "~/hooks/useMediaQuery";
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { useAddMateDoor } from "~/zerops/addMateDoor";
import { useAddMate } from "~/zerops/newMate";
import { cn } from "~/lib/utils";
import type { WorkPageTarget, WorkSelection } from "~/rightPanelStore";
import { boardAskAnchor } from "~/zerops/projectBoardLocation";
import { useOpenPutLive } from "~/zerops/putLive";
import { REVIEW_RELEASE_LABEL } from "~/zerops/review";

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
import { WorkSelectionDetail } from "../work/WorkPage";
import { useGroupName } from "../ZeropsGroupDetail";
import { boardProductionLine, boardProductionPress, boardStageLine } from "./boardPage.logic";
import type { BoardView } from "./boardView";
import { ProjectAutomationView, PoolLine, PoolLineHeld, useAppBoard } from "./ProjectAutomation";
import { boardRows, TaskPanel } from "./TaskPanel";
import type { BoardPersonFilter } from "./taskBoard.logic";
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
  selection,
  onSelect,
}: {
  readonly domainOpen: boolean;
  readonly groupId: string;
  readonly onDomain: (open: boolean) => void;
  readonly selection: WorkSelection | null;
  readonly onSelect: (work: WorkSelection | null) => void;
}) {
  const name = useGroupName(groupId);
  const trail = usePageTrail({ project: { groupId, name } });
  const places = useApplicationPlaceRead(groupId);
  const { flow, facts } = places;
  const { board, pool, poolKnown, onOpenMate } = useAppBoard(groupId);
  const onTask = (taskId: string) => onSelect({ taskId });
  const releaseFailure = facts?.releases.kind === "answered" ? facts.releases.failure : undefined;
  const { changes, release, fixRelease, onOpenAsk, hasMate } = useBoardRows(
    groupId,
    board,
    onTask,
    releaseFailure,
    onSelect,
  );
  const { attention } = useProjectSettings(groupId, flow, release.offered);
  const settingsCount = projectSettingsSections(attention).filter(
    (section) => section.attention,
  ).length;
  const domain = useProductionDomain(
    flow === undefined ? undefined : productionProjectOf(flow.environments),
  );
  const live = changes.work?.answer?.live;
  const openPutLive = useOpenPutLive();
  const putLive = changes.work?.releaseAction === "put-live";
  const failedAsk = board.asks?.find((ask) => ask.kind === "release-failed");
  const production = boardProductionLine(
    places,
    changes.work?.answer,
    release,
    putLive,
    failedAsk?.tag,
  );
  const stage = boardStageLine(places);
  const fix = production.press === "fix" ? fixRelease : undefined;
  const canRelease = production.press === "fix" && release.offered;
  const press = canRelease && fix === undefined ? "release" : production.press;
  const productionPress = boardProductionPress(press, release.tag, fix?.name);
  const pickedTask = selection !== null && "taskId" in selection ? selection.taskId : undefined;
  const pickedChange =
    selection !== null && "repository" in selection
      ? changeWorkKey(selection.repository, selection.number)
      : undefined;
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
    selected: pickedTask,
    selectedChange: pickedChange,
    onPick: onTask,
    emptyProject,
    onOpenAsk,
  };
  const renderDetail = (close: () => void, headingRef: Ref<HTMLHeadingElement>) => {
    if (domainOpen && domain !== undefined)
      return (
        <WorkDomainStep
          domain={domain}
          onClose={close}
          release={live == null ? undefined : { tag: live.tag, since: live.at ?? undefined }}
        />
      );
    if (selection === null) return null;
    if ("repository" in selection)
      return (
        <BoardWorkDetail
          groupId={groupId}
          key={pickedChange}
          onClose={close}
          onSelect={onSelect}
          work={selection}
        />
      );
    const rows = boardRows(view);
    const row = rows.get(selection.taskId);
    return row === undefined ? null : (
      <TaskPanel
        board={view}
        headingRef={headingRef}
        key={row.id}
        onClose={close}
        row={row}
        rows={rows}
      />
    );
  };
  return (
    <ZeropsHostedFrame bar={false} width="full">
      <BoardPageView
        picked={pickedTask ?? pickedChange}
        reading={view.read.state === "reading"}
        renderDetail={renderDetail}
        name={name}
        onPersonChange={setPerson}
        person={person}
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
          else onSelect(null);
        }}
        settings={{
          count: settingsCount,
          link: <Link params={{ groupId }} to="/group/$groupId/flow" />,
        }}
        trail={<PageTrail trail={trail} />}
        places={
          <>
            <BoardPlaceLine
              anchor={failedAsk === undefined ? undefined : boardAskAnchor(failedAsk.key)}
              groupId={groupId}
              kind="production"
              place={production.place}
              press={
                productionPress === undefined ? undefined : (
                  <>
                    <InlineButton
                      data-zerops-primary-action={
                        press === "put-live" || fix !== undefined ? undefined : REVIEW_RELEASE_LABEL
                      }
                      onClick={(event) => {
                        if (press === "put-live") openPutLive(groupId);
                        else if (fix !== undefined) fix.press();
                        else release.onReview(event.currentTarget);
                      }}
                    >
                      {productionPress}
                    </InlineButton>
                    {canRelease && fix !== undefined ? (
                      <>
                        {" · "}
                        <InlineButton
                          data-zerops-primary-action={REVIEW_RELEASE_LABEL}
                          onClick={(event) => release.onReview(event.currentTarget)}
                        >
                          {boardProductionPress("release", release.tag, undefined)}
                        </InlineButton>
                      </>
                    ) : null}
                  </>
                )
              }
              text={production.text}
            >
              {domain?.offer === "line" ? (
                <ProductionDomainLink domain={domain} onOpen={() => onDomain(true)} />
              ) : null}
            </BoardPlaceLine>
            <BoardPlaceLine groupId={groupId} kind="stage" place={stage.place} text={stage.text} />
          </>
        }
      />
    </ZeropsHostedFrame>
  );
}

export function BoardPlaceLine({
  groupId,
  kind,
  place,
  text,
  press,
  anchor,
  children,
}: {
  readonly groupId: string;
  readonly kind: "production" | "stage";
  readonly place?: string | undefined;
  readonly text: string;
  readonly press?: ReactNode;
  readonly anchor?: string | undefined;
  readonly children?: ReactNode;
}) {
  return (
    <span className="block wrap-anywhere" data-zerops-place={kind} id={anchor}>
      {kind === "production" ? "Production" : "Stage"} · {text}
      {press == null ? null : <> · {press}</>}
      {children == null ? null : <> · {children}</>}
      {" · "}
      <InlineButton
        aria-label={kind === "production" ? "Production places" : "Stage places"}
        render={
          <Link
            params={{ groupId }}
            search={{ setup: "places", ...(place === undefined ? {} : { place }) }}
            to="/group/$groupId/flow"
          />
        }
      >
        Places <ArrowUpRightIcon aria-hidden="true" />
      </InlineButton>
    </span>
  );
}

function BoardWorkDetail({
  groupId,
  work,
  onClose,
  onSelect,
}: {
  readonly groupId: string;
  readonly work: WorkSelection;
  readonly onClose: () => void;
  readonly onSelect: (work: WorkSelection) => void;
}) {
  const [look, setLook] = useState<WorkPageTarget["look"]>();
  return (
    <WorkSelectionDetail
      onClose={onClose}
      onSelect={(next) => {
        if (next.work === work) setLook(next.look);
        else onSelect(next.work);
      }}
      target={{ groupId, work, ...(look === undefined ? {} : { look }) }}
    />
  );
}

/** The page drawn: its head, the list, and the picked work beside it. */
export function BoardPageView({
  name,
  trail,
  settings,
  person,
  onPersonChange,
  pool,
  places,
  list,
  renderDetail,
  picked,
  reading,
  onClose,
}: {
  readonly name: string | undefined;
  readonly trail: ReactNode;
  readonly settings: { readonly count: number; readonly link: ReactElement };
  readonly person: BoardPersonFilter;
  readonly onPersonChange: (person: BoardPersonFilter) => void;
  /** The line under the title: the Board's pool (`PoolLine`). */
  readonly pool?: ReactNode;
  readonly places: ReactNode;
  /** The Board's list (`ProjectAutomationView`, or the harness's view of it). */
  readonly list: ReactNode;
  readonly renderDetail?:
    | ((close: () => void, headingRef: Ref<HTMLHeadingElement>) => ReactNode)
    | undefined;
  readonly picked: string | undefined;
  readonly reading: boolean;
  readonly onClose: () => void;
}) {
  const page = useRef<HTMLDivElement | null>(null);
  const column = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const heading = useRef<HTMLHeadingElement | null>(null);
  const wide = useWide(page);
  const phone = useIsMobile();
  // The row the panel was opened from gets the keyboard back as it closes.
  const close = () => {
    const row = body.current?.querySelector<HTMLElement>('[role="option"][aria-selected="true"]');
    onClose();
    if (row !== undefined && row !== null) requestAnimationFrame(() => row.focus());
  };
  useRevealPicked(body, picked, reading);
  const panel = renderDetail?.(close, heading);
  const split = wide && panel != null;
  useColumnGlide(column, split);
  return (
    <div
      className="min-w-0"
      data-zerops-surface="board-page"
      ref={page}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || panel == null || event.defaultPrevented) return;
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
              {places}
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
            <aside
              aria-label="Work"
              className="sticky top-6 grid min-w-0 grid-rows-[fit-content(calc(100dvh-12rem))] motion-safe:animate-board-panel-in"
            >
              <Card className="flex min-h-0 flex-col">{panel}</Card>
            </aside>
          ) : null}
        </div>
      </div>
      {wide ? null : (
        <Sheet
          onOpenChange={(open) => {
            if (!open) close();
          }}
          open={panel != null}
        >
          <SheetPopup
            aria-label="Work"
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
function useRevealPicked(
  element: React.RefObject<HTMLElement | null>,
  id: string | undefined,
  reading: boolean,
) {
  const revealed = useRef(false);
  useEffect(() => {
    if (revealed.current || id === undefined || reading) return;
    const row = element.current?.querySelector<HTMLElement>(
      '[role="option"][aria-selected="true"]',
    );
    if (row != null) {
      revealed.current = true;
      row.scrollIntoView({ block: "nearest" });
    }
  }, [element, id, reading]);
}
