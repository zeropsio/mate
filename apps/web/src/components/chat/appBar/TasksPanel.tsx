/**
 * The Mate's work, as the panel its button in the head opens. The way its work goes on top
 * (`WorkWay`), with how many stand at each step, where main stands and the places it builds, and in
 * its corner the way to the whole Board; then
 * its own work under way, its Drafts and its Pull requests, each lane only where it holds work, or
 * with none that the Mate is free and how it gets some; then the project's Backlog, folded to its
 * count until opened; and at its foot, always in sight, the
 * project's release (`ReleaseTray`), folded to how it stands, opening whole over the list. What landed and what other Mates do is the Board's to
 * list. A row of the Mate's own that waits on a press the reader makes carries it (Accept, Merge); a
 * row itself opens its change's review in the same panel, with the way back (`useReleaseSteps`), or
 * its task. It floats over the page's right edge as the review's dialog does, and moves nothing
 * behind it.
 */
import {
  MATE_BAR_WORDS,
  mateTaskGroupName,
  type MateBarRelease,
  type MateBarRow,
  type MateTaskGroup,
  type ReleaseOpens,
} from "@t3tools/client-runtime/zerops/mateBar";
import { RELEASE_HELD } from "@t3tools/client-runtime/zerops/appOffers";
import { releasingWords } from "@t3tools/client-runtime/zerops/work/mergedGate";
import { ChevronDownIcon, ChevronRightIcon, SquareKanbanIcon, XIcon } from "lucide-react";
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
import { OpensSign } from "~/components/ui/opens";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { BacklogEmpty, NoNumberMark } from "~/components/zerops/projectAutomation/BoardList";
import type { NewBoardTask } from "~/components/zerops/projectAutomation/NewBoardTask";
import { LeaveDialogContext } from "~/components/zerops/gitBrowser/GitBrowserLink";
import { PressAnswer } from "~/components/zerops/process/ChangeCard";
import type { PressSaid } from "~/components/zerops/process/ChangeSeat";
import { ReleaseTrayContext, type SentRelease } from "~/components/zerops/review/ReleaseCard";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import { useWorkWay, type WorkWayFollow } from "~/components/zerops/workWay/useWorkWay";
import { WorkWay } from "~/components/zerops/workWay/WorkWay";
import type { WayPlace, WayStep } from "~/components/zerops/workWay/workWay.logic";
import { RELEASE_MARK } from "./releaseMark";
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
   * The Board's New task (`NewBoardTaskOver`): its press is the empty Backlog's one press, its
   * dialog the panel's own, so the Backlog filling up leaves it open.
   */
  readonly newTask: NewBoardTask;
}

/** What the release's card is handed where it stands. */
export interface ReleaseCardShown {
  /** The release it shows, for one HQ made; none: the next. */
  readonly tag: string | undefined;
  /** Shuts what it stands in, as a press leads elsewhere. */
  readonly close: () => void;
  /** Reads a change it lists in place; none: the change's own review, the card going first. */
  readonly onChange?:
    | ((change: { readonly key: string; readonly number: number }) => void)
    | undefined;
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
  /** Why it cannot be sent now: its tooltip says it early, and pressed the row says it. */
  readonly held: string | undefined;
  /** What came of the last press, where it did not simply go through: said under the row. */
  readonly said: PressSaid | undefined;
  readonly onPress: () => void;
}) {
  const way = use(RowWayContext);
  useEffect(() => way?.onPending(pending), [pending, way]);
  const answer = said === undefined ? null : <PressAnswer className={PRESS_SAID} said={said} />;
  if (pending)
    return (
      <>
        <Text
          className="inline-flex h-6 shrink-0 items-center gap-1.5 px-2"
          render={<span />}
          role="status"
          variant="meta"
        >
          <Spinner aria-hidden="true" size="xs" tone="busy" />
          {busyLabel}
        </Text>
        {answer}
      </>
    );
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
  return (
    <>
      <span className={cn("flex shrink-0", way?.underPointer === true && UNDER_POINTER)}>
        {held === undefined ? (
          button
        ) : (
          <Tooltip>
            <TooltipTrigger render={button} />
            <TooltipPopup>{held}</TooltipPopup>
          </Tooltip>
        )}
      </span>
      {answer}
    </>
  );
}

/**
 * A press over a top corner of the drawing's well, cut out of the well in the panel's own ground:
 * 4 px around the press, its inner corner and both joins to the well's edges on the card radius.
 * `className` puts it there.
 */
function WellCorner({
  side,
  className,
  children,
}: {
  readonly side: "start" | "end";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const start = side === "start";
  const join = (at: string) => (
    <svg
      aria-hidden="true"
      className={cn("absolute size-3 fill-card", at, !start && "-scale-x-100")}
      viewBox="0 0 12 12"
    >
      <path d="M0 0H12Q0 0 0 12Z" />
    </svg>
  );
  return (
    <div
      className={cn(
        "absolute z-10 flex bg-card pb-1",
        start ? "rounded-ee-card pe-1" : "rounded-es-card ps-1",
        className,
      )}
    >
      {join(start ? "start-full top-0" : "end-full top-0")}
      {join(start ? "start-0 top-full" : "end-0 top-full")}
      {children}
    </div>
  );
}

/** A section's title, on the rows' left edge. */
const SECTION_TITLE = "min-w-0 px-2 font-medium";
/** What came of a row's press, on a line of its own under the row, at its title's edge. */
const PRESS_SAID = "order-last w-full ps-12 pb-2.5";

/** A press drawn while its row is pointed at or holds the focus, and always on touch. */
const UNDER_POINTER =
  "opacity-0 transition-opacity duration-200 ease-out-strong group-focus-within/row:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100 pointer-fine:group-hover/row:opacity-100";

/** What a row's press tells the drawing over the list: pointed at, and on its way. */
interface RowWay {
  /** The press alone waits for the pointer: its answer and its spinner always show. */
  readonly underPointer: boolean;
  readonly onPressPoint: (on: boolean) => void;
  readonly onPending: (pending: boolean) => void;
}
const RowWayContext = createContext<RowWay | undefined>(undefined);

/**
 * A work's row: what it is known by, its title, then its press or where it stands. Its open takes
 * no room until the row is pointed at: the chevron opens in at its end.
 */
function TaskRow({
  row,
  press,
  waiting = false,
  onOpen,
  onPoint,
  onPressPoint,
  onPending,
}: {
  readonly row: MatePopoverRow;
  readonly press: ReactNode;
  /** A Backlog task's row: known by a bare `#`, no change yet, its press only under the pointer. */
  readonly waiting?: boolean;
  readonly onOpen: () => void;
  /** The pointer or the focus is on it. */
  readonly onPoint: (key: string, on: boolean) => void;
  readonly onPressPoint: (key: string, on: boolean) => void;
  readonly onPending: (key: string, pending: boolean) => void;
}) {
  const { key } = row;
  const way = useMemo<RowWay>(
    () => ({
      underPointer: waiting,
      onPressPoint: (on) => onPressPoint(key, on),
      onPending: (pending) => onPending(key, pending),
    }),
    [key, onPending, onPressPoint, waiting],
  );
  return (
    <li
      className="group/row relative flex min-h-10 min-w-0 flex-wrap items-center gap-x-2 rounded-control pe-2 pointer-fine:hover:bg-item-hover"
      onBlur={() => onPoint(key, false)}
      onFocus={() => onPoint(key, true)}
      onPointerEnter={() => onPoint(key, true)}
      onPointerLeave={() => onPoint(key, false)}
    >
      <Button
        className="flex min-w-0 flex-1 text-start"
        data-release-row={row.key}
        onClick={onOpen}
        variant="bare"
      >
        <span className="flex min-h-10 min-w-0 flex-1 items-center gap-2 ps-2">
          {waiting ? (
            <NoNumberMark />
          ) : row.act === undefined && row.waits ? (
            <WaitsOnYou>
              <WorkLead row={row} />
            </WaitsOnYou>
          ) : (
            <WorkLead row={row} />
          )}
          <Text
            className="min-w-0 flex-1 font-normal max-sm:my-1 max-sm:line-clamp-3 sm:truncate"
            render={<span />}
            variant="heading"
          >
            {row.title}
          </Text>
          {press === null ? (
            <span className="flex max-w-36 min-w-0 justify-end">
              <WorkRowEnd row={row} />
            </span>
          ) : null}
        </span>
      </Button>
      {press === null ? null : (
        // Its press keeps the row's own line, what came of it takes the next one.
        <RowWayContext value={way}>{press}</RowWayContext>
      )}
      {/* One thing at a row's end: its press, else the sign that the row opens. */}
      {press === null || waiting ? <OpensSign /> : null}
    </li>
  );
}

/** Between two parts of the panel, on its content's own edges. */
function PartRule() {
  return <Separator className="mx-2 data-[orientation=horizontal]:w-auto" />;
}

/** One lane's rows, each with its press and where it opens. */
function LaneRows({
  group,
  content,
  way,
  onOpenDraft,
  onClose,
}: {
  readonly group: MateTaskGroup;
  readonly content: TasksPanelContent;
  readonly way: WorkWayFollow;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const waiting = group.id === "queued";
  return (
    <ul className={cn("m-0 grid list-none p-0", waiting ? "gap-1" : "gap-0.5")}>
      {group.rows.map((each) => {
        const row = content.rowOf(each);
        return (
          <TaskRow
            key={row.key}
            onOpen={() => {
              if (row.open.kind === "change")
                return onOpenDraft({ key: row.key, number: row.open.number });
              onClose();
              row.onOpen();
            }}
            onPending={way.onPending}
            onPoint={way.onPoint}
            onPressPoint={way.onPressPoint}
            press={waiting ? content.assign(each) : content.press(row)}
            row={row}
            waiting={waiting}
          />
        );
      })}
    </ul>
  );
}

/**
 * The Mate with no work under way: that it is free and how it gets some, or that it works on what
 * has no Draft yet; the Mate itself looks over the rule under it.
 */
function NoWork({
  mateName,
  working,
  face,
  titleId,
}: {
  readonly mateName: string;
  readonly working: boolean;
  readonly face: ReactNode;
  readonly titleId: string | undefined;
}) {
  const words = MATE_BAR_WORDS.noWork(mateName)[working ? "working" : "free"];
  return (
    <section
      aria-labelledby={titleId}
      className="relative mx-2 grid min-h-37.5 content-start gap-1.5 pt-5"
      data-work-free=""
    >
      <Text className="font-medium" id={titleId} render={<h2 />} variant="lead">
        {words.title}
      </Text>
      <Text className="max-w-64" render={<p />} variant="description">
        {words.line}
      </Text>
      {/* Cut by the rule it stands behind, a third of it under the edge, with room over it to hop.
          Clipped as overflow, not as paint: a face rising from under the rule never makes the list
          taller, whose scrollbar would squeeze the drawing for a moment. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-5 -top-40 bottom-0 overflow-clip"
      >
        <span className="absolute end-11 bottom-0 h-21">{face}</span>
      </span>
    </section>
  );
}

/** The project's release as the panel shows it: how it stands, and what it opens. */
export interface PanelRelease {
  readonly release: MateBarRelease;
  readonly card: (shown: ReleaseCardShown) => ReactNode;
  /** Opens what has a sheet of its own: a roll back on its way, a first Put live. */
  readonly onSheet: (opens: Exclude<ReleaseOpens, { readonly kind: "card" }>) => void;
}

/** Nothing merged yet, or Production not the reader's to see: its words are all there is. */
const releaseHolds = ({ waits, look, opens }: MateBarRelease) =>
  waits !== null || look !== "rest" || opens.kind !== "card";

/** The tray's one press takes its whole head: a press anywhere on it opens or folds the release. */
const HEAD_PRESS = "static after:absolute after:inset-0";

/**
 * The project's release at the panel's foot, always in sight: folded, how it stands in the Merged
 * gate's words and, where the reader can make one, the press to review it; open, the release's card
 * whole under the same head, over as much of the list as it needs.
 */
function ReleaseTray({
  release: { release, card, onSheet },
  asked,
  onAsked,
  onChange,
  onClose,
}: {
  readonly release: PanelRelease;
  /** The reader wants it open: it opens where it has a card. */
  readonly asked: boolean;
  readonly onAsked: (asked: boolean) => void;
  readonly onChange: ReleaseCardShown["onChange"];
  readonly onClose: () => void;
}) {
  const titleId = useId();
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [sent, setSent] = useState<SentRelease>();
  const [held, setHeld] = useState(false);
  const tray = useMemo(() => ({ actions, onSent: setSent, onHeld: setHeld }), [actions]);
  const { opens, waits } = release;
  // Sent from its card, it runs here at once, in the words HQ's gate says a moment later.
  const running = release.look === "offered" ? sent : undefined;
  const look = running === undefined ? release.look : "releasing";
  const { head: said, detail } =
    running !== undefined
      ? releasingWords(running.tag, running.runs, running.pushes)
      : held && release.look === "offered"
        ? { head: RELEASE_HELD, detail: undefined }
        : (release.production ?? { head: release.said, detail: release.detail });
  const holds = releaseHolds(release);
  const open = asked && holds && opens.kind === "card";
  const marked = look === "releasing" || look === "rollingBack" || look === "failed";
  return (
    <Collapsible
      className={cn(
        "relative isolate flex min-h-0 flex-[0_1_auto] flex-col border-t border-rule transition-[flex-grow] duration-200 ease-out-strong motion-reduce:transition-none",
        // On a phone it takes the list's room under the drawing, its slide at the thumb.
        open && "max-sm:grow",
      )}
      data-release-tray=""
      onOpenChange={onAsked}
      open={open}
      render={<section aria-labelledby={titleId} />}
    >
      {/* Dots spread from the panel's bottom right corner, behind the release's words. */}
      <span
        aria-hidden="true"
        className="surface-dots pointer-events-none absolute inset-x-0 bottom-0 -z-1 h-full max-h-32"
      />
      <div
        className={cn(
          "relative flex shrink-0 items-center gap-3 px-5 pt-5 transition-[padding] duration-200 ease-out-strong motion-reduce:transition-none",
          open ? "pb-0" : "pb-5",
        )}
      >
        <div className="grid min-w-0 flex-1 gap-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <Text className="font-medium" id={titleId} render={<h2 />} variant="headline">
              {said}
            </Text>
            {release.production === undefined || release.pushes === true ? null : (
              <Badge tone="success">{MATE_BAR_WORDS.live}</Badge>
            )}
            {/* Folded, a release that runs or failed wears its mark after its words, which keep
                their place; open, the card under it says it. */}
            {!marked ? null : (
              <span
                aria-hidden="true"
                className={cn(
                  "flex shrink-0 items-center transition-opacity duration-200 motion-reduce:transition-none",
                  open && look !== "failed" && "opacity-0",
                )}
              >
                {RELEASE_MARK[look]}
              </span>
            )}
          </div>
          {detail === undefined ? null : (
            <Text render={<p />} variant="description">
              {detail}
            </Text>
          )}
        </div>
        {/* The open card's settings press stands here (`ReleaseTrayContext`), over the head's own. */}
        <span className="relative z-1 flex shrink-0 empty:hidden" ref={setActions} />
        {!holds ? null : opens.kind !== "card" ? (
          <Button
            aria-label={MATE_BAR_WORDS.releaseShow}
            className={cn("-me-1.5", HEAD_PRESS)}
            onClick={() => {
              onClose();
              onSheet(opens);
            }}
            size="icon-sm"
            variant="ghost-muted"
          >
            <ChevronRightIcon aria-hidden="true" />
          </Button>
        ) : !open && waits?.can === true ? (
          <CollapsibleTrigger render={<Button className={HEAD_PRESS} />}>
            {MATE_BAR_WORDS.releaseReview}
          </CollapsibleTrigger>
        ) : (
          <CollapsibleTrigger
            aria-label={open ? MATE_BAR_WORDS.releaseFold : MATE_BAR_WORDS.releaseShow}
            render={
              <Button className={cn("-me-1.5", HEAD_PRESS)} size="icon-sm" variant="ghost-muted" />
            }
          >
            <ChevronDownIcon
              aria-hidden="true"
              className={cn(
                "size-4 transition-transform duration-200 ease-out-strong motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </CollapsibleTrigger>
        )}
      </div>
      {/* It opens to the height the card asks for: shut, the card would give its own up to it. */}
      <CollapsiblePanel className="flex min-h-0 flex-col data-starting-style:*:shrink-0 max-sm:flex-auto">
        <ReleaseTrayContext value={tray}>
          {/* A site opened beside the chat from it closes the panel, so it shows. */}
          <LeaveDialogContext value={onClose}>
            {card({ tag: opens.kind === "card" ? opens.tag : undefined, close: onClose, onChange })}
          </LeaveDialogContext>
        </ReleaseTrayContext>
      </CollapsiblePanel>
    </Collapsible>
  );
}

/** The list the panel opens on. */
export function TasksList({
  view,
  mateName,
  working,
  face,
  content,
  release,
  opensRelease = false,
  titleId,
  onOpenDraft,
  onClose,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  /** The Mate has a turn running: with no Draft yet, it is still not free. */
  readonly working: boolean;
  /** The Mate's face: 20 px in the drawing, 124 px where it holds no work. */
  readonly face: (size: 20 | 124) => ReactNode;
  readonly content: TasksPanelContent;
  /** The project's release; `null` with no application, or until its Merged gate is read. */
  readonly release: PanelRelease | null;
  /** The release stands open at once, in the design harness. */
  readonly opensRelease?: boolean | undefined;
  readonly titleId: string | undefined;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const { active, rest, backlog: backlogCount, drafts, review, merged, read, unread } = view;
  const groups = useMemo(() => [...active, ...rest], [active, rest]);
  // The Backlog stands folded to its count until opened.
  const [backlogOpen, setBacklogOpen] = useState(false);
  const [releaseAsked, setReleaseAsked] = useState(opensRelease);
  const releaseOpen =
    releaseAsked &&
    release !== null &&
    release.release.opens.kind === "card" &&
    releaseHolds(release.release);
  const way = useWorkWay(groups);
  // Its fold under the pointer or the focus lights the Backlog in the drawing, as its rows do.
  const [backlogPointed, setBacklogPointed] = useState(false);
  const shown =
    backlogPointed && way.shown.step === undefined
      ? { ...way.shown, step: "queued" as const }
      : way.shown;
  const lanes = useId();
  const { hold } = content;
  const own = (id: MateTaskGroup["id"]): MateTaskGroup =>
    groups.find((group) => group.id === id && group.others !== true) ?? { id, rows: [] };
  const backlog = own("queued");
  const laneId = (id: string) => `${lanes}-${id}`;
  const toBoard = () => {
    onClose();
    content.onBoard();
  };
  // A step opens its lane in the list, the Backlog unfolded; what merged is the Board's to list.
  const onStep = (step: WayStep) => {
    if (step === "merged") return toBoard();
    if (step === "queued") setBacklogOpen(true);
    const lane = document.getElementById(laneId(step))?.closest("section");
    lane?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const rowsOf = (group: MateTaskGroup) => (
    <LaneRows
      content={content}
      group={group}
      onClose={onClose}
      onOpenDraft={onOpenDraft}
      way={way}
    />
  );
  return (
    <div className="relative flex min-h-0 flex-auto flex-col">
      {/* A phone's sheet closes by its bar. */}
      <WellCorner className="end-3 top-3 max-sm:hidden" side="end">
        <Button aria-label="Close" onClick={onClose} size="icon-md" variant="ghost-muted">
          <XIcon aria-hidden="true" />
        </Button>
      </WellCorner>
      {/* Past the window's height the list gives way first, down to the drawing; then the release. */}
      <div
        className={cn(
          "flex min-h-40 flex-[0_999_auto] flex-col overflow-y-auto overscroll-contain px-3 pt-3 pb-4 transition-[flex-grow] duration-200 ease-out-strong *:shrink-0 motion-reduce:transition-none max-sm:pt-1",
          !releaseOpen && "max-sm:grow",
        )}
        data-review-body=""
      >
        {content.places((places) => (
          // The way to the Board is the drawing's: it goes with it as the list scrolls.
          <div className="relative">
            <WellCorner className="start-0 top-0" side="start">
              {/* On a phone its sign alone, as in the bar: the drawing's first stops stand closer. */}
              <Button
                aria-label={MATE_BAR_WORDS.taskBoard}
                onClick={toBoard}
                size="seat"
                variant="ghost-muted"
              >
                <SquareKanbanIcon aria-hidden="true" />
                <span className="max-sm:hidden">{MATE_BAR_WORDS.taskBoard}</span>
              </Button>
            </WellCorner>
            <WorkWay
              backlog={backlogCount}
              drafts={drafts}
              lead={{ face: face(20), name: mateName, said: MATE_BAR_WORDS.way.works(mateName) }}
              // Where HQ's release offer says no number (no Production of the app's own), main's ring
              // counts what the project's merged list holds.
              mainCount={own("merged").rows.length}
              merged={merged}
              onPlace={(place) => {
                onClose();
                content.onPlace(place);
              }}
              onStep={onStep}
              places={places}
              review={review}
              shown={shown}
            />
          </div>
        ))}
        {/* An open release would cut the lanes in half on a phone: there it stands in their place. */}
        <div className={cn("flex min-w-0 flex-col *:shrink-0", releaseOpen && "max-sm:hidden")}>
          {!read ? null : active.length === 0 ? (
            <NoWork face={face(124)} mateName={mateName} titleId={titleId} working={working} />
          ) : (
            <div className="grid min-w-0 gap-3 pt-4 pb-7.5">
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
              {active.map((group, index) => (
                <section
                  aria-labelledby={laneId(group.id)}
                  className="grid min-w-0 scroll-mt-3 gap-1.5"
                  data-work-lane={group.id}
                  key={group.id}
                >
                  {/* The panel is named by its first lane's title. */}
                  <span className="flex min-w-0" id={index === 0 ? titleId : undefined}>
                    <Text
                      className={SECTION_TITLE}
                      id={laneId(group.id)}
                      render={<h2 />}
                      truncate
                      variant="headline"
                    >
                      {MATE_BAR_WORDS.lane(mateName, mateTaskGroupName(group.id))}
                    </Text>
                  </span>
                  {rowsOf(group)}
                </section>
              ))}
            </div>
          )}
          {read ? <PartRule /> : null}
          <Collapsible onOpenChange={setBacklogOpen} open={backlogOpen}>
            <section
              aria-labelledby={laneId("queued")}
              className="grid min-w-0 scroll-mt-3 pt-4"
              data-work-lane="queued"
            >
              <h2 className="m-0 flex" id={laneId("queued")}>
                <CollapsibleTrigger
                  className="group/fold flex h-10 w-full min-w-0 items-center gap-2 rounded-control px-2 text-start"
                  data-board-fold="queued"
                  onBlur={() => setBacklogPointed(false)}
                  onFocus={() => setBacklogPointed(true)}
                  onPointerEnter={() => setBacklogPointed(true)}
                  onPointerLeave={() => setBacklogPointed(false)}
                >
                  <Text className="font-medium" render={<span />} variant="headline">
                    {mateTaskGroupName("queued")}
                  </Text>
                  {backlog.rows.length === 0 ? null : (
                    <Badge count round tone="neutral">
                      {String(backlog.rows.length)}
                    </Badge>
                  )}
                  {/* Under the panel's close and over the release's own, on one line down the edge,
                    its ground lit as the release's is. */}
                  <span className="-me-1.5 ms-auto grid size-7 shrink-0 place-items-center rounded-control text-muted-foreground transition-colors duration-150 pointer-fine:group-hover/fold:bg-item-hover pointer-fine:group-hover/fold:text-foreground">
                    <ChevronDownIcon
                      aria-hidden="true"
                      className="size-4 transition-[rotate] duration-200 ease-out-strong group-aria-expanded/fold:rotate-180 motion-reduce:transition-none"
                    />
                  </span>
                </CollapsibleTrigger>
              </h2>
              <CollapsiblePanel>
                {backlog.rows.length === 0 ? (
                  // It grows from its centre as the fold opens, and goes back into it as it shuts.
                  <div className="origin-center pt-4 transition-[scale,opacity] duration-250 ease-out-strong motion-reduce:transition-none starting:scale-30 starting:opacity-0 in-data-ending-style:scale-30 in-data-ending-style:opacity-0">
                    <BacklogEmpty mateName={mateName} newTask={content.newTask.press("backlog")} />
                  </div>
                ) : (
                  <div className="min-w-0 pt-1">{rowsOf(backlog)}</div>
                )}
              </CollapsiblePanel>
            </section>
          </Collapsible>
          {unread === undefined ? null : (
            <Text className="px-2 pt-4" render={<p />} role="status" variant="note">
              {unread}
            </Text>
          )}
        </div>
      </div>
      {release === null ? null : (
        <ReleaseTray
          asked={releaseAsked}
          onAsked={setReleaseAsked}
          onChange={onOpenDraft}
          onClose={onClose}
          release={release}
        />
      )}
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
      {list.content.newTask.dialog}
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
