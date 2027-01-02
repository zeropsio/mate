/**
 * What every side-panel page is built from, so no two pages draw the same thing differently. Its tab
 * names it, so it opens with its first line: a row of tools or its first group's heading, with the
 * page's one press at that line's end.
 *
 * - `PanelTools`: one row for a search (`PanelSearch`) or a choice, only where the page needs one;
 * - `PanelRefresh`: reads the page again, at the first line's end, where it does not follow its source;
 * - `PanelPageBody`: the page's content, its groups 28 px apart, scrolling under the tools;
 * - `PanelGroup`: a quiet heading over what it names, always above its card, never inside it;
 * - `PanelRows`: a card of rows (`Row`, `md`: a 32 px mark, the name, one line under it, a value,
 *   then `PanelRowEnd`), so every name on every page starts on one edge;
 * - `PanelEmpty`, `PanelReading`, `PanelFailure`: a page with nothing yet, one being read, one
 *   whose source failed.
 *
 * Every part stands 20 px from the panel's edges, where its tabs start.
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
import { Failure } from "~/components/ui/failure";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Loading, type LoadingShape } from "~/components/ui/loading";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { SectionHeader } from "~/components/ui/section";
import { Skeleton } from "~/components/ui/skeleton";
import { Spinner } from "~/components/ui/spinner";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

/** The page's inset: 20 px at its sides, right under its tabs or its tools, room at its foot. */
const PAGE_INSET = "px-5 pt-1 pb-6";

/**
 * The page's first line where it has tools: a search field, or what the page shows and how, then the
 * page's press. It never scrolls with the page.
 */
export function PanelTools({ children }: { readonly children: ReactNode }) {
  return (
    <div
      className="flex min-h-8 shrink-0 items-center gap-2 px-5 pt-1 pb-3 max-sm:has-data-code-compare:flex-wrap max-sm:has-data-code-compare:gap-y-1"
      data-panel-tools=""
    >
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

/** Reads the page's source again, at its first line's end; it turns while it reads. */
export function PanelRefresh({
  pending = false,
  onRefresh,
}: {
  readonly pending?: boolean;
  readonly onRefresh: () => void;
}) {
  return (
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
  );
}

/**
 * A page's content: its groups 28 px apart, scrolling inside the page. `fill` gives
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
  help,
  action,
  children,
  ...data
}: {
  readonly title: ReactNode;
  /** How many it holds, or its one fact ("$2.47"), beside the title. */
  readonly count?: ReactNode;
  /** What its words mean (`SectionHelp`), after the title and the count. */
  readonly help?: ReactNode;
  /** The group's own small press or state, at the heading's end. */
  readonly action?: ReactNode;
  readonly children: ReactNode;
} & { readonly [name: `data-${string}`]: string | undefined }) {
  return (
    <section className="group/section flex min-w-0 flex-col gap-2" data-panel-group="" {...data}>
      <SectionHeader
        action={action}
        count={count}
        help={help}
        level={3}
        size="panel"
        title={title}
      />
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
 * A page that holds nothing yet: the page's first row says so, in the card and on the edges its rows
 * will have. Its mark, what will be here and how it comes, and the page's press at the row's end.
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
      <PanelRows>
        <Row
          control={action}
          lead={<LogoTile>{mark}</LogoTile>}
          line={children}
          lineWraps
          title={title}
        />
      </PanelRows>
    </div>
  );
}

/**
 * A page reading its source: its own shape held, in its place, until the answer replaces it. Rows
 * stand as the page's will, under its first group's heading unless its tools already stand there.
 */
export function PanelReading({
  label,
  shape = "rows",
  underTools = false,
}: {
  /** What is being read, for assistive technology. */
  readonly label: string;
  readonly shape?: LoadingShape;
  /** The page's first line, its tools, stands while it reads. */
  readonly underTools?: boolean;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", PAGE_INSET)} data-panel-page-state="reading">
      {shape === "rows" ? (
        <Loading label={label}>
          <div className="flex flex-col gap-2">
            {underTools ? null : (
              <div className="flex h-7 items-center">
                <Skeleton className="h-3 w-28" />
              </div>
            )}
            <Card size="rows" variant="flat">
              {[0, 1, 2].map((row) => (
                <div className="flex h-14 items-center gap-3 px-2.5" key={row}>
                  <Skeleton className="size-8 shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <Skeleton className="h-3 w-2/5" />
                    <Skeleton className="h-2.5 w-3/5" />
                  </div>
                </div>
              ))}
            </Card>
          </div>
        </Loading>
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
