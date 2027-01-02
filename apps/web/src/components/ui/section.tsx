"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Badge } from "./badge";
import { Button, InlineButton } from "./button";
import { CollapsibleTrigger } from "./collapsible";

interface SectionHeaderProps extends Omit<
  useRender.ComponentProps<"header">,
  "title" | "children"
> {
  /** The section's own mark, before its title. */
  readonly mark?: ReactNode;
  readonly title: ReactNode;
  /**
   * A nonzero row count or a short fact about the rows ("v0.1.3, released 7d ago"), beside the title.
   */
  readonly count?: ReactNode;
  /** What the title's words mean, after them and their count: a `SectionHelp`. */
  readonly help?: ReactNode;
  /** The one thing the section lets the person do, or its own state, at the end of the title's line. */
  readonly action?: ReactNode;
  /** On a phone the title and action can wrap within their sides of the same row. */
  readonly actionWraps?: boolean | undefined;
  /**
   * What the section is for, in muted body text that wraps 2 px below the title and action.
   */
  readonly line?: ReactNode;
  /** Its heading's level: 2 on a page, 3 inside a sheet or a dialog whose title is the 2. */
  readonly level?: 2 | 3 | undefined;
  /**
   * `page` heads a page's section, in the foreground; `panel` is the quiet label over a group
   * inside a surface (a card, a side panel, the menu, a sheet's parts): 14 px, medium, muted, its
   * count after " · " (a `Badge` count where it folds); `group` labels a group of rows under a
   * section's title (the Board's lanes, on its page and in the Mate's panel): 15 px, semibold, in
   * the foreground, a step under the title and above the rows' own names, its count a `Badge`
   * count, and its action a small quiet press right after the count, never at the far edge, so the
   * rows under it keep the line to themselves.
   */
  readonly size?: "page" | "panel" | "group" | undefined;
  /**
   * The heading opens and shuts the `Collapsible` it stands in: its words and count are the
   * press, led by a chevron that turns as it opens; the action stays its own press. A `page`
   * heading's chevron ends its words instead, so its title keeps the edge the page's other titles
   * stand on. `row`: one of a
   * card's rows, each a fold: as tall as a row and as wide as the card, its chevron at its end.
   */
  readonly folds?: boolean | "row" | undefined;
}

/**
 * A section's heading holds its title, its count beside it, and its action. The optional `line`
 * describes the section below them. It hugs the rows under it (`Section`). Sections stand at least
 * twice that far apart. Its `id` names its heading for the section's `aria-labelledby`.
 */
function SectionHeader({
  className,
  render,
  id,
  mark,
  title,
  count,
  help,
  action,
  actionWraps = false,
  line,
  level = 2,
  size = "page",
  folds = false,
  ...props
}: SectionHeaderProps) {
  const Heading = level === 2 ? "h2" : "h3";
  const group = size === "group";
  const row = folds === "row";
  // A group's label stands as the panel's does; its ink, its count and its action stand otherwise.
  const panel = size === "panel" || group;
  const lined = line !== undefined && line !== null;
  const counted = count !== undefined && count !== null && count !== 0;
  const hasAction = action !== undefined && action !== null;
  const wrapTitle = actionWraps && "max-sm:whitespace-normal max-sm:break-words";
  const titleRow = cn(
    "flex min-h-7 min-w-0 items-center",
    panel && !group ? "gap-1.5" : "gap-2",
    !lined && !actionWraps && "max-sm:flex-wrap max-sm:gap-y-1",
  );
  // Words alone are the heading's own. Beside a mark the heading is a flex box, which only clips
  // plain words, so a box of their own ends them in an ellipsis.
  const alone =
    typeof title === "string" && (mark === undefined || mark === null || mark === false);
  const words =
    typeof title === "string" && !alone ? (
      <span className={cn("min-w-0 truncate", wrapTitle)}>{title}</span>
    ) : (
      title
    );
  const leading =
    mark === undefined || mark === null || mark === false ? null : (
      <span className="flex shrink-0 items-center" data-slot="section-mark">
        {mark}
      </span>
    );
  // A fold's count stands as a `Badge` count after its words (a mark of its own where it is one:
  // the checks' passed mark and figure); an open label's after " · "; a group's is a badge beside
  // its heading.
  const foldCount = !counted ? null : typeof count === "string" || typeof count === "number" ? (
    <Badge count>{count}</Badge>
  ) : (
    count
  );
  const said =
    panel && folds ? (
      <>
        {title}
        {foldCount === null ? null : (
          <span className="ms-2 inline-flex align-middle">{foldCount}</span>
        )}
      </>
    ) : group ? (
      title
    ) : panel ? (
      <>
        {title}
        {counted ? (
          <span className="font-normal text-muted-foreground/75 tabular-nums">
            {" · "}
            {count}
          </span>
        ) : null}
      </>
    ) : (
      words
    );
  // A fold reads as a press at first sight: its turning chevron leads its words, in the
  // foreground, on a row that lights under the pointer across the section's width.
  const heading = folds ? (
    <Heading
      className={cn(
        "m-0 -mx-2 flex min-w-0 flex-1 text-foreground",
        group
          ? "text-emphasis font-semibold"
          : panel
            ? "text-body font-medium"
            : "text-emphasis font-semibold leading-5",
      )}
      id={id}
    >
      <CollapsibleTrigger
        className={cn(
          "group/fold flex w-full min-w-0 items-center gap-1.5 rounded-mark px-2 text-start outline-none transition-colors duration-150 hover:bg-item-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          row
            ? "my-1.5 h-8 pointer-coarse:my-0.5 pointer-coarse:h-11"
            : "h-8 pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0",
        )}
      >
        {row || !panel ? null : (
          <ChevronRightIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/fold:rotate-90 motion-reduce:transition-none"
          />
        )}
        {leading}
        <span className={cn("min-w-0 truncate", row && "flex-1", wrapTitle)}>{said}</span>
        {!row && panel ? null : (
          <ChevronDownIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/fold:rotate-180 motion-reduce:transition-none"
          />
        )}
      </CollapsibleTrigger>
    </Heading>
  ) : (
    <Heading
      className={cn(
        group
          ? "m-0 min-w-0 truncate text-emphasis font-semibold text-foreground"
          : panel
            ? "m-0 min-w-0 truncate text-body font-medium text-muted-foreground"
            : cn(
                "m-0 min-w-0 truncate font-semibold text-emphasis text-foreground leading-5",
                !alone && "flex items-center gap-2",
              ),
        panel && leading !== null && "flex items-center gap-1.5",
        wrapTitle,
      )}
      id={id}
    >
      {leading}
      {panel && leading !== null ? (
        <span className={cn("min-w-0 truncate", wrapTitle)}>{said}</span>
      ) : (
        said
      )}
    </Heading>
  );
  const titleLine = (
    <>
      {heading}
      {group && counted && !folds ? <Badge count>{count}</Badge> : null}
      {panel || !counted ? null : (
        <span className="shrink-0 text-muted-foreground text-caption tabular-nums">{count}</span>
      )}
      {help}
      {hasAction ? (
        <span
          className={cn(
            "flex max-w-full shrink-0 items-center",
            !group && "ms-auto",
            // Where a group's row wraps on a phone, each part of its action wraps on its own: a
            // short press stays beside the heading, long words take the next line.
            group && !lined && !actionWraps && "max-sm:contents",
            panel ? "text-body" : "gap-1",
            actionWraps &&
              "max-sm:min-w-0 max-sm:shrink max-sm:flex-wrap max-sm:justify-end max-sm:gap-2",
          )}
        >
          {action}
        </span>
      ) : null}
    </>
  );
  const defaultProps = {
    className: cn(lined ? "flex min-w-0 flex-col gap-0.5" : titleRow, className),
    "data-slot": "section-header",
    "data-size": size,
    children: lined ? (
      <>
        <div className={titleRow}>{titleLine}</div>
        <p className="m-0 min-w-0 text-pretty text-body text-muted-foreground">{line}</p>
      </>
    ) : (
      titleLine
    ),
  };
  return useRender({
    defaultTagName: "header",
    props: mergeProps<"header">(defaultProps, props),
    render,
  });
}

interface SectionProps extends Omit<useRender.ComponentProps<"section">, "title"> {
  readonly mark?: SectionHeaderProps["mark"];
  readonly title: ReactNode;
  readonly count?: ReactNode;
  /**
   * Every section says what its words mean (`SectionHelp`), so a person who found it on one looks
   * for it on the next. `null` only where the title is a date, where the bar over the page explains
   * it, or where the page is itself the steps of one act (installing, deleting).
   */
  readonly help: ReactNode;
  readonly action?: ReactNode;
  readonly actionWraps?: boolean | undefined;
  readonly line?: ReactNode;
  readonly level?: 2 | 3 | undefined;
  readonly size?: "page" | "panel" | "group" | undefined;
  /**
   * The section's one door, `Open ›` at its heading's end, to its tab or page (the element given
   * is its link). A section with a door has no other action.
   */
  readonly open?: ReactElement | undefined;
}

/** A heading and the rows it names, 12 px under it: the heading is the rows' own. */
function Section({
  className,
  render,
  mark,
  title,
  count,
  help,
  action,
  actionWraps,
  line,
  level,
  size,
  open,
  children,
  ...props
}: SectionProps) {
  const defaultProps = {
    className: cn("group/section flex min-w-0 flex-col gap-3", className),
    "data-slot": "section",
    children: (
      <>
        <SectionHeader
          action={
            open === undefined ? (
              action
            ) : (
              <SectionLink render={open}>
                Open
                <ChevronRightIcon aria-hidden="true" />
              </SectionLink>
            )
          }
          actionWraps={actionWraps}
          count={count}
          help={help}
          level={level}
          line={line}
          mark={mark}
          size={size}
          title={title}
        />
        {children}
      </>
    ),
  };
  return useRender({
    defaultTagName: "section",
    props: mergeProps<"section">(defaultProps, props),
    render,
  });
}

/** A quiet link from a section to a related page. */
function SectionLink({
  children,
  render,
}: {
  readonly children: ReactNode;
  readonly render: ReactElement;
}) {
  return (
    <Button render={render} size="xs" variant="ghost-muted">
      {children}
    </Button>
  );
}

/**
 * A door to a page inside Mate in a line of words: its words, then ›, in the line's muted ink.
 * `↗` is only an address's and a Platform link's: they leave Mate.
 */
function PageLink({
  children,
  className,
  render,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly render: ReactElement;
}) {
  return (
    <InlineButton className={className} render={render} tone="muted">
      {children}
      <ChevronRightIcon aria-hidden="true" />
    </InlineButton>
  );
}

export { PageLink, Section, SectionHeader, SectionLink };
