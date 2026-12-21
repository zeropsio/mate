/**
 * The Mate's work, as the panel its button in the head opens: a look into the Board from this
 * Mate. The way its work goes on top (`WorkWay`), with how many stand at each step, where main
 * stands and the places it builds; then its work under way in the Board's lanes (Drafts, Pull
 * review); then the Task Board, the project's: its Backlog (the Mate's taken tasks first), the
 * other Mates' work under way folded, and what landed (Merged, Live), with the press to the whole
 * Board. A row of the Mate's own that waits on a press the reader makes carries it (Accept,
 * Merge); a row itself opens its change's review in the same panel, with the way back
 * (`useReleaseSteps`), or its task. It floats over the page's right edge as the review's dialog
 * does, and moves nothing behind it.
 */
import {
  MATE_BAR_WORDS,
  mateTaskGroupName,
  type MateBarRow,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { ChevronRightIcon, MessageSquareIcon, SquareKanbanIcon, XIcon } from "lucide-react";
import {
  createContext,
  use,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { cn } from "~/lib/utils";
import { Button } from "~/components/ui/button";
import { Badge } from "~/components/ui/badge";
import { Collapsible, CollapsiblePanel } from "~/components/ui/collapsible";
import { EmptyState } from "~/components/ui/empty";
import { SectionHeader } from "~/components/ui/section";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives";
import { LaneHeading } from "~/components/zerops/projectAutomation/BoardList";
import type { NewTaskAt } from "~/components/zerops/projectAutomation/NewBoardTask";
import { NO_TASKS_WORDS } from "~/components/zerops/projectAutomation/taskBoard.logic";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import { useWorkWay, type WorkWayFollow } from "~/components/zerops/workWay/useWorkWay";
import { WorkWay } from "~/components/zerops/workWay/WorkWay";
import type { WayPlace, WayStep } from "~/components/zerops/workWay/workWay.logic";
import type { TasksPanelView } from "./tasksPanel.logic";
import { WorkLead, WorkRowEnd, type MatePopoverRow } from "./AppBarPopovers";

/** What the panel lists and where its presses go; the bar it stands in gives the counts. */
export interface TasksPanelContent {
  /** A row with what only its card says of it, and where it opens when it is no Draft. */
  readonly rowOf: (row: MateBarRow) => MatePopoverRow;
  /** A row's own press, for a row HQ asks an act of (`MateBarRow.act`). */
  readonly press: (row: MateBarRow) => ReactNode;
  /** A Draft's review in the panel, with the way back to the list. */
  readonly detail: (shown: {
    readonly number: number;
    readonly titleId: string | undefined;
    readonly onBack: () => void;
    readonly onClose: () => void;
  }) => ReactNode;
  /** What holds two or more Drafts, freed by one press: said once over the rows. */
  readonly hold?:
    | { readonly cause: string; readonly press: string; readonly onPress: () => void }
    | undefined;
  /**
   * The places main and other branches build, as the drawing shows them, read only while the panel
   * shows (`wayPlacesOf`): `draw` is handed them once they are.
   */
  readonly places: (draw: (places: ReadonlyArray<WayPlace>) => ReactNode) => ReactNode;
  /** Opens a place's page. */
  readonly onPlace: (place: WayPlace) => void;
  /** Opens the whole Board. */
  readonly onBoard: () => void;
  /**
   * The Board's New task where it stands (`NewBoardTask`): at the Backlog's head as on the Board,
   * or beside a free Mate's Ask while the Board holds nothing.
   */
  readonly newTask: (at: NewTaskAt) => ReactNode;
  /**
   * Puts the reader in the Mate's composer, its own conversation's, once the panel has closed: the
   * free Mate's press. None where no composer stands behind the panel.
   */
  readonly ask?: (() => void) | undefined;
  /** Another Mate, by its project id, as its rows on the Task Board name it. */
  readonly mateOf: (projectId: string) => {
    readonly name: string;
    readonly tint: MateTintId;
    readonly shape?: MateShapeId | undefined;
  };
}

/** A row's press as it stands: what it does, whether it is on its way, what HQ said of it. */
export function TaskPress({
  label,
  busyLabel,
  pending,
  held,
  said,
  onPress,
}: {
  readonly label: string;
  readonly busyLabel: string;
  readonly pending: boolean;
  /** Why it cannot be sent now; its reason is its tooltip, and pressed it says so. */
  readonly held: string | undefined;
  /** What HQ said of the last press, where it did not simply go through. */
  readonly said: string | undefined;
  readonly onPress: () => void;
}) {
  const way = use(RowWayContext);
  useEffect(() => way?.onPending(pending), [pending, way]);
  if (pending)
    return (
      <Text
        className="inline-flex h-6 shrink-0 items-center gap-1.5 px-2"
        render={<span />}
        role="status"
        variant="meta"
      >
        <Spinner aria-hidden="true" size="xs" tone="busy" />
        {busyLabel}
      </Text>
    );
  const why = held ?? said;
  const button = (
    <Button
      aria-disabled={held === undefined ? undefined : true}
      onBlur={() => way?.onPressPoint(false)}
      onClick={onPress}
      onFocus={() => way?.onPressPoint(held === undefined)}
      onPointerEnter={() => way?.onPressPoint(held === undefined)}
      onPointerLeave={() => way?.onPressPoint(false)}
      size="xs"
      variant="secondary"
    >
      {label}
    </Button>
  );
  if (why === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{why}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * The panel's one left edge: a section's or a toggle's glyph centred in the column its rows' marks
 * stand in, its words where their titles start.
 */
const GLYPH_COLUMN = "flex w-8 shrink-0 justify-center";
/** A section's head, its glyph in the rows' mark column and its words on their titles' edge. */
const SECTION_HEAD = "flex h-9 min-w-0 items-center gap-2.5 ps-2 pe-1.5";
/** A lane's head, its glyph in the rows' mark column and its name on their titles' edge. */
const LANE_HEAD = "ps-2 pe-1.5";
/** A section's lanes, 24 px apart: each lane's head stands clear of the rows over it. */
const LANES = "grid min-w-0 gap-6";

/** What a row's press tells the drawing over the list: pointed at, and on its way. */
interface RowWay {
  readonly onPressPoint: (on: boolean) => void;
  readonly onPending: (pending: boolean) => void;
}
const RowWayContext = createContext<RowWay | undefined>(undefined);

/** Another Mate whose work a Task Board row is: its face and name, at the row's end. */
function OtherMate({ face }: { readonly face: ReturnType<TasksPanelContent["mateOf"]> }) {
  return (
    <Text className="flex min-w-0 items-center gap-1.5" render={<span />} variant="meta">
      <MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />
      <span className="min-w-0 truncate">{face.name}</span>
    </Text>
  );
}

function TaskRow({
  row,
  press,
  muted = false,
  end,
  onOpen,
  onPoint,
  onPressPoint,
  onPending,
}: {
  readonly row: MatePopoverRow;
  readonly press: ReactNode;
  /** A landed change's row: its title quieter than the work under way. */
  readonly muted?: boolean;
  /** What stands at its end in place of where it stands (another Mate's row: that Mate). */
  readonly end?: ReactNode;
  readonly onOpen: () => void;
  /** The pointer or the focus is on it. */
  readonly onPoint: (key: string, on: boolean) => void;
  readonly onPressPoint: (key: string, on: boolean) => void;
  readonly onPending: (key: string, pending: boolean) => void;
}) {
  const { key } = row;
  const way = useMemo<RowWay>(
    () => ({
      onPressPoint: (on) => onPressPoint(key, on),
      onPending: (pending) => onPending(key, pending),
    }),
    [key, onPending, onPressPoint],
  );
  return (
    <li
      onBlur={() => onPoint(key, false)}
      onFocus={() => onPoint(key, true)}
      onPointerEnter={() => onPoint(key, true)}
      onPointerLeave={() => onPoint(key, false)}
      className="group/row relative flex min-h-10 min-w-0 items-center gap-2 rounded-control pe-1.5 pointer-fine:hover:bg-item-hover"
    >
      <Button
        className="flex min-w-0 flex-1 text-start"
        data-release-row={row.key}
        onClick={onOpen}
        variant="bare"
      >
        <span className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 ps-2">
          {row.act === undefined && row.waits ? (
            <WaitsOnYou>
              <WorkLead row={row} />
            </WaitsOnYou>
          ) : (
            <WorkLead row={row} />
          )}
          <Text
            className={cn(
              "min-w-0 flex-1 font-normal",
              muted ? "text-muted-foreground" : undefined,
            )}
            render={<span />}
            truncate
            variant="heading"
          >
            {row.title}
          </Text>
          {press === null ? (
            <span className="flex max-w-36 min-w-0 justify-end">
              {end ?? <WorkRowEnd row={row} />}
            </span>
          ) : null}
        </span>
      </Button>
      {press === null ? null : <RowWayContext value={way}>{press}</RowWayContext>}
      {/* Its open is shown where the row is pointed at, so the ends share one quiet edge. */}
      <ChevronRightIcon
        aria-hidden="true"
        className="pointer-events-none size-4 shrink-0 text-muted-foreground opacity-0 group-focus-within/row:opacity-100 pointer-coarse:opacity-100 pointer-fine:group-hover/row:opacity-100"
      />
    </li>
  );
}

/** A lane of the Mate's work, as the Board heads the same lane, with its rows. */
function WorkLane({
  group,
  id,
  content,
  way,
  onOpenDraft,
  onClose,
}: {
  readonly group: MateTaskGroup;
  readonly id: string;
  readonly content: TasksPanelContent;
  readonly way: WorkWayFollow;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const name = mateTaskGroupName(group.id);
  const others = group.others === true;
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 scroll-mt-3 gap-2"
      data-work-lane={group.id}
      data-work-others={others ? "" : undefined}
    >
      <div className={LANE_HEAD}>
        <LaneHeading
          action={!others && group.id === "queued" ? content.newTask("lane") : undefined}
          count={group.rows.length}
          id={id}
          inPanel
          lane={group.id}
          name={name}
        />
      </div>
      <ul className="m-0 grid list-none p-0">
        {group.rows.map((each) => {
          const row = content.rowOf(each);
          return (
            <TaskRow
              key={row.key}
              onPending={way.onPending}
              onPoint={way.onPoint}
              onPressPoint={way.onPressPoint}
              onOpen={() => {
                if (row.open.kind === "change")
                  return onOpenDraft({ key: row.key, number: row.open.number });
                onClose();
                row.onOpen();
              }}
              end={
                each.mate === undefined ? undefined : <OtherMate face={content.mateOf(each.mate)} />
              }
              muted={group.id === "merged" || group.id === "live"}
              press={
                !others && (group.id === "progress" || group.id === "review")
                  ? content.press(row)
                  : null
              }
              row={row}
            />
          );
        })}
      </ul>
    </section>
  );
}

/** The list the panel opens on. */
export function TasksList({
  view,
  mateName,
  projectName,
  face,
  content,
  titleId,
  onOpenDraft,
  onClose,
  onAsk,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  /** The project the Task Board is, by its name; `null` until read. */
  readonly projectName: string | null;
  /** The Mate's face: 20 px at its section's head, 56 px where its section holds no work. */
  readonly face: (size: 20 | 56) => ReactNode;
  readonly content: TasksPanelContent;
  readonly titleId: string | undefined;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
  /** Closes the panel into the Mate's composer (`TasksPanelContent.ask`); none without one. */
  readonly onAsk?: (() => void) | undefined;
}) {
  const { active, rest, backlog: backlogCount, drafts, review, merged, unread } = view;
  const groups = useMemo(() => [...active, ...rest], [active, rest]);
  const others = rest.filter((group) => group.others === true);
  const backlog = rest.filter((group) => group.others !== true && group.id === "queued");
  const landed = rest.filter((group) => group.others !== true && group.id !== "queued");
  // The other Mates' work under way stands folded, its count and faces alone, until opened; open
  // from the first where the Mate has no work and the Backlog none, so the panel opens on what is.
  const [othersOpen, setOthersOpen] = useState(active.length === 0 && backlog.length === 0);
  const othersCount = others.reduce((sum, group) => sum + group.rows.length, 0);
  const otherFaces = [
    ...new Set(others.flatMap((group) => group.rows.flatMap((row) => row.mate ?? []))),
  ].slice(0, 3);
  const way = useWorkWay(groups);
  const lanes = useId();
  const boardId = useId();
  const othersId = useId();
  const { hold } = content;
  // The Board holds nothing besides the Mate's own work: no task waiting, none under way or landed.
  const boardEmpty = backlog.length === 0 && others.length === 0 && landed.length === 0;
  const askPress = (variant: "primary" | "secondary") =>
    onAsk === undefined ? undefined : (
      <Button onClick={onAsk} size="sm" variant={variant}>
        <MessageSquareIcon aria-hidden="true" />
        {MATE_BAR_WORDS.noWorkPress(mateName)}
      </Button>
    );
  const laneId = (group: Pick<MateTaskGroup, "id" | "others">) =>
    `${lanes}-${group.id}${group.others === true ? "-others" : ""}`;
  // A step opens the Mate's own lane in the list, where it holds any work.
  const onStep = (step: WayStep) => {
    const lane = document.getElementById(laneId({ id: step }))?.closest("section");
    lane?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const lane = (group: MateTaskGroup) => (
    <WorkLane
      content={content}
      group={group}
      id={laneId(group)}
      key={laneId(group)}
      onClose={onClose}
      onOpenDraft={onOpenDraft}
      way={way}
    />
  );
  return (
    <div className="relative flex min-h-0 flex-auto flex-col">
      {/* Over the drawing's empty corner above its places, where a sheet's close stands. */}
      <Button
        aria-label="Close"
        className="absolute end-4 top-4 z-10"
        onClick={onClose}
        size="icon-sm"
        variant="ghost-muted"
      >
        <XIcon aria-hidden="true" />
      </Button>
      <div
        className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-3 pt-3 pb-4 *:shrink-0"
        data-review-body=""
      >
        {content.places((places) => (
          <WorkWay
            backlog={backlogCount}
            drafts={drafts}
            lead={{ face: face(20), name: mateName, said: MATE_BAR_WORDS.way.works(mateName) }}
            merged={merged}
            onPlace={(place) => {
              onClose();
              content.onPlace(place);
            }}
            onStep={onStep}
            places={places}
            review={review}
            shown={way.shown}
          />
        ))}
        <section aria-labelledby={titleId} className="grid min-w-0 gap-3">
          <div className={cn(SECTION_HEAD, "h-10")}>
            <span aria-hidden="true" className={GLYPH_COLUMN}>
              {face(20)}
            </span>
            <Text className="min-w-0 flex-1" id={titleId} render={<h2 />} truncate variant="title">
              {MATE_BAR_WORDS.work(mateName)}
            </Text>
          </div>
          {hold === undefined ? null : (
            <p className="flex items-center justify-between gap-3 px-2">
              <Text render={<span />} variant="remark">
                {hold.cause}
              </Text>
              <Button onClick={hold.onPress} size="sm" variant="secondary">
                {hold.press}
              </Button>
            </p>
          )}
          {active.length > 0 ? (
            <div className={LANES}>{active.map(lane)}</div>
          ) : boardEmpty ? (
            // Nothing anywhere: the Mate itself, free, on the panel's ground under its head, with
            // its two ways to work, its chat first.
            <EmptyState
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {askPress("primary")}
                  {content.newTask("beside")}
                </div>
              }
              className="min-h-48"
              level={3}
              mark={face(56)}
              title={MATE_BAR_WORDS.noWorkTitle(mateName)}
            >
              {MATE_BAR_WORDS.noWork.empty}
            </EmptyState>
          ) : (
            // Work stands elsewhere on the Board: one row where the Mate's would, its words on the
            // rows' titles' edge and its chat at its end.
            <EmptyState
              action={askPress("secondary")}
              mark={<span aria-hidden="true" className="-me-0.5 w-8 shrink-0" />}
              size="row"
            >
              <Text className="block" render={<span />} variant="heading">
                {MATE_BAR_WORDS.noWorkTitle(mateName)}
              </Text>
              <Text className="block" render={<span />} variant="description">
                {backlog.length > 0
                  ? MATE_BAR_WORDS.noWork.backlog
                  : MATE_BAR_WORDS.noWork.elsewhere}
              </Text>
            </EmptyState>
          )}
        </section>
        {boardEmpty && active.length === 0 ? null : <Separator className="mx-2 w-auto" />}
        <section aria-labelledby={boardId} className="grid min-w-0 gap-3">
          <div className={cn(SECTION_HEAD, "h-10")}>
            <span aria-hidden="true" className={GLYPH_COLUMN}>
              <SquareKanbanIcon className="size-5 text-muted-foreground" />
            </span>
            <Text className="min-w-0 flex-1" id={boardId} render={<h2 />} truncate variant="title">
              {projectName === null
                ? MATE_BAR_WORDS.taskBoard
                : MATE_BAR_WORDS.projectBoard(projectName)}
            </Text>
            <Button
              onClick={() => {
                onClose();
                content.onBoard();
              }}
              size="xs"
              variant="ghost-muted"
            >
              {MATE_BAR_WORDS.openBoard}
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </div>
          {boardEmpty ? null : (
            <div className={LANES}>
              {backlog.length === 0 ? (
                // The Backlog keeps its head and New task where it holds nothing while other lanes
                // hold work: the Board's first lane, one quiet line on its rows' titles' edge.
                <section aria-labelledby={laneId({ id: "queued" })} className="grid min-w-0 gap-1">
                  <div className={LANE_HEAD}>
                    <LaneHeading
                      action={content.newTask("lane")}
                      id={laneId({ id: "queued" })}
                      inPanel
                      lane="queued"
                      name={mateTaskGroupName("queued")}
                    />
                  </div>
                  <div className="flex min-h-8 items-center ps-12.5">
                    <EmptyState size="line">{NO_TASKS_WORDS.backlog}</EmptyState>
                  </div>
                </section>
              ) : (
                backlog.map(lane)
              )}
              {others.length === 0 ? null : (
                <Collapsible onOpenChange={setOthersOpen} open={othersOpen}>
                  <section aria-labelledby={othersId} className="grid min-w-0 gap-2">
                    {/* Its words on the lanes' names' edge, its chevron just before them. */}
                    <SectionHeader
                      className="ms-7 me-1.5"
                      count={
                        othersOpen ? (
                          othersCount
                        ) : (
                          <span className="flex items-center gap-2">
                            <Badge count>{othersCount}</Badge>
                            <span aria-hidden="true" className="flex shrink-0 -space-x-1.5">
                              {otherFaces.map((mate) => {
                                const its = content.mateOf(mate);
                                return (
                                  <MateFace
                                    key={mate}
                                    shape={its.shape}
                                    size={20}
                                    state="idle"
                                    tint={its.tint}
                                  />
                                );
                              })}
                            </span>
                          </span>
                        )
                      }
                      folds
                      id={othersId}
                      level={3}
                      size="group"
                      title={MATE_BAR_WORDS.otherMates}
                    />
                    <CollapsiblePanel>
                      <div className={LANES}>{others.map(lane)}</div>
                    </CollapsiblePanel>
                  </section>
                </Collapsible>
              )}
              {landed.map(lane)}
            </div>
          )}
        </section>
        {unread === undefined ? null : (
          <Text className="px-2" render={<p />} role="status" variant="note">
            {unread}
          </Text>
        )}
      </div>
    </div>
  );
}

/** The panel: the list, and a Draft of it read in place. */
export function TasksPanel({
  open,
  from,
  onOpenChange,
  opensOn,
  ...list
}: Omit<Parameters<typeof TasksList>[0], "titleId" | "onOpenDraft" | "onClose" | "onAsk"> & {
  readonly open: boolean;
  readonly from: HTMLElement | null;
  readonly onOpenChange: (open: boolean) => void;
  /** The Draft it opens on at once, in the design harness. */
  readonly opensOn?: number | undefined;
}) {
  const sheet = useReviewSheet(open);
  const titleId = useId();
  const [opening, setOpening] = useState(0);
  const [detail, setDetail] = useState(false);
  // Where focus goes once it closed, where a press in it sent the reader on: the composer.
  const [after, setAfter] = useState<(() => void) | undefined>(undefined);
  const { ask } = list.content;
  return (
    <ZeropsReviewDialog
      from={from}
      labelledBy={titleId}
      onClosed={() => {
        // Each opening starts on the list.
        setOpening((count) => count + 1);
        setDetail(false);
        setAfter(undefined);
      }}
      onFinalFocus={after}
      onOpenChange={onOpenChange}
      open={open}
      place={detail ? "panel-detail" : "panel"}
      sheet={sheet}
    >
      <PanelSteps
        {...list}
        key={opening}
        onAsk={
          ask === undefined
            ? undefined
            : () => {
                setAfter(() => ask);
                onOpenChange(false);
              }
        }
        onClose={() => onOpenChange(false)}
        onDetail={setDetail}
        opensOn={opensOn}
        titleId={titleId}
      />
    </ZeropsReviewDialog>
  );
}

function PanelSteps({
  opensOn,
  onDetail,
  titleId,
  ...list
}: Omit<Parameters<typeof TasksList>[0], "titleId" | "onOpenDraft"> & {
  readonly opensOn: number | undefined;
  readonly onDetail: (detail: boolean) => void;
  readonly titleId: string;
}) {
  const steps = useReleaseSteps(opensOn);
  const onChange = steps.step.view === "change";
  // The panel widens for a task's review and narrows back, in the frame the step itself moves.
  useLayoutEffect(() => onDetail(onChange), [onChange, onDetail]);
  return (
    <ZeropsReleaseSteps
      change={
        steps.shown === undefined
          ? null
          : list.content.detail({
              number: steps.shown.number,
              titleId: onChange ? titleId : undefined,
              onBack: steps.back,
              onClose: list.onClose,
            })
      }
      release={
        <TasksList
          {...list}
          onOpenDraft={(row) => steps.open({ key: row.key, change: { number: row.number } })}
          titleId={onChange ? undefined : titleId}
        />
      }
      steps={steps}
    />
  );
}
