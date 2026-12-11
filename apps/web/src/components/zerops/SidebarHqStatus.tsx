import { CloudOffIcon } from "lucide-react";
import { cn } from "~/lib/utils";
import { Spinner } from "../ui/spinner";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import type { HqOutage } from "~/zerops/hqNavigation";

/**
 * What the account says (`accountFootLine`) — its lapse, or its inventory's lasting trouble — as
 * one quiet line pinned at the menu's foot: what is true and what happens, with its actions. The
 * rows above keep what they have; nothing is covered or frozen.
 */
export function SidebarAccountLine({
  sentence,
  title,
  actions,
}: {
  readonly sentence: string;
  /** What isn't answering, named under the sentence. */
  readonly title?: string | null | undefined;
  readonly actions: ReadonlyArray<{
    readonly label: string;
    readonly run: () => void;
    readonly busy?: boolean;
  }>;
}) {
  return (
    <div
      className="flex h-10 shrink-0 items-center gap-1 ps-4 pe-2 py-1 text-caption text-sidebar-muted-foreground"
      data-zerops-surface="sidebar-account-line"
      role="status"
    >
      <span className="me-1 flex min-w-0 flex-col">
        <span className="truncate">{sentence}</span>
        {/* What isn't answering, named where a screenshot of the report carries it. */}
        {title == null ? null : <span className="truncate opacity-75">{title}</span>}
      </span>
      {actions.map(({ label, run, busy = false }) => (
        <Button disabled={busy} key={label} onClick={run} size="xs" variant="sidebar">
          {label}
        </Button>
      ))}
    </div>
  );
}

/** The listing's notice (`candidatesNotice`) with its one affordance, at the menu's left edge. */
/**
 * HQ not answering (SPEC §6.2.3): the structure under it is the last one read. A status, not an
 * alert — the Mates' conversations go on without HQ.
 */
/**
 * How current the menu is while HQ is not answering it (`hqOutage`, SPEC §6.2.3), in the header
 * row: a spinner while HQ's first read catches up; a spinner and its words while HQ is slow on a
 * connection that holds, with nothing to try again; in words once HQ has been away past its budget
 * ("HQ has been restarting since … — showing what it last said") or it never answered ("HQ unavailable") —
 * the whole line in its tooltip, and *Try again* on a press where it is offered. Never a line above
 * the list: the owner, 2026-10-05, of one that pushed the menu down and back on every reconnect.
 */
export function SidebarHqStatus({
  kind,
  line,
  onAgain,
  compact = false,
}: {
  readonly kind: HqOutage["kind"];
  readonly line: string;
  readonly onAgain?: (() => void) | undefined;
  /** Beside the Chief Mate's row the bar has room for a square, not words: a sign, its words in
   *  its tooltip (the owner, 2026-10-12, of the line drawn over the Chief's mark). */
  readonly compact?: boolean;
}) {
  // Catching up or slow, HQ is working: its spinner turns.
  const working = kind === "syncing" || kind === "slow";
  const spinner = <Spinner aria-hidden="true" size="xs" tone="muted" />;
  if (compact && kind !== "syncing") {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            onAgain === undefined ? (
              <span
                className="grid size-8 flex-none place-items-center text-muted-foreground"
                data-zerops-surface="sidebar-hq-outage"
                role="status"
              />
            ) : (
              <Button
                data-zerops-surface="sidebar-hq-outage"
                onClick={onAgain}
                size="icon-md"
                variant="sidebar"
              />
            )
          }
        >
          {kind === "slow" ? spinner : <CloudOffIcon aria-hidden="true" className="size-4" />}
          <span className="sr-only">{onAgain === undefined ? line : `${line} Try again.`}</span>
        </TooltipTrigger>
        <TooltipPopup variant="rich" side="bottom">
          {onAgain === undefined ? line : `${line} Press to try again.`}
        </TooltipPopup>
      </Tooltip>
    );
  }
  // Words give way to the header's other members and wrap; the spinner keeps its size.
  const fit = kind === "syncing" ? "shrink-0" : "min-w-0";
  const words = (
    <>
      {working ? spinner : null}
      {kind === "syncing" ? null : (
        <span
          aria-hidden="true"
          className="line-clamp-2 text-left text-caption leading-tight text-sidebar-muted-foreground"
        >
          {line}
        </span>
      )}
      <span className="sr-only">{onAgain === undefined ? line : `${line} Try again.`}</span>
    </>
  );
  return (
    <span className="flex min-w-0 flex-col items-start gap-1">
      <Tooltip>
        {onAgain === undefined ? (
          <TooltipTrigger
            render={
              <span
                className={cn("inline-flex items-center gap-1.5", fit)}
                data-zerops-surface="sidebar-hq-outage"
                role="status"
              />
            }
          >
            {words}
          </TooltipTrigger>
        ) : (
          <TooltipTrigger
            render={
              <Button
                className={kind === "syncing" ? "flex shrink-0" : "flex min-w-0"}
                data-zerops-surface="sidebar-hq-outage"
                onClick={onAgain}
                variant="bare"
              />
            }
          >
            <span className={cn("inline-flex items-center gap-1.5", fit)}>{words}</span>
          </TooltipTrigger>
        )}
        <TooltipPopup variant="rich" side="bottom">
          {onAgain === undefined ? line : `${line} Press to try again.`}
        </TooltipPopup>
      </Tooltip>
    </span>
  );
}
