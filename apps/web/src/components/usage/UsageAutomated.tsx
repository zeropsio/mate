/**
 * Automated work in Usage: the Automated Mates' mark beside people's faces, an automated Mate's
 * tasks under its row, and the month's automated spend against the organization's budget.
 */
import {
  MONTHLY_BUDGET_STOP,
  monthSpend,
  type TaskSourceSettingValue,
} from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import type { ComponentProps, ReactNode } from "react";

import { cn } from "../../lib/utils";
import type { ReleaseStandingOf } from "@t3tools/client-runtime/data";
import { useReleaseStanding } from "../../zerops/useAppWork";
import { useAppTaskSource, useOrgTaskSource } from "../../zerops/useTaskSourceSettings";
import type { BoardFace } from "../../zerops/useBoardTasks";
import { useNowMs } from "../../zerops/useNowMs";
import { InlineButton } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { TaskStandsNote } from "../zerops/board/TaskLine";
import type { BoardContext } from "../zerops/projectAutomation/taskBoard.logic";
import { useTaskFacts } from "../zerops/projectAutomation/useTaskFacts";
import { PersonAvatar } from "../zerops/primitives/PersonAvatar";
import {
  USAGE_TASKS_CUT_WORDS,
  usageMateTasks,
  usageTaskListCut,
  type UsageTaskRow,
} from "./usageAutomated.logic";
import { Text } from "~/components/ui/text";

/** A task stands a step in from its Mate's row: under a person's or a project's Mate, two. */
type TaskDepth = 1 | 2;
const taskIndent = (nested: TaskDepth) => (nested === 2 ? "ps-24" : "ps-16");

function TaskTitle({ row }: { readonly row: UsageTaskRow }) {
  const target = row.target;
  if (target === null) return <span className="min-w-0 truncate">{row.title}</span>;
  const label = <span className="truncate">{row.title}</span>;
  if (target.kind === "external")
    return (
      <InlineButton
        className="min-w-0 shrink"
        render={<a href={target.href} rel="noreferrer" target="_blank" />}
      >
        {label}
      </InlineButton>
    );
  return (
    <InlineButton
      className="min-w-0 shrink"
      render={
        target.kind === "mate" ? (
          <Link params={{ projectId: target.projectId }} to="/mate/$projectId" />
        ) : (
          <Link
            params={{ environmentId: target.environmentId, threadId: target.threadId }}
            to="/$environmentId/$threadId"
          />
        )
      }
    >
      {label}
    </InlineButton>
  );
}

/** A task's line: its title, where it stands as the Board says it, how long it worked and its cost. */
function UsageTaskLine({
  row,
  face,
  nested,
}: {
  readonly row: ComponentProps<typeof TaskTitle>["row"];
  readonly face: BoardFace | undefined;
  readonly nested: TaskDepth;
}) {
  return (
    <div
      className={cn(
        // On a phone its state and time go under its title, whole.
        "flex min-h-10 items-baseline gap-x-2 py-2 pe-12 text-caption max-sm:flex-wrap",
        taskIndent(nested),
      )}
    >
      <span className="flex min-w-0 max-sm:flex-1">
        <TaskTitle row={row} />
      </span>
      <Text className="min-w-40 flex-1 max-sm:order-1 max-sm:basis-full" variant="note">
        <TaskStandsNote face={face} row={row.row} />
      </Text>
      <span className="shrink-0 max-sm:order-2">
        <Text variant="meta">{row.worked === null ? "—" : `${row.worked} worked`}</Text>
      </span>
      <span className="w-24 shrink-0 text-end tabular-nums max-sm:w-auto">{row.cost ?? "—"}</span>
    </div>
  );
}

const NO_FACTS: BoardContext = {};

/** One line in the task rows' place: what is not a task list yet, at a task row's height. */
function TaskNote({
  nested,
  children,
}: {
  readonly nested: TaskDepth;
  readonly children: ReactNode;
}) {
  return (
    <div className={cn("flex min-h-10 items-center py-2 pe-12", taskIndent(nested))}>
      <Text variant="note">{children}</Text>
    </div>
  );
}

/**
 * An automated Mate's tasks in the report's period, under its row: title (to follow it), how it
 * stands, how long it worked, and what it cost, as its Mate reported to HQ.
 */
export function UsageMateTaskRows({
  appId,
  mateProjectId,
  nested,
  since,
  until,
}: {
  readonly appId: string;
  readonly mateProjectId: string;
  /** How far in its Mate's row stands, plus one. */
  readonly nested: TaskDepth;
  readonly since: string | null;
  readonly until: string;
}) {
  const { read, again } = useAppTaskSource("hqAppTasks", appId);
  const released = useReleaseStanding(appId);
  const held = read.setting.state === "known" ? read.setting.held : null;
  const { facts, faces } = useTaskFacts(appId, held);
  return (
    <UsageMateTaskRowsView
      again={again}
      faces={faces}
      facts={facts}
      released={released}
      mateProjectId={mateProjectId}
      nested={nested}
      setting={read.setting}
      since={since}
      until={until}
    />
  );
}

/** The rows drawn from the application's tasks as read, so a harness can look with no account. */
export function UsageMateTaskRowsView({
  setting,
  again,
  released,
  facts = NO_FACTS,
  faces,
  mateProjectId,
  nested,
  since,
  until,
}: {
  readonly setting: TaskSourceSettingValue<"hqAppTasks">["setting"];
  readonly again: () => void;
  /** Where a merged task's change stands in production (`useReleaseStanding`); none: merged. */
  readonly released?: ReleaseStandingOf;
  /** What a task's standing is read from beside HQ's record (`useTaskFacts`); none: the record alone. */
  readonly facts?: BoardContext;
  readonly faces?: ReadonlyMap<string, BoardFace>;
  readonly mateProjectId: string;
  readonly nested: TaskDepth;
  readonly since: string | null;
  readonly until: string;
}) {
  const nowMs = useNowMs();
  if (setting.state === "failed")
    return (
      <TaskNote nested={nested}>
        Tasks could not be read.{" "}
        <InlineButton onClick={again} tone="muted">
          Try again
        </InlineButton>
      </TaskNote>
    );
  if (setting.state === "withheld")
    return <TaskNote nested={nested}>Tasks are not shown to you.</TaskNote>;
  // A merged task's word waits for HQ's answer on its change, as the Board's does.
  if (
    setting.state !== "known" ||
    (released !== undefined &&
      setting.held.some((task) => task.state === "merged" && released(task) === undefined))
  )
    return (
      <div aria-busy className={cn("flex min-h-10 items-center py-2 pe-12", taskIndent(nested))}>
        <Skeleton className="h-4 w-2/3" />
      </div>
    );
  const rows = usageMateTasks({
    nowMs,
    facts: released === undefined ? facts : { ...facts, released },
    tasks: setting.held,
    mateProjectId,
    since,
    until,
  });
  // HQ lists only an application's newest ended tasks: never "none" where the period is older.
  const cut = usageTaskListCut({ tasks: setting.held, since });
  if (rows.length === 0)
    return (
      <TaskNote nested={nested}>
        {cut ? USAGE_TASKS_CUT_WORDS : "No tasks in this period."}
      </TaskNote>
    );
  const listed = rows.map((row) => (
    <UsageTaskLine
      face={row.row.holder === null ? undefined : faces?.get(row.row.holder.projectId)}
      key={row.id}
      nested={nested}
      row={row}
    />
  ));
  return cut ? (
    <>
      {listed}
      <TaskNote nested={nested}>{USAGE_TASKS_CUT_WORDS}</TaskNote>
    </>
  ) : (
    listed
  );
}

/** The month's automated spend against the organization's budget; nothing while none is set. */
export function UsageAutomatedBudget() {
  const { read } = useOrgTaskSource("hqTaskLimits");
  const budget = read.setting.state === "known" ? monthSpend(read.setting.held) : null;
  if (budget === null) return null;
  if (budget.spent === null)
    return budget.reached ? (
      <Text render={<p />} variant="note">
        {MONTHLY_BUDGET_STOP}
      </Text>
    ) : null;
  if (budget.budget === null) return null;
  return (
    <Text className="flex items-center gap-2" render={<p />} variant="note">
      <PersonAvatar nobody size={16} />
      <span>
        Automated Mates spent{" "}
        <span
          className={cn(
            "tabular-nums",
            budget.reached ? "text-status-failed-text" : "text-foreground",
          )}
        >
          {budget.spent}
        </span>{" "}
        of this month's <span className="tabular-nums text-foreground">{budget.budget}</span> budget
        {budget.reached ? ": they take no more tasks this month" : ""}.
      </span>
      {/* A finger's 40 px around the word on a touch screen. */}
      <InlineButton
        className="relative pointer-coarse:after:absolute pointer-coarse:after:-inset-3"
        render={<Link to="/settings/automation" />}
      >
        Change
      </InlineButton>
    </Text>
  );
}
