/**
 * The Mate's work in progress, as the panel its button in the head opens: the way every task
 * goes, with how many stand at each step, then the tasks by their step (`mateTaskGroups`) —
 * Drafts to accept, accepted ones to merge, what else waits on the reader, what the Mate and its
 * crew still work on; while a read it needs has not answered it says so, never that nothing is open. A row's one press (Accept, Merge) sends it
 * from here; the row itself opens its task in the same
 * panel, with the way back (`useReleaseSteps`). It floats over the page's right edge as the
 * review's dialog does, and moves nothing behind it.
 */
import {
  MATE_BAR_WORDS,
  type MateBarRow,
  type MateTaskGroup,
} from "@t3tools/client-runtime/zerops/mateBar";
import {
  ChevronRightIcon,
  CircleCheckIcon,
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

import { Button } from "~/components/ui/button";
import { Empty, EmptyHeader, EmptyMedia } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Badge } from "~/components/ui/badge";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import { groupNameOf, type TasksPanelView } from "./tasksPanel.logic";
import { TasksWay } from "./TasksWay";
import { useTasksWay } from "./useTasksWay";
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

/** A group's name; what is ready names where its Merge takes it. */
function GroupName({
  id,
  mateName,
}: {
  readonly id: MateTaskGroup["id"];
  readonly mateName: string;
}) {
  return (
    <Text className="flex items-center gap-1.5 px-2" render={<h3 />} variant="heading">
      {id === "merge" || id === "onWay"
        ? `${groupNameOf(id, mateName)} to`
        : groupNameOf(id, mateName)}
      {id === "merge" || id === "onWay" ? (
        <>
          <span className="inline-flex items-center gap-1">
            <GitBranchIcon aria-hidden="true" className="size-3.5" />
            main
          </span>
        </>
      ) : null}
    </Text>
  );
}

/** The list the panel opens on. */
export function TasksList({
  view,
  mateName,
  face,
  crew,
  content,
  titleId,
  onBoard,
  onOpenDraft,
  onClose,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  readonly face: ReactNode;
  /** The Mate's crews' faces, beside its own in the drawing. */
  readonly crew?: ReactNode;
  readonly content: TasksPanelContent;
  readonly titleId: string | undefined;
  readonly onBoard: () => void;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const { state, groups, atWork, drafts, ready, queued, settingUp, unread, failedRead, board } =
    view;
  const way = useTasksWay(groups);
  const { hold } = content;
  return (
    <div className="flex min-h-0 flex-auto flex-col">
      <div className="flex shrink-0 items-center gap-2 py-3 ps-5 pe-3">
        <Text
          className="min-w-0 flex-1 font-medium"
          id={titleId}
          render={<h2 />}
          truncate
          variant="title"
        >
          {MATE_BAR_WORDS.mateSaid(mateName)}
        </Text>
        <Button
          onClick={() => {
            onClose();
            onBoard();
          }}
          aria-label={board === null ? undefined : MATE_BAR_WORDS.taskBoardSaid(board)}
          size="sm"
          variant="secondary"
        >
          <SquareKanbanIcon aria-hidden="true" />
          {MATE_BAR_WORDS.taskBoard}
          {board === null || board === 0 ? null : (
            <Badge count tone="neutral">
              {String(board)}
            </Badge>
          )}
        </Button>
        <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost-muted">
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 pb-4 *:shrink-0"
        data-review-body=""
      >
        <TasksWay
          atWork={atWork}
          crew={crew}
          drafts={drafts}
          face={face}
          mateName={mateName}
          ready={ready}
          shown={way.shown}
        />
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
        {groups.map((group) => (
          <section className="grid min-w-0 gap-1" key={group.id}>
            <GroupName id={group.id} mateName={mateName} />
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
                    press={
                      group.id === "accept" || group.id === "merge" ? content.press(row) : null
                    }
                    row={row}
                  />
                );
              })}
            </ul>
          </section>
        ))}
        {state === "reading" ? (
          <Text
            className="flex items-center gap-2 px-2"
            render={<p />}
            role="status"
            variant="note"
          >
            <Spinner aria-hidden="true" size="xs" tone="busy" />
            {MATE_BAR_WORDS.readingTasks(mateName)}
          </Text>
        ) : null}
        {state === "unavailable" ? (
          <Text className="px-2" render={<p />} role="status" variant="note">
            {failedRead}
          </Text>
        ) : null}
        {state === "empty" || state === "queued" ? (
          <Empty size="compact">
            <EmptyMedia>
              <CircleCheckIcon
                aria-hidden="true"
                absoluteStrokeWidth
                className="size-12 text-muted-foreground/50"
                size={48}
                strokeWidth={1.5}
              />
            </EmptyMedia>
            <EmptyHeader>
              <Text className="text-muted-foreground/70" render={<p />} variant="voice">
                {MATE_BAR_WORDS.noTasks}
              </Text>
            </EmptyHeader>
          </Empty>
        ) : null}
        {settingUp === 0 ? null : (
          <Text className="flex items-center gap-2 px-2" render={<p />} variant="note">
            <Spinner aria-hidden="true" size="xs" tone="busy" />
            {MATE_BAR_WORDS.crewSettingUp(mateName)}
          </Text>
        )}
        {queued === 0 ? null : (
          <Text className="px-2" render={<p />} variant="note">
            {MATE_BAR_WORDS.queuedSaid(queued)}
          </Text>
        )}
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
