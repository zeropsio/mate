/**
 * Automated work in Usage: the Automated Mates' mark beside people's faces, an automated Mate's
 * tasks under its row, and the month's automated spend against the organization's budget.
 */
import { monthSpend, type TaskSourceSettingValue } from "@t3tools/client-runtime/data";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import type { OpenTaskChange } from "../../zerops/taskStatus";
import type { ReleaseStandingOf } from "@t3tools/client-runtime/data";
import { useReleaseStanding } from "../../zerops/useAppWork";
import { useOpenTaskChanges } from "../../zerops/useTaskChangeStanding";
import { useAppTaskSource, useOrgTaskSource } from "../../zerops/useTaskSourceSettings";
import { InlineButton } from "../ui/button";
import { Skeleton } from "../ui/skeleton";
import { PersonAvatar } from "../zerops/primitives/PersonAvatar";
import {
  USAGE_TASKS_CUT_WORDS,
  usageMateTasks,
  usageTaskListCut,
  type UsageTaskRow,
} from "./usageAutomated.logic";
import { Text } from "~/components/ui/text";
import { TableCell, TableRow } from "~/components/ui/table";

/** A task's title starts a step in from its Mate's name, nested under a person or a project or not. */
const taskIndent = (nested: boolean) => (nested ? "ps-20" : "ps-12");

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

/** One line in the task rows' place: what is not a task list yet, at a task row's height. */
function TaskNote({
  nested,
  children,
}: {
  readonly nested: boolean;
  readonly children: ReactNode;
}) {
  return (
    <TableRow>
      <TableCell colSpan={3} tone="muted">
        <span className={cn("block text-caption", taskIndent(nested))}>{children}</span>
      </TableCell>
    </TableRow>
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
  /** Its Mate's row sits under a person's or a project's. */
  readonly nested: boolean;
  readonly since: string | null;
  readonly until: string;
}) {
  const { read, again } = useAppTaskSource("hqAppTasks", appId);
  const released = useReleaseStanding(appId);
  const openChanges = useOpenTaskChanges(appId);
  return (
    <UsageMateTaskRowsView
      again={again}
      released={released}
      openChanges={openChanges}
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
  openChanges,
  mateProjectId,
  nested,
  since,
  until,
}: {
  readonly setting: TaskSourceSettingValue<"hqAppTasks">["setting"];
  readonly again: () => void;
  /** Where a merged task's change stands in production (`useReleaseStanding`); none: merged. */
  readonly released?: ReleaseStandingOf;
  readonly openChanges?: ReadonlyArray<OpenTaskChange> | undefined;
  readonly mateProjectId: string;
  readonly nested: boolean;
  readonly since: string | null;
  readonly until: string;
}) {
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
      <TableRow aria-busy>
        <TableCell colSpan={3}>
          <span className={cn("block", taskIndent(nested))}>
            <Skeleton className="h-5 w-2/3" />
          </span>
        </TableCell>
      </TableRow>
    );
  const rows = usageMateTasks({
    tasks: setting.held,
    mateProjectId,
    since,
    until,
    openChanges,
    ...(released === undefined ? {} : { released }),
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
    <TableRow key={row.id}>
      <TableCell>
        <span className={cn("flex min-w-0 items-baseline gap-2 text-caption", taskIndent(nested))}>
          <TaskTitle row={row} />
          <span className="shrink-0 text-muted-foreground">{row.state}</span>
          <span className="ms-auto shrink-0 text-muted-foreground tabular-nums">
            {row.worked === null ? "—" : `${row.worked} worked`}
          </span>
        </span>
      </TableCell>
      <TableCell align="end">
        <span className="text-caption">{row.cost ?? "—"}</span>
      </TableCell>
      <TableCell />
    </TableRow>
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
  if (budget === null || budget.budget === null) return null;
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
