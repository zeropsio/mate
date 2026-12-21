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
import {
  ChevronDownIcon,
  ChevronRightIcon,
  CircleIcon,
  GitBranchIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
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
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { MateFace } from "~/components/zerops/primitives";
import { BacklogEmpty } from "~/components/zerops/projectAutomation/BoardList";
import type { NewTaskAt } from "~/components/zerops/projectAutomation/NewBoardTask";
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
  /** A Backlog task's Assign, taking it into the Mate; `null` where it is not offered. */
  readonly assign: (row: MateBarRow) => ReactNode;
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
  turn,
  onPress,
}: {
  readonly label: string;
  /**
   * How it turns under the pointer: green where it moves the work on to a good end (Accept, Merge),
   * to the page's ink where it starts the work (a Backlog task's Assign); else it stays secondary.
   */
  readonly turn?: "affirming" | "inverting" | undefined;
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
      variant={turn ?? "secondary"}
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

/** A section's head, its title on the rows' left edge. */
const SECTION_HEAD = "flex h-9 min-w-0 items-center gap-2.5 ps-2 pe-1.5";
/** A lane's head, its name on the rows' left edge. */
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
  bare = false,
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
  /** A Backlog task's row: a card of its own in the Backlog's well, led by an open ring, its open always shown and its press only under the pointer. */
  readonly bare?: boolean;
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
  const item = (
    <li
      onBlur={() => onPoint(key, false)}
      onFocus={() => onPoint(key, true)}
      onPointerEnter={() => onPoint(key, true)}
      onPointerLeave={() => onPoint(key, false)}
      className={
        bare
          ? undefined
          : "group/row relative flex min-h-10 min-w-0 items-center gap-2 rounded-control pe-1.5 pointer-fine:hover:bg-item-hover"
      }
    />
  );
  const body = (
    <>
      <Button
        className="flex min-w-0 flex-1 text-start"
        data-release-row={row.key}
        onClick={onOpen}
        variant="bare"
      >
        <span
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2.5",
            bare ? "min-h-10 ps-3" : "min-h-10 ps-2",
          )}
        >
          {bare ? (
            // A task not started yet: an open ring on the number's ground, where its Draft's number
            // will stand, dimmer than the ink a mark takes.
            <Chip form="mark" muted>
              <CircleIcon aria-hidden="true" className="opacity-60" />
            </Chip>
          ) : row.act === undefined && row.waits ? (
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
      {press === null ? null : bare ? (
        <span className="me-2 flex shrink-0 opacity-0 transition-opacity duration-200 ease-out-strong group-focus-within/row:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100 pointer-fine:group-hover/row:opacity-100">
          <RowWayContext value={way}>{press}</RowWayContext>
        </span>
      ) : (
        <RowWayContext value={way}>{press}</RowWayContext>
      )}
      {bare ? (
        <ChevronRightIcon
          aria-hidden="true"
          className="me-3 size-4 shrink-0 text-muted-foreground"
        />
      ) : null}
      {/* Its open takes no room until the row is pointed at: the press stands at the row's end,
          and slides aside as the chevron opens in. */}
      <ChevronRightIcon
        aria-hidden="true"
        className={
          bare
            ? "hidden"
            : "pointer-events-none -ms-2 h-4 w-0 shrink-0 text-muted-foreground opacity-0 transition-[width,margin,opacity] duration-200 ease-out-strong group-focus-within/row:ms-0 group-focus-within/row:w-4 group-focus-within/row:opacity-100 motion-reduce:transition-none pointer-coarse:ms-0 pointer-coarse:w-4 pointer-coarse:opacity-100 pointer-fine:group-hover/row:ms-0 pointer-fine:group-hover/row:w-4 pointer-fine:group-hover/row:opacity-100"
        }
      />
    </>
  );
  return bare ? (
    <Card
      className="group/row min-w-0 flex-row items-center"
      render={item}
      size="none"
      variant="lifting"
    >
      {body}
    </Card>
  ) : (
    <li {...item.props}>{body}</li>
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
  headless = false,
  action,
  mateName,
}: {
  readonly group: MateTaskGroup;
  /** The Mate by its name, for an empty lane's line. */
  readonly mateName: string;
  readonly id: string;
  readonly content: TasksPanelContent;
  readonly way: WorkWayFollow;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
  /** Its rows alone, under a fold that heads it. */
  readonly headless?: boolean;
  /** Its head's one press, beside its count (a free Mate's Ask on its empty Drafts). */
  readonly action?: ReactNode;
}) {
  const name = mateTaskGroupName(group.id);
  const others = group.others === true;
  const empty =
    group.id === "queued" || others ? undefined : MATE_BAR_WORDS.emptyLane(mateName)[group.id];
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 scroll-mt-3 gap-1"
      data-work-lane={group.id}
      data-work-others={others ? "" : undefined}
    >
      {headless ? null : (
        <div className={cn(LANE_HEAD, "flex min-h-6 min-w-0 items-center gap-2")}>
          <Text className="min-w-0" id={id} render={<h3 />} truncate variant="heading">
            {name}
          </Text>
          {action ?? (!others && group.id === "queued" ? content.newTask("lane") : null)}
        </div>
      )}
      {group.rows.length === 0 && empty !== undefined ? (
        <Text className="ps-2 pe-2" render={<p />} variant="remark">
          {empty}
        </Text>
      ) : null}
      <ul className={cn("m-0 grid list-none p-0", group.id === "queued" ? "gap-1" : undefined)}>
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
              bare={group.id === "queued"}
              muted={group.id === "merged" || group.id === "live"}
              press={
                !others && (group.id === "progress" || group.id === "review")
                  ? content.press(row)
                  : !others && group.id === "queued"
                    ? content.assign(each)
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
  face,
  content,
  titleId,
  onOpenDraft,
  onClose,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  /** The Mate's face: 20 px at its section's head, 56 px where its section holds no work. */
  readonly face: (size: 20 | 56) => ReactNode;
  readonly content: TasksPanelContent;
  readonly titleId: string | undefined;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const { active, rest, backlog: backlogCount, drafts, review, merged, unread } = view;
  const groups = useMemo(() => [...active, ...rest], [active, rest]);
  const others = rest.filter((group) => group.others === true);
  // The Mate's work stands open until its title line folds it; each Task Board lane stands folded.
  const [workOpen, setWorkOpen] = useState(true);
  // The Task Board's folds standing open, by key: an open Backlog wears its plus for its count.
  const [openFolds, setOpenFolds] = useState<ReadonlySet<string>>(() => new Set());
  const othersCount = others.reduce((sum, group) => sum + group.rows.length, 0);
  const way = useWorkWay(groups);
  const lanes = useId();
  const boardId = useId();
  const { hold } = content;
  // A lane of the Mate's own as the list files it, or the same lane holding nothing.
  const own = (id: MateTaskGroup["id"]): MateTaskGroup =>
    groups.find((group) => group.id === id && group.others !== true) ?? { id, rows: [] };
  const backlogGroup = own("queued");
  const laneId = (group: Pick<MateTaskGroup, "id" | "others">) =>
    `${lanes}-${group.id}${group.others === true ? "-others" : ""}`;
  // A step opens the Mate's own lane in the list, where it holds any work.
  const onStep = (step: WayStep) => {
    const lane = document.getElementById(laneId({ id: step }))?.closest("section");
    lane?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const lane = (group: MateTaskGroup, action?: ReactNode, headless = false) => (
    <WorkLane
      action={action}
      content={content}
      group={group}
      headless={headless}
      id={laneId(group)}
      key={laneId(group)}
      mateName={mateName}
      onClose={onClose}
      onOpenDraft={onOpenDraft}
      way={way}
    />
  );
  // A Task Board lane under its fold: its chevron, its name, and its count at the end, 0 included.
  // `extra` stands in the count's place while the fold is open: the Backlog's plus.
  const fold = (
    key: string,
    title: ReactNode,
    count: number,
    body: ReactNode,
    extra?: ReactNode,
  ) => {
    const open = openFolds.has(key);
    const swapped = open && extra !== undefined && extra !== null;
    return (
      <Collapsible
        key={key}
        onOpenChange={(next) => {
          setOpenFolds((was) => {
            const now = new Set(was);
            if (next) now.add(key);
            else now.delete(key);
            return now;
          });
        }}
        open={open}
      >
        <section aria-labelledby={`${lanes}-fold-${key}`} className="grid min-w-0 gap-1">
          <h3 className="m-0 flex min-w-0 items-center gap-1" id={`${lanes}-fold-${key}`}>
            <CollapsibleTrigger
              className="group/fold flex h-10 min-w-0 flex-1 items-center gap-1.5 rounded-control ps-2 pe-1.5 text-start text-body font-medium text-foreground pointer-fine:hover:bg-item-hover"
              data-board-fold={key}
            >
              {/* The chevron's glyph sits 6 px into its box: pulled back by that, its stroke starts on
                  the section title's edge. Under the pointer it and the name lean a step right. */}
              <span className="-ms-1.5 flex min-w-0 flex-1 items-center gap-1.5 transition-transform duration-200 ease-out-strong motion-reduce:transition-none pointer-fine:group-hover/fold:translate-x-1">
                <ChevronRightIcon
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/fold:rotate-90 motion-reduce:transition-none"
                />
                <span className="min-w-0 flex-1 truncate">{title}</span>
              </span>
              {swapped ? null : (
                <Badge className="h-5.5 min-w-5.5" count>
                  {/* A step over the count's own size. Its line box is the type's em, where a figure
                    sits half a pixel high: a pixel on top brings the figure to the circle's middle. */}
                  <span className="pt-px text-caption leading-none">{count}</span>
                </Badge>
              )}
            </CollapsibleTrigger>
            {swapped ? <span className="me-0.75 flex shrink-0">{extra}</span> : null}
          </h3>
          <CollapsiblePanel>{body}</CollapsiblePanel>
        </section>
      </Collapsible>
    );
  };
  return (
    <div className="relative flex min-h-0 flex-auto flex-col">
      {/* Over the drawing's corner, where a sheet's close stands, cut out of the drawing's well in
          the panel's own ground: a 36 px notch whose inner corner and both joins to the well's
          edges run on the card radius (12 px). */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute end-3 top-3 z-10 size-12 fill-popover"
        viewBox="0 0 48 48"
      >
        <path d="M0 0H48V48Q48 36 36 36H24Q12 36 12 24V12Q12 0 0 0Z" />
      </svg>
      <Button
        aria-label="Close"
        className="absolute end-3 top-3 z-10"
        onClick={onClose}
        size="icon-md"
        variant="ghost-muted"
      >
        <XIcon aria-hidden="true" />
      </Button>
      <div
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-3 pb-4 *:shrink-0"
        data-review-body=""
      >
        {content.places((places) => (
          <WorkWay
            backlog={backlogCount}
            drafts={drafts}
            lead={{ face: face(20), name: mateName, said: MATE_BAR_WORDS.way.works(mateName) }}
            // Where HQ's release offer says no number (no Production of the app's own), main's ring
            // says what its fold below lists, as that fold's count does.
            mainCount={own("merged").rows.length}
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
        {/* One section that folds in place under its title line: folded, its counts and a chevron
            fade in and its lanes slide shut. */}
        <Collapsible onOpenChange={setWorkOpen} open={workOpen}>
          <section aria-labelledby={titleId} className="grid min-w-0">
            <CollapsibleTrigger className="group/work flex h-9 w-full min-w-0 items-center gap-2.5 rounded-control ps-2 pe-1.5 text-start pointer-fine:hover:bg-item-hover">
              <Text className="min-w-0" id={titleId} render={<h2 />} truncate variant="lead">
                {MATE_BAR_WORDS.work(mateName)}
              </Text>
              <Text
                aria-hidden={workOpen}
                className={cn(
                  "min-w-0 flex-1 transition-opacity duration-200 motion-reduce:transition-none",
                  workOpen ? "opacity-0" : "opacity-100",
                )}
                render={<span />}
                truncate
                variant="meta"
              >
                {MATE_BAR_WORDS.workFolded(drafts, review)}
              </Text>
              <ChevronDownIcon
                aria-hidden="true"
                className={cn(
                  "size-4 shrink-0 text-muted-foreground transition-[opacity,rotate] duration-200 motion-reduce:transition-none",
                  workOpen ? "opacity-0 pointer-fine:group-hover/work:opacity-100" : "opacity-100",
                  workOpen && "rotate-180",
                )}
              />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className="grid min-w-0 gap-3 pt-3">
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
                {/* Drafts and Pull requests stand whether they hold work or none, each saying so. */}
                <div className={LANES}>
                  {lane(own("progress"))}
                  {lane(own("review"))}
                </div>
              </div>
            </CollapsiblePanel>
          </section>
        </Collapsible>
        {/* Inset by the rows' own edge; the rule itself spans its parent, so a margin would overflow. */}
        <div className="px-2">
          <Separator />
        </div>
        <section aria-labelledby={boardId} className="grid min-w-0 gap-3">
          <div className={SECTION_HEAD}>
            <Text className="min-w-0 flex-1" id={boardId} render={<h2 />} truncate variant="lead">
              {MATE_BAR_WORDS.projectOverview}
            </Text>
            <Button
              onClick={() => {
                onClose();
                content.onBoard();
              }}
              size="sm"
              variant="outline"
            >
              <SquareKanbanIcon aria-hidden="true" />
              {MATE_BAR_WORDS.openBoard}
            </Button>
          </div>
          {/* Every lane folded until opened, its count beside its name; the Backlog's empty state
              shows only once it is open. */}
          <div className="grid min-w-0 gap-1">
            {fold(
              "queued",
              mateTaskGroupName("queued"),
              backlogGroup.rows.length,
              backlogGroup.rows.length === 0 ? (
                <div className="pt-1">
                  <BacklogEmpty mateName={mateName} newTask={content.newTask("backlog")} />
                </div>
              ) : (
                // As the empty Backlog's well: each task a card in it, its add press at the foot.
                // 4 px all round: the cards' control radius and it make the well's card radius.
                <Card className="mt-1" size="none" variant="well">
                  <div className="grid gap-1 p-1">
                    {lane(backlogGroup, undefined, true)}
                    <span className="flex py-1">{content.newTask("well")}</span>
                  </div>
                </Card>
              ),
              backlogGroup.rows.length === 0 ? null : content.newTask("fold"),
            )}
            {others.length === 0
              ? null
              : fold(
                  "others",
                  MATE_BAR_WORDS.otherMates,
                  othersCount,
                  <div className={LANES}>{others.map((group) => lane(group))}</div>,
                )}
            {fold(
              "merged",
              <span className="flex min-w-0 items-center gap-1.5">
                {MATE_BAR_WORDS.mergedTo}
                <Text
                  className="inline-flex items-center gap-1 font-normal text-muted-foreground"
                  render={<span />}
                  variant="code"
                >
                  <GitBranchIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  main
                </Text>
              </span>,
              own("merged").rows.length,
              lane(own("merged"), undefined, true),
            )}
            {fold(
              "live",
              MATE_BAR_WORDS.released,
              own("live").rows.length,
              lane(own("live"), undefined, true),
            )}
          </div>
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
}: Omit<Parameters<typeof TasksList>[0], "titleId" | "onOpenDraft" | "onClose"> & {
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
  return (
    <ZeropsReviewDialog
      from={from}
      labelledBy={titleId}
      onClosed={() => {
        // Each opening starts on the list.
        setOpening((count) => count + 1);
        setDetail(false);
      }}
      onOpenChange={onOpenChange}
      open={open}
      place={detail ? "panel-detail" : "panel"}
      sheet={sheet}
    >
      <PanelSteps
        {...list}
        key={opening}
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
