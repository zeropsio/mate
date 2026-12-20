/**
 * The Mate's work, as the panel its button in the head opens: a look into the Board at this Mate's
 * part of it. The way its work goes on top (`WorkWay`), with how many stand at each step, where
 * main stands and the places it builds; then its work under way in the Board's lanes (its taken
 * tasks in Backlog, In progress, In review), then what landed (Merged, Live). A row that waits on a
 * press the reader makes carries it (Accept, Merge); a row itself opens its change's review in the
 * same panel, with the way back (`useReleaseSteps`), or its task. The Task Board press opens the
 * whole Board showing this Mate's work. It floats over the page's right edge as the review's
 * dialog does, and moves nothing behind it.
 */
import {
  MATE_BAR_WORDS,
  mateTaskGroupName,
  type MateBarRow,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";
import { ChevronRightIcon, SquareKanbanIcon, XIcon } from "lucide-react";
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

import { Button } from "~/components/ui/button";
import { Empty, EmptyHeader } from "~/components/ui/empty";
import { Separator } from "~/components/ui/separator";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { LaneHeading } from "~/components/zerops/projectAutomation/BoardList";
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
  /** Opens the whole Board showing this Mate's work. */
  readonly onBoard: () => void;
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

/** What a row's press tells the drawing over the list: pointed at, and on its way. */
interface RowWay {
  readonly onPressPoint: (on: boolean) => void;
  readonly onPending: (pending: boolean) => void;
}
const RowWayContext = createContext<RowWay | undefined>(undefined);

function TaskRow({
  row,
  press,
  onOpen,
  onPoint,
  onPressPoint,
  onPending,
}: {
  readonly row: MatePopoverRow;
  readonly press: ReactNode;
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
      {press === null ? null : <RowWayContext value={way}>{press}</RowWayContext>}
      <ChevronRightIcon
        aria-hidden="true"
        className="pointer-events-none size-4 shrink-0 text-muted-foreground"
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
  return (
    <section
      aria-labelledby={id}
      className="grid min-w-0 scroll-mt-3 gap-1"
      data-work-lane={group.id}
    >
      <div className="px-2">
        <LaneHeading count={group.rows.length} id={id} lane={group.id} name={name} />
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
              press={group.id === "progress" || group.id === "review" ? content.press(row) : null}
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
  readonly face: ReactNode;
  readonly content: TasksPanelContent;
  readonly titleId: string | undefined;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const { active, rest, drafts, review, merged, unread } = view;
  const groups = useMemo(() => [...active, ...rest], [active, rest]);
  const way = useWorkWay(groups);
  const lanes = useId();
  const { hold } = content;
  const laneId = (id: MateTaskGroup["id"]) => `${lanes}-${id}`;
  // A step opens its lane in the list, where it holds any work.
  const onStep = (step: WayStep) => {
    const lane = document.getElementById(laneId(step))?.closest("section");
    lane?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const lane = (group: MateTaskGroup) => (
    <WorkLane
      content={content}
      group={group}
      id={laneId(group.id)}
      key={group.id}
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
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pt-3 pb-4 *:shrink-0"
        data-review-body=""
      >
        {content.places((places) => (
          <WorkWay
            drafts={drafts}
            lead={{ face, name: mateName, said: MATE_BAR_WORDS.way.works(mateName) }}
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
        <div className="flex min-w-0 items-center gap-2.5 ps-2 pe-1">
          <span aria-hidden="true" className="flex shrink-0">
            {face}
          </span>
          <Text
            className="min-w-0 flex-1 font-medium"
            id={titleId}
            render={<h2 />}
            truncate
            variant="title"
          >
            {MATE_BAR_WORDS.work(mateName)}
          </Text>
          <Button
            onClick={() => {
              onClose();
              content.onBoard();
            }}
            size="xs"
            variant="ghost-muted"
          >
            {MATE_BAR_WORDS.taskBoard}
            <ChevronRightIcon aria-hidden="true" />
          </Button>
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
        {active.map(lane)}
        {active.length === 0 || rest.length === 0 ? null : <Separator className="mx-2 w-auto" />}
        {rest.map(lane)}
        {groups.length === 0 ? (
          <Empty size="compact">
            <EmptyHeader>
              <Text className="text-muted-foreground" render={<p />} variant="voice">
                {MATE_BAR_WORDS.noWork(mateName)}
              </Text>
            </EmptyHeader>
          </Empty>
        ) : null}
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
