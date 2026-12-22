/**
 * What every side-panel page is built from, so no two pages draw the same thing differently. Its
 * head (title, one line, the one main press at the edge) is `RightPanelPage`'s; under it, from here:
 *
 * - `PanelRefresh`: reads the page again, at the head's edge, where a page does not follow its source;
 * - `PanelTools`: one row for a search (`PanelSearch`) or a choice, only where the page needs one;
 * - `PanelPageBody`: the page's content, its groups 28 px apart, scrolling under the head;
 * - `PanelGroup`: a quiet heading over what it names, always above its card, never inside it;
 * - `PanelRows`: a card of rows (`Row`, `md`: a 32 px mark, the name, one line under it, a value,
 *   then `PanelRowEnd`), so every name on every page starts on one edge;
 * - `PanelEmpty`, `PanelReading`, `PanelFailure`: a page with nothing yet, one being read, one
 *   whose source failed.
 *
 * Every part stands 20 px from the panel's edges, where the head's title starts.
 */
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  type LucideIcon,
  RefreshCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { EmptyState } from "~/components/ui/empty";
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Loading, type LoadingShape } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { SectionHeader } from "~/components/ui/section";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { RightPanelPageEdge } from "../RightPanelPage";

/** The page's inset: 20 px at its sides, a step under its head or its tools, room at its foot. */
const PAGE_INSET = "px-5 pt-4 pb-6";

/**
 * The page's one row of tools under its head: a search field, or what the page shows and how. It
 * never scrolls with the page. The page's main press is not here but at the head's edge
 * (`RightPanelPageEdge`).
 */
export function PanelTools({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-8 shrink-0 items-center gap-2 px-5 pt-3" data-panel-tools="">
      {children}
    </div>
  );
}

/**
 * The page's search, in `PanelTools`: Escape clears it, and a second one leaves it, neither closing
 * the sheet the panel may stand in; an input method keeps its own Escape.
 */
export function PanelSearch({
  label,
  placeholder,
  value,
  onValue,
  disabled = false,
}: {
  /** What it searches, for assistive technology. */
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly onValue: (value: string) => void;
  readonly disabled?: boolean;
}) {
  return (
    <InputGroup className="min-w-0 flex-1">
      <InputGroupAddon>
        <SearchIcon aria-hidden="true" />
      </InputGroupAddon>
      <InputGroupInput
        aria-label={label}
        autoComplete="off"
        disabled={disabled}
        onChange={(event) => onValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
          if (value === "" && !event.repeat) {
            event.currentTarget.blur();
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          onValue("");
        }}
        placeholder={placeholder}
        role="searchbox"
        size="sm"
        spellCheck={false}
        type="text"
        value={value}
      />
      {value === "" ? null : (
        <InputGroupAddon align="inline-end">
          <Button
            aria-label="Clear search"
            onClick={() => onValue("")}
            size="icon-sm"
            variant="ghost"
          >
            <XIcon />
          </Button>
        </InputGroupAddon>
      )}
    </InputGroup>
  );
}

/** Reads the page's source again, at the head's edge; it turns while it reads. */
export function PanelRefresh({
  pending = false,
  onRefresh,
}: {
  readonly pending?: boolean;
  readonly onRefresh: () => void;
}) {
  return (
    <RightPanelPageEdge>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-busy={pending || undefined}
              aria-label="Read again"
              data-panel-refresh=""
              onClick={onRefresh}
              size="icon-sm"
              variant="ghost-muted"
            />
          }
        >
          {pending ? <Spinner size="sm" /> : <RefreshCwIcon />}
        </TooltipTrigger>
        <TooltipPopup>Read again</TooltipPopup>
      </Tooltip>
    </RightPanelPageEdge>
  );
}

/**
 * A page's content under its head: its groups 28 px apart, scrolling inside the page. `fill` gives
 * one pane the page's whole height (a tree, a table) instead.
 */
export function PanelPageBody({
  children,
  fill = false,
}: {
  readonly children: ReactNode;
  readonly fill?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-1 flex-col",
        PAGE_INSET,
        // The scrollbar's 6 px stand inside the 20 px edge, so a page keeps its width as it grows.
        fill ? "overflow-hidden" : "gap-7 overflow-y-auto pe-3.5 [scrollbar-gutter:stable]",
      )}
      data-panel-page-body=""
    >
      {children}
    </div>
  );
}

/** A group of a page: its quiet heading, its count, and what it names under it. */
export function PanelGroup({
  title,
  count,
  action,
  children,
  ...data
}: {
  readonly title: ReactNode;
  /** How many it holds, or its one fact ("$2.47"), beside the title. */
  readonly count?: ReactNode;
  /** The group's own small press or state, at the heading's end. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
} & { readonly [name: `data-${string}`]: string | undefined }) {
  return (
    <section className="flex min-w-0 flex-col gap-2" data-panel-group="" {...data}>
      <SectionHeader action={action} count={count} level={3} size="panel" title={title} />
      {children}
    </section>
  );
}

/** The page's rows in their card, parted by their own room: each lights its own ground. */
export function PanelRows({
  children,
  ...data
}: { readonly children: ReactNode } & {
  readonly [name: `data-${string}`]: string | undefined;
}) {
  return (
    <Card size="rows" variant="flat">
      <div className="flex min-w-0 flex-col" data-panel-rows="" {...data}>
        {children}
      </div>
    </Card>
  );
}

const END_MARKS = {
  opens: ChevronRightIcon,
  unfolds: ChevronDownIcon,
  leaves: ArrowUpRightIcon,
  chosen: CheckIcon,
} as const satisfies Record<string, LucideIcon>;

/**
 * A row's last column, 16 px wide on every row so every value before it ends on one edge, and what
 * a press does said by one mark: `opens` another page of Mate, `unfolds` the row here (turned while
 * `open`), `leaves` Mate for a new tab, `chosen` the one picked; `none` holds the column empty.
 */
export function PanelRowEnd({
  does,
  open = false,
}: {
  readonly does: keyof typeof END_MARKS | "none";
  readonly open?: boolean;
}) {
  if (does === "none") return <span aria-hidden="true" className="size-4 shrink-0" />;
  const Mark = END_MARKS[does];
  return (
    <Mark
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0 transition-[rotate] duration-200 ease-out-strong motion-reduce:transition-none",
        does === "chosen" ? "text-foreground" : "text-muted-foreground",
        open && "rotate-180",
      )}
    />
  );
}

/**
 * A page that holds nothing yet: its mark, what will be here and how it comes, and at most one
 * press, on a quiet well at the page's top, as tall as what it says. The press stands here and not at the
 * head's edge while the page is empty.
 */
export function PanelEmpty({
  mark,
  title,
  children,
  action,
}: {
  /** The page's own icon. */
  readonly mark: ReactNode;
  readonly title: ReactNode;
  /** The one line: what will be here, true for this viewer. */
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", PAGE_INSET)} data-panel-page-state="empty">
      <Card className="min-h-72 justify-center" variant="well">
        <EmptyState
          action={action}
          level={3}
          mark={<LogoTile size="lg">{mark}</LogoTile>}
          size="section"
          title={title}
        >
          {children}
        </EmptyState>
      </Card>
    </div>
  );
}

/** A page reading its source: its own shape held, in its place, until the answer replaces it. */
export function PanelReading({
  label,
  shape = "rows",
}: {
  /** What is being read, for assistive technology. */
  readonly label: string;
  readonly shape?: LoadingShape;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", PAGE_INSET)} data-panel-page-state="reading">
      {shape === "rows" ? (
        <Card size="rows" variant="flat">
          <Loading count={3} label={label} shape="rows" />
        </Card>
      ) : (
        <Loading label={label} shape={shape} />
      )}
    </div>
  );
}

/** A page whose own source failed: what failed, why where it helps, and Try again. */
export function PanelFailure({
  cause,
  why,
  onRetry,
}: {
  readonly cause: ReactNode;
  readonly why?: ReactNode;
  /** Reads the source again; none where nothing here can. */
  readonly onRetry?: (() => void) | undefined;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", PAGE_INSET)} data-panel-page-state="failed">
      <Failure
        action={
          onRetry === undefined ? undefined : (
            <Button onClick={onRetry} size="sm" variant="secondary">
              Try again
            </Button>
          )
        }
        cause={cause}
      >
        {why}
      </Failure>
    </div>
  );
}
