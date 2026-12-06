"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { ChevronRightIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { CollapsibleTrigger } from "./collapsible";

interface SectionHeaderProps extends Omit<
  useRender.ComponentProps<"header">,
  "title" | "children"
> {
  readonly title: ReactNode;
  /**
   * How many rows the section holds, or a short fact about them ("v0.1.3, released 7d ago"), said
   * right after its title, never at the far edge.
   */
  readonly count?: ReactNode;
  /** The one thing the section lets the person do, or its own state, at the end of the title's line. */
  readonly action?: ReactNode;
  /** On a phone the action takes a line of its own under the title, with 8 px between its parts. */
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
   * count after " · ".
   */
  readonly size?: "page" | "panel" | undefined;
  /**
   * The heading opens and shuts the `Collapsible` it stands in: its words and count are the
   * press, led by a chevron that turns as it opens; the action stays its own press.
   */
  readonly folds?: boolean | undefined;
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
  title,
  count,
  action,
  actionWraps = false,
  line,
  level = 2,
  size = "page",
  folds = false,
  ...props
}: SectionHeaderProps) {
  const Heading = level === 2 ? "h2" : "h3";
  const panel = size === "panel";
  const lined = line !== undefined && line !== null;
  const counted = count !== undefined && count !== null;
  const hasAction = action !== undefined && action !== null;
  const wrapsLinedAction = lined && actionWraps && hasAction;
  const titleGap = panel ? "gap-1.5" : "gap-2";
  // Plain words end in an ellipsis; a flex box itself only clips them.
  const words =
    typeof title === "string" ? <span className="min-w-0 truncate">{title}</span> : title;
  // The quiet label says its count in its own line of words, after " · ".
  const said = panel ? (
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
        panel ? "text-body font-medium" : "text-[15px] font-semibold leading-5",
      )}
      id={id}
    >
      <CollapsibleTrigger className="group/fold flex h-8 w-full min-w-0 items-center gap-1.5 rounded-mark px-2 text-start outline-none transition-colors duration-150 hover:bg-item-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:relative pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0">
        <ChevronRightIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/fold:rotate-90 motion-reduce:transition-none"
        />
        <span className="min-w-0 truncate">{said}</span>
      </CollapsibleTrigger>
    </Heading>
  ) : (
    <Heading
      className={
        panel
          ? "m-0 min-w-0 truncate text-body font-medium text-muted-foreground"
          : "m-0 flex min-w-0 items-center gap-2 truncate font-semibold text-[15px] text-foreground leading-5"
      }
      id={id}
    >
      {said}
    </Heading>
  );
  const headingAndCount = (
    <>
      {heading}
      {panel || !counted ? null : (
        <span className="shrink-0 text-muted-foreground text-caption tabular-nums">{count}</span>
      )}
    </>
  );
  const titleLine = (
    <>
      {wrapsLinedAction ? (
        <span
          className={cn(
            "contents max-sm:flex max-sm:w-full max-sm:min-w-0 max-sm:items-center",
            titleGap,
          )}
        >
          {headingAndCount}
        </span>
      ) : (
        headingAndCount
      )}
      {hasAction ? (
        <span
          className={cn(
            "ms-auto flex shrink-0 items-center",
            panel ? "text-body" : "gap-1",
            actionWraps && "max-sm:basis-full max-sm:gap-2",
            wrapsLinedAction && "max-sm:justify-end",
          )}
        >
          {action}
        </span>
      ) : null}
    </>
  );
  const defaultProps = {
    className: cn(
      lined
        ? "flex min-w-0 flex-col gap-0.5"
        : cn("flex min-h-7 min-w-0 items-center max-sm:flex-wrap max-sm:gap-y-1", titleGap),
      actionWraps && !lined && "max-sm:gap-y-3",
      className,
    ),
    "data-slot": "section-header",
    "data-size": size,
    children: lined ? (
      <>
        <span
          className={cn(
            "flex min-h-7 min-w-0 items-center",
            titleGap,
            wrapsLinedAction && "max-sm:flex-wrap max-sm:gap-y-3",
          )}
        >
          {titleLine}
        </span>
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
  readonly title: ReactNode;
  readonly count?: ReactNode;
  readonly action?: ReactNode;
  readonly actionWraps?: boolean | undefined;
  readonly line?: ReactNode;
  readonly level?: 2 | 3 | undefined;
  readonly size?: "page" | "panel" | undefined;
}

/** A heading and the rows it names, 8 px under it: the heading is the rows' own. */
function Section({
  className,
  render,
  title,
  count,
  action,
  actionWraps,
  line,
  level,
  size,
  children,
  ...props
}: SectionProps) {
  const defaultProps = {
    className: cn("flex min-w-0 flex-col gap-2", className),
    "data-slot": "section",
    children: (
      <>
        <SectionHeader
          action={action}
          actionWraps={actionWraps}
          count={count}
          level={level}
          line={line}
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

export { Section, SectionHeader };
