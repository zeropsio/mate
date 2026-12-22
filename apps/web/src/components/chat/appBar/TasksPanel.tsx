/**
 * The Mate's work, as the panel its button in the head opens. The way its work goes on top
 * (`WorkWay`), with how many stand at each step, where main stands and the places it builds; then
 * its own work under way, its Drafts and its Pull requests, each lane only where it holds work, or
 * with none that the Mate is free and how it gets some; then the project's Backlog, folded to its
 * count until opened, with the way to the whole Board. Between them the project's release, while one
 * waits, runs or just landed: its row opens the whole release in the panel, as main in the drawing
 * does at any time. What landed and what other Mates do is the Board's to list. A row of the Mate's own that waits on a press the reader makes carries it
 * (Accept, Merge); a row itself opens its change's review in the same panel, with the way back
 * (`useReleaseSteps`), or its task. It floats over the page's right edge as the review's dialog
 * does, and moves nothing behind it.
 */
import {
  MATE_BAR_WORDS,
  mateTaskGroupName,
  type MateBarRelease,
  type MateBarRow,
  type MateTaskGroup,
  type ReleaseOpens,
} from "@t3tools/client-runtime/zerops/mateBar";
import { ArrowLeftIcon, ChevronDownIcon, ChevronRightIcon, XIcon } from "lucide-react";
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
import { Chip } from "~/components/ui/chip";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "~/components/ui/collapsible";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { BacklogEmpty } from "~/components/zerops/projectAutomation/BoardList";
import type { NewTaskAt } from "~/components/zerops/projectAutomation/NewBoardTask";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import type { ReleaseDialogChange } from "~/components/zerops/review/ZeropsReleaseSteps.logic";
import { useWorkWay, type WorkWayFollow } from "~/components/zerops/workWay/useWorkWay";
import { WorkWay } from "~/components/zerops/workWay/WorkWay";
import type { WayPlace, WayStep } from "~/components/zerops/workWay/workWay.logic";
import { RELEASE_MARK } from "./releaseMark";
import { releaseShown, type TasksPanelView } from "./tasksPanel.logic";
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
   * The Board's New task where it stands (`NewBoardTask`): the empty Backlog's one press.
   */
  readonly newTask: (at: NewTaskAt) => ReactNode;
}

/** The project's release as the panel shows it: how it stands, and what it opens. */
export interface PanelRelease {
  readonly release: MateBarRelease;
  /** The release's card, whole; `close` shuts the panel as a press leads elsewhere. */
  readonly card: (shown: {
    readonly tag: string | undefined;
    readonly titleId: string | undefined;
    readonly close: () => void;
  }) => ReactNode;
  /** Opens what has a sheet of its own: a roll back, a first Put it live. */
  readonly onSheet: (opens: Exclude<ReleaseOpens, { readonly kind: "card" }>) => void;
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

/** A section's title, on the rows' left edge. */
const SECTION_TITLE = "min-w-0 px-2 font-medium";

/** What a row's press tells the drawing over the list: pointed at, and on its way. */
interface RowWay {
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
      onPressPoint: (on) => onPressPoint(key, on),
      onPending: (pending) => onPending(key, pending),
    }),
    [key, onPending, onPressPoint],
  );
  return (
    <li
      className="group/row relative flex min-h-10 min-w-0 items-center gap-2 rounded-control pe-2 pointer-fine:hover:bg-item-hover"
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
            <Chip aria-hidden="true" className="min-w-5" form="mark" muted>
              <span className="text-caption font-medium">#</span>
            </Chip>
          ) : row.act === undefined && row.waits ? (
            <WaitsOnYou>
              <WorkLead row={row} />
            </WaitsOnYou>
          ) : (
            <WorkLead row={row} />
          )}
          <Text className="min-w-0 flex-1 font-normal" render={<span />} truncate variant="heading">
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
        <span
          className={cn(
            "flex shrink-0",
            waiting &&
              "opacity-0 transition-opacity duration-200 ease-out-strong group-focus-within/row:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100 pointer-fine:group-hover/row:opacity-100",
          )}
        >
          <RowWayContext value={way}>{press}</RowWayContext>
        </span>
      )}
      <ChevronRightIcon
        aria-hidden="true"
        className="pointer-events-none -ms-2 h-4 w-0 shrink-0 text-muted-foreground opacity-0 transition-[width,margin,opacity] duration-200 ease-out-strong group-focus-within/row:ms-0 group-focus-within/row:w-4 group-focus-within/row:opacity-100 motion-reduce:transition-none pointer-coarse:ms-0 pointer-coarse:w-4 pointer-coarse:opacity-100 pointer-fine:group-hover/row:ms-0 pointer-fine:group-hover/row:w-4 pointer-fine:group-hover/row:opacity-100"
      />
    </li>
  );
}

/** Between two parts of the panel, on its content's own edges. */
function PartRule() {
  return <Separator className="mx-2 data-[orientation=horizontal]:w-auto" />;
}

/**
 * The project's release as one row: how it stands in the Merged gate's own sentence, and where the
 * reader can make it, the press that opens it. Nothing goes live from the row: the release opens
 * whole, with what it carries.
 */
function ReleaseLane({
  release,
  titleId,
  onOpen,
}: {
  readonly release: MateBarRelease;
  readonly titleId: string;
  readonly onOpen: () => void;
}) {
  const offers = release.waits?.can === true;
  return (
    <section
      aria-labelledby={titleId}
      className="grid min-w-0 gap-1.5 pt-4 pb-3.5"
      data-work-lane="release"
    >
      <Text className={SECTION_TITLE} id={titleId} render={<h2 />} variant="headline">
        {MATE_BAR_WORDS.releaseLane}
      </Text>
      <div className="group/row relative flex min-h-10 min-w-0 items-center gap-2 rounded-control pe-2 pointer-fine:hover:bg-item-hover">
        <Button
          className="flex min-w-0 flex-1 text-start"
          data-release-row="release"
          onClick={onOpen}
          variant="bare"
        >
          <span className="flex min-h-10 min-w-0 flex-1 items-center gap-2 py-2 ps-2">
            <Chip aria-hidden="true" className="min-w-8" form="mark" muted>
              {RELEASE_MARK[release.look]}
            </Chip>
            <Text className="min-w-0 flex-1 font-normal" render={<span />} variant="heading">
              {release.said}
            </Text>
          </span>
        </Button>
        {offers ? (
          <Button onClick={onOpen} size="xs" variant="affirming">
            {MATE_BAR_WORDS.releaseOpen}
          </Button>
        ) : (
          <ChevronRightIcon
            aria-hidden="true"
            className="pointer-events-none size-4 shrink-0 text-muted-foreground"
          />
        )}
      </div>
    </section>
  );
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
      className="relative mx-2 grid min-h-34.5 content-start gap-1 pt-5"
      data-work-free=""
    >
      <Text className="font-medium" id={titleId} render={<h2 />} variant="headline">
        {words.title}
      </Text>
      <Text className="max-w-64" render={<p />} variant="description">
        {words.line}
      </Text>
      {/* Cut by the rule it stands behind, a third of it under the edge. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute end-5 bottom-0 flex h-14 w-24 items-start justify-center overflow-hidden pt-2"
      >
        {face}
      </span>
    </section>
  );
}

/** The list the panel opens on. */
export function TasksList({
  view,
  mateName,
  working,
  face,
  content,
  release = null,
  titleId,
  onOpenDraft,
  onOpenRelease,
  onClose,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  /** The Mate has a turn running: with no Draft yet, it is still not free. */
  readonly working: boolean;
  /** The Mate's face: 20 px in the drawing, 72 px where it holds no work. */
  readonly face: (size: 20 | 72) => ReactNode;
  readonly content: TasksPanelContent;
  /** The project's release; `null` until HQ has said how it stands, or with no project. */
  readonly release?: PanelRelease | null | undefined;
  readonly titleId: string | undefined;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onOpenRelease: () => void;
  readonly onClose: () => void;
}) {
  const { active, rest, backlog: backlogCount, drafts, review, merged, read, unread } = view;
  const groups = useMemo(() => [...active, ...rest], [active, rest]);
  // The Backlog stands folded to its count until opened.
  const [backlogOpen, setBacklogOpen] = useState(false);
  const way = useWorkWay(groups);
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
  // A step opens its lane in the list, the Backlog unfolded; main opens what goes live from it.
  const onStep = (step: WayStep) => {
    if (step === "merged") return release === null ? toBoard() : onOpenRelease();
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
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-3 pb-4 *:shrink-0"
        data-review-body=""
      >
        {content.places((places) => (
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
            shown={way.shown}
          />
        ))}
        {!read ? null : active.length === 0 ? (
          <NoWork face={face(72)} mateName={mateName} titleId={titleId} working={working} />
        ) : (
          <div className="grid min-w-0 gap-3 pt-4 pb-3.5">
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
        {release === null || !releaseShown(release.release) ? null : (
          <>
            <ReleaseLane
              onOpen={onOpenRelease}
              release={release.release}
              titleId={laneId("release")}
            />
            <PartRule />
          </>
        )}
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
              >
                <Text className="font-medium" render={<span />} variant="headline">
                  {mateTaskGroupName("queued")}
                </Text>
                {/* Its count and which way it folds, in one pill; none has no count, and open the rows
                    say how many. */}
                <span className="flex h-5.5 items-center rounded-full bg-foreground/6 px-2 text-muted-foreground transition-colors duration-150 pointer-fine:group-hover/fold:bg-foreground/10 pointer-fine:group-hover/fold:text-foreground">
                  {backlog.rows.length === 0 ? null : (
                    <span className="me-1 max-w-10 overflow-hidden text-caption font-medium tabular-nums transition-[max-width,margin,opacity] duration-200 ease-out-strong group-aria-expanded/fold:me-0 group-aria-expanded/fold:max-w-0 group-aria-expanded/fold:opacity-0 motion-reduce:transition-none">
                      {backlog.rows.length}
                    </span>
                  )}
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="size-3.5 shrink-0 transition-transform duration-200 ease-out-strong group-aria-expanded/fold:rotate-180 motion-reduce:transition-none"
                  />
                </span>
              </CollapsibleTrigger>
            </h2>
            <CollapsiblePanel>
              {backlog.rows.length === 0 ? (
                <div className="pt-4">
                  <BacklogEmpty mateName={mateName} newTask={content.newTask("backlog")} />
                </div>
              ) : (
                <div className="grid min-w-0 justify-items-start gap-4 pt-1 *:first:w-full">
                  {rowsOf(backlog)}
                  <Button className="-ms-0.5" onClick={toBoard} size="sm" variant="ghost-muted">
                    {MATE_BAR_WORDS.openBoard}
                    <ChevronRightIcon aria-hidden="true" />
                  </Button>
                </div>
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
  );
}

/** The panel: the list, and a Draft of it or the project's release read in place. */
export function TasksPanel({
  open,
  from,
  onOpenChange,
  opensOn,
  ...list
}: Omit<
  Parameters<typeof TasksList>[0],
  "titleId" | "onOpenDraft" | "onOpenRelease" | "onClose"
> & {
  readonly open: boolean;
  readonly from: HTMLElement | null;
  readonly onOpenChange: (open: boolean) => void;
  /** The Draft or the release it opens on at once, in the design harness. */
  readonly opensOn?: ReleaseDialogChange | undefined;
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

/** The release whole in the panel: the way back to the list and the close over its card. */
function ReleasePane({
  children,
  onBack,
  onClose,
}: {
  readonly children: ReactNode;
  readonly onBack: () => void;
  readonly onClose: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col" data-work-release="">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3">
        <Button data-review-back="" onClick={onBack} size="sm" variant="ghost-muted">
          <ArrowLeftIcon aria-hidden="true" />
          {MATE_BAR_WORDS.workBack}
        </Button>
        <Button aria-label="Close" onClick={onClose} size="icon-md" variant="ghost-muted">
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 [--available-height:100%]">{children}</div>
    </div>
  );
}

function PanelSteps({
  opensOn,
  onDetail,
  titleId,
  ...list
}: Omit<Parameters<typeof TasksList>[0], "titleId" | "onOpenDraft" | "onOpenRelease"> & {
  readonly opensOn: ReleaseDialogChange | undefined;
  readonly onDetail: (detail: boolean) => void;
  readonly titleId: string;
}) {
  const steps = useReleaseSteps(opensOn);
  const aside = steps.step.view === "change";
  const onChange = steps.step.view === "change" && steps.step.change.kind === "change";
  // The panel widens for a task's review and narrows back, in the frame the step itself moves; the
  // release stands at the list's own width.
  useLayoutEffect(() => onDetail(onChange), [onChange, onDetail]);
  const release = list.release ?? null;
  const detailTitleId = aside ? titleId : undefined;
  const openRelease = () => {
    if (release === null) return;
    const { opens } = release.release;
    if (opens.kind === "card") return steps.open({ key: "release", change: { kind: "release" } });
    list.onClose();
    release.onSheet(opens);
  };
  const detail = () => {
    const { shown } = steps;
    if (shown === undefined) return null;
    if (shown.kind === "change")
      return list.content.detail({
        number: shown.number,
        titleId: detailTitleId,
        onBack: steps.back,
        onClose: list.onClose,
      });
    if (release === null) return null;
    const { opens } = release.release;
    return (
      <ReleasePane onBack={steps.back} onClose={list.onClose}>
        {release.card({
          tag: opens.kind === "card" ? opens.tag : undefined,
          titleId: detailTitleId,
          close: list.onClose,
        })}
      </ReleasePane>
    );
  };
  return (
    <ZeropsReleaseSteps
      change={detail()}
      release={
        <TasksList
          {...list}
          onOpenDraft={(row) =>
            steps.open({ key: row.key, change: { kind: "change", number: row.number } })
          }
          onOpenRelease={openRelease}
          titleId={aside ? undefined : titleId}
        />
      }
      steps={steps}
    />
  );
}
