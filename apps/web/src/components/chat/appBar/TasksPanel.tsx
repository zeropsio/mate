/**
 * The Mate's tasks, as the panel its button in the head opens: the way every task goes, with how
 * many stand at each step, then the tasks by what the reader does with them (`mateTaskGroups`) —
 * Drafts to approve, accepted ones to merge, what else waits on them, what is still worked on. A
 * row's one press (Accept, Merge) sends it from here; the row itself opens its task in the same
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
  GitBranchIcon,
  GitMergeIcon,
  RocketIcon,
  SquareKanbanIcon,
  XIcon,
} from "lucide-react";
import { Fragment, useId, useLayoutEffect, useState, type ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "~/components/ui/empty";
import { Spinner } from "~/components/ui/spinner";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useReleaseSteps, ZeropsReleaseSteps } from "~/components/zerops/review/ZeropsReleaseSteps";
import { useReviewSheet, ZeropsReviewDialog } from "~/components/zerops/review/ZeropsReviewDialog";
import { cn } from "~/lib/utils";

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
  /** Why it cannot be sent now; its reason is its tooltip. */
  readonly held: string | undefined;
  /** What HQ said of the last press, where it did not simply go through. */
  readonly said: string | undefined;
  readonly onPress: () => void;
}) {
  if (pending)
    return (
      <Text
        className="inline-flex h-7 shrink-0 items-center gap-1.5 px-2"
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
      onClick={held === undefined ? onPress : undefined}
      size="sm"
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

/** A faint dotted ground, as a drawing board's. */
const DOTTED = {
  backgroundImage:
    "radial-gradient(color-mix(in oklab, var(--foreground) 12%, transparent) 1px, transparent 1px)",
  backgroundSize: "10px 10px",
} as const;

/** One step of the way: its mark, its name and what it means under the pointer. */
function WayStep({
  mark,
  name,
  said,
  lit,
}: {
  readonly mark: ReactNode;
  readonly name: string;
  readonly said: string;
  /** Something of the reader's stands here. */
  readonly lit: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <li
            aria-label={`${name}. ${said}`}
            className="relative flex w-13 flex-none flex-col items-center gap-1.5"
          />
        }
      >
        <span
          className={cn(
            "flex size-7 items-center justify-center rounded-full text-caption font-semibold tabular-nums",
            lit
              ? "bg-foreground text-background"
              : "bg-card text-muted-foreground inset-ring-1 inset-ring-foreground/14",
          )}
        >
          {mark}
        </span>
        <span
          className={cn(
            "max-w-full truncate text-2xs font-medium",
            lit ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {name}
        </span>
      </TooltipTrigger>
      <TooltipPopup side="bottom">{said}</TooltipPopup>
    </Tooltip>
  );
}

/** The way every task goes, from the Mate to live, with how many wait at the reader's two steps. */
export function TasksWay({
  face,
  mateName,
  working,
  drafts,
  ready,
}: {
  readonly face: ReactNode;
  readonly mateName: string;
  readonly working: boolean;
  readonly drafts: number;
  readonly ready: number;
}) {
  const words = MATE_BAR_WORDS.way;
  const steps = [
    {
      name: "Branch",
      said: words.works(mateName),
      mark: <GitBranchIcon aria-hidden="true" className="size-3.5" />,
      lit: working,
    },
    { name: "Drafts", said: words.drafts, mark: String(drafts), lit: drafts > 0 },
    { name: "Ready", said: words.ready, mark: String(ready), lit: ready > 0 },
    {
      name: "Merged",
      said: words.merged,
      mark: <GitMergeIcon aria-hidden="true" className="size-3.5" />,
      lit: false,
    },
    {
      name: "Live",
      said: words.live,
      mark: <RocketIcon aria-hidden="true" className="size-3.5" />,
      lit: false,
    },
  ];
  return (
    <Card style={DOTTED} variant="well">
      <ol className="m-0 flex list-none items-start px-3 py-4">
        <li aria-hidden="true" className="flex h-7 flex-none items-center">
          {face}
        </li>
        {steps.map((step) => (
          <Fragment key={step.name}>
            <li aria-hidden="true" className="mt-3.5 -mx-2 h-px min-w-0 flex-1 bg-foreground/16" />
            <WayStep {...step} />
          </Fragment>
        ))}
      </ol>
    </Card>
  );
}

function TaskRow({
  row,
  press,
  onOpen,
}: {
  readonly row: MatePopoverRow;
  readonly press: ReactNode;
  readonly onOpen: () => void;
}) {
  return (
    <li className="group/row relative flex min-h-10 min-w-0 items-center gap-2 rounded-control pe-1.5 pointer-fine:hover:bg-item-hover">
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
          <Text className="min-w-0 flex-1" render={<span />} truncate variant="heading">
            {row.title}
          </Text>
          {press === null ? (
            <span className="flex max-w-36 min-w-0 justify-end">
              <WorkRowEnd row={row} />
            </span>
          ) : null}
        </span>
      </Button>
      {press}
      <ChevronRightIcon
        aria-hidden="true"
        className="pointer-events-none size-4 shrink-0 text-muted-foreground"
      />
    </li>
  );
}

/** A group's name; what is ready names where its Merge takes it. */
function GroupName({ id }: { readonly id: MateTaskGroup["id"] }) {
  return (
    <Text className="flex items-center gap-1.5 px-2" render={<h3 />} variant="label">
      {id === "merge" ? `${MATE_BAR_WORDS.taskGroup[id]} to` : MATE_BAR_WORDS.taskGroup[id]}
      {id === "merge" ? (
        <>
          <span className="inline-flex items-center gap-1 text-foreground">
            <GitBranchIcon aria-hidden="true" className="size-3" />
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
  content,
  titleId,
  onBoard,
  onOpenDraft,
  onClose,
}: {
  readonly view: TasksPanelView;
  readonly mateName: string;
  readonly face: ReactNode;
  readonly content: TasksPanelContent;
  readonly titleId: string | undefined;
  readonly onBoard: () => void;
  readonly onOpenDraft: (row: { readonly key: string; readonly number: number }) => void;
  readonly onClose: () => void;
}) {
  const { groups, drafts, ready, working, queued, unread } = view;
  const { hold } = content;
  return (
    <div className="flex min-h-0 flex-auto flex-col">
      <div className="flex shrink-0 items-center gap-2 py-3 ps-5 pe-3">
        <Text className="min-w-0 flex-1" id={titleId} render={<h2 />} truncate variant="headline">
          {MATE_BAR_WORDS.tasksTitle}
        </Text>
        <Button
          onClick={() => {
            onClose();
            onBoard();
          }}
          size="sm"
          variant="secondary"
        >
          <SquareKanbanIcon aria-hidden="true" />
          {MATE_BAR_WORDS.taskBoard}
        </Button>
        <Button aria-label="Close" onClick={onClose} size="icon-sm" variant="ghost-muted">
          <XIcon aria-hidden="true" />
        </Button>
      </div>
      <div
        className="grid min-h-0 auto-rows-max gap-5 overflow-y-auto px-3 pb-4"
        data-review-body=""
      >
        <TasksWay
          drafts={drafts}
          face={face}
          mateName={mateName}
          ready={ready}
          working={working > 0}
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
            <GroupName id={group.id} />
            <ul className="m-0 grid list-none p-0">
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
        {groups.length === 0 ? (
          <Empty size="compact">
            <EmptyHeader>
              <EmptyTitle>{MATE_BAR_WORDS.noTasks}</EmptyTitle>
              <EmptyDescription>{MATE_BAR_WORDS.noTasksLine(mateName)}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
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
