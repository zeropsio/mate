"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ChevronLeftIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Button } from "./button";

interface PageHeaderProps extends Omit<useRender.ComponentProps<"header">, "title" | "children"> {
  /**
   * What the page is, in the words that opened it; `undefined` while it is not read: its line is
   * held, empty.
   */
  readonly title: ReactNode;
  /**
   * The title stands in for a name not read ("Couldn't read this project's name"): quiet and
   * italic.
   */
  readonly placeholder?: boolean;
  /** Where the page sits, above its title: its breadcrumb, each step a way back. */
  readonly trail?: ReactNode;
  /**
   * The page above it, as a link element: a chevron in the gutter beside the title, on a phone
   * before it. A title with a way back is read whole on a phone, on as many lines as it takes.
   */
  readonly back?: ReactElement | undefined;
  /** A mark before the title: the Mate's face, the person, the page's icon. */
  readonly lead?: ReactNode;
  /** How many things the page lists, right after its title. */
  readonly count?: ReactNode;
  /** What the page's own words mean, after its title: a `SectionHelp`. */
  readonly help?: ReactNode;
  /** What kind of thing the page is about, as a pill trailing its title. */
  readonly tag?: ReactNode;
  /**
   * The fact the page is about, beside its title (a place's state line, the list's freshness);
   * where the line is narrow it wraps under the title.
   */
  readonly summary?: ReactNode;
  /** One line under the title: what the page is for, or the fact the page is about. */
  readonly line?: ReactNode;
  /** The page's own actions, at the end of the title's line. */
  readonly actions?: ReactNode;
  /** Give a page's action group its own line below the title and description on phones. */
  readonly stackActionsOnPhone?: boolean;
  /**
   * `page` heads a whole page; `panel` heads a side-panel page: a smaller title, its line kept
   * to one line, its own inset from the panel's edges; `display` heads a page whose title is all
   * that names it, as the Board's, in the largest words.
   */
  readonly size?: "page" | "panel" | "display";
}

const given = (node: ReactNode): boolean => node !== undefined && node !== null;

/**
 * A page's head, one piece on every page: the trail above, its mark, its title with its count,
 * its tag and its summary beside it, one line under it, and the page's actions at the title
 * line's end. Its height does not change as the title, the line or the count arrive.
 */
function PageHeader({
  className,
  render,
  title,
  placeholder = false,
  trail,
  back,
  lead,
  count,
  help,
  tag,
  summary,
  line,
  actions,
  stackActionsOnPhone = false,
  size = "page",
  ...props
}: PageHeaderProps) {
  const panel = size === "panel";
  const stacked = !panel && stackActionsOnPhone;
  const Title = panel ? "h2" : "h1";
  const lineBelow = given(line) ? (
    <span
      className={cn("min-w-0 text-muted-foreground text-body", panel && "sm:truncate")}
      data-slot="page-header-line"
    >
      {line}
    </span>
  ) : null;
  const head = (
    <span
      className={cn(
        "flex min-w-0 items-start gap-3",
        stacked && "max-sm:flex-wrap",
        back !== undefined && "relative max-sm:gap-1",
      )}
    >
      {back === undefined ? null : (
        <span className="flex h-8 items-center max-sm:-ms-2 sm:absolute sm:end-full">
          <Button
            aria-label="Back"
            data-slot="page-header-back"
            render={back}
            size="icon-sm"
            variant="ghost"
          >
            <ChevronLeftIcon aria-hidden="true" />
          </Button>
        </span>
      )}
      {given(lead) ? (
        <span className="flex shrink-0 items-center" data-slot="page-header-lead">
          {lead}
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1",
            panel ? "min-h-7" : "min-h-8",
          )}
        >
          <Title
            className={cn(
              "m-0 min-w-0 truncate",
              back !== undefined && "max-sm:text-wrap",
              panel
                ? "text-emphasis"
                : size === "display"
                  ? "text-display"
                  : "text-title leading-7",
              placeholder
                ? "font-normal text-muted-foreground italic"
                : size === "display"
                  ? "font-medium text-foreground"
                  : "font-semibold text-foreground",
            )}
          >
            {title ?? <span aria-hidden="true">{"\u00a0"}</span>}
          </Title>
          {given(count) ? (
            <span className="shrink-0 text-muted-foreground text-body tabular-nums">{count}</span>
          ) : null}
          {help}
          {tag}
          {given(summary) ? (
            <span className="min-w-0 text-body" data-slot="page-header-summary">
              {summary}
            </span>
          ) : null}
        </span>
        {panel ? null : lineBelow}
      </span>
      {given(actions) ? (
        <span
          className={cn(
            "flex shrink-0 items-center gap-2",
            panel ? "min-h-7" : "min-h-8",
            stacked && "max-sm:basis-full max-sm:flex-wrap",
          )}
          data-slot="page-header-actions"
        >
          {actions}
        </span>
      ) : null}
    </span>
  );
  const defaultProps = {
    className: cn(
      "group/section flex min-w-0 flex-col gap-2.5",
      panel && "shrink-0 px-5 pt-4",
      className,
    ),
    "data-slot": "page-header",
    "data-size": size,
    children: (
      <>
        {trail}
        {/* In a panel the line runs under the action too: beside it a narrow one cuts it short. */}
        {panel ? (
          <span className="flex min-w-0 flex-col gap-0.5">
            {head}
            {lineBelow}
          </span>
        ) : (
          head
        )}
      </>
    ),
  };
  return useRender({
    defaultTagName: "header",
    props: mergeProps<"header">(defaultProps, props),
    render,
  });
}

export { PageHeader };
