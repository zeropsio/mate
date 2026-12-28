import { CloudOffIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";
import { Spinner } from "../ui/spinner";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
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
      className="flex min-h-10 shrink-0 items-center gap-1 ps-4 pe-2 py-1 text-caption text-sidebar-muted-foreground"
      data-zerops-surface="sidebar-account-line"
      role="status"
    >
      <span className="me-1 flex min-w-0 flex-col">
        <span>{sentence}</span>
        {/* What isn't answering, named where a screenshot of the report carries it. */}
        {title == null ? null : <span className="opacity-75">{title}</span>}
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
 * ("Mate's servers haven't been reachable since …. Showing the last read.") or it never answered —
 * the whole line opens beside it on hover and on a press, which tries again where that is offered. Never a line above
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
  /** Beside the Chief Mate's row the bar has room for a square, not words: a sign, its words
   *  opened by hover, press or tap (the owner, 2026-10-12, of the line drawn over the Chief's mark). */
  readonly compact?: boolean;
}) {
  // Catching up or slow, HQ is working: its spinner turns.
  const working = kind === "syncing" || kind === "slow";
  const spinner = <Spinner aria-hidden="true" size="xs" tone="muted" />;
  if (compact && kind !== "syncing") {
    return (
      <span className="flex flex-none" role="status">
        <HqWords
          line={line}
          onAgain={onAgain}
          press={
            <Button data-zerops-surface="sidebar-hq-outage" size="icon-md-key" variant="sidebar" />
          }
        >
          {kind === "slow" ? spinner : <CloudOffIcon aria-hidden="true" className="size-4" />}
        </HqWords>
      </span>
    );
  }
  // Words give way to the header's other members and wrap; the spinner keeps its size.
  const fit = kind === "syncing" ? "shrink-0" : "min-w-0";
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col items-start gap-1",
        // On a phone it stands in Search's seat (`SidebarChromeHeader`), its mark in the middle.
        compact &&
          "pointer-coarse:size-10 pointer-coarse:items-center pointer-coarse:justify-center",
      )}
      role="status"
    >
      <HqWords
        line={line}
        onAgain={onAgain}
        press={
          <Button
            className={kind === "syncing" ? "flex shrink-0" : "flex min-w-0"}
            data-zerops-surface="sidebar-hq-outage"
            variant="bare"
          />
        }
      >
        <span className={cn("inline-flex items-center gap-1.5", fit)}>
          {working ? spinner : null}
          {kind === "syncing" ? null : (
            <span
              aria-hidden="true"
              className="line-clamp-2 text-left text-caption leading-tight text-sidebar-muted-foreground"
            >
              {line}
            </span>
          )}
        </span>
      </HqWords>
    </span>
  );
}

/**
 * The sign as a press that opens HQ's whole line beside it: on hover with a pointer, on a tap where
 * nothing hovers. The same press tries again where that is offered, and its words stay open.
 */
function HqWords({
  line,
  onAgain,
  press,
  children,
}: {
  readonly line: string;
  readonly onAgain: (() => void) | undefined;
  readonly press: ReactElement;
  readonly children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger delay={150} onClick={onAgain} openOnHover render={press}>
        {children}
        <span className="sr-only">{onAgain === undefined ? line : `${line} Try again.`}</span>
      </PopoverTrigger>
      <PopoverPopup className="max-w-80" initialFocus={false} side="bottom" variant="tooltip">
        {line}
      </PopoverPopup>
    </Popover>
  );
}
