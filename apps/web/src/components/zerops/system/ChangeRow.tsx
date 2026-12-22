/**
 * A change's row, the one drawing of a change on every page and panel: its Mate's face, its title,
 * whose and where it stands ("Juno · Ready to merge"), when it last moved, and at most one verb —
 * *Review* while it is open. The whole row opens it (today's change review, `openReview`), and its
 * pull request on GitHub stands beside it where it is mirrored to one.
 */
import { flowStandingLine, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { ArrowUpRightIcon, ChevronRightIcon, GitMergeIcon, GitPullRequestIcon } from "lucide-react";
import { use, useEffect, useRef, useState, type ReactNode } from "react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { agoWords } from "@t3tools/shared/timeWords";
import { pullRequestLinkWords, pullRequestName } from "~/zerops/automatedMate.logic";
import type { useMarkedLine } from "~/zerops/useMarkedLine";
import { useNowMs } from "~/zerops/useNowMs";

import { Button, InlineButton } from "../../ui/button";
import { Row } from "../../ui/row";
import { cn } from "~/lib/utils";
import { lineChangeKey } from "./ChangeRow.logic";
import { PageRows } from "./pageRows";

/** How long a cut line is pointed at before its whole shows, as a tooltip waits. */
const CUT_TEXT_DELAY_MS = 500;

/**
 * A line of text cut at its box's end, as a card's rows are: the whole of it in a tooltip while it
 * is pointed at, only where it was cut — the menu's change rows read theirs the same way. The
 * tooltip is made only then: a card's rows hold no tooltip of their own. `children`: the line as
 * it is drawn where its words carry tones or marks; the tooltip says `text`.
 */
export function CutText({
  className,
  text,
  children,
}: {
  readonly className: string;
  readonly text: string;
  readonly children?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const line = (
    <span
      className={className}
      onPointerEnter={(event) => {
        const element = event.currentTarget;
        if (element.scrollWidth <= element.clientWidth) return;
        timer.current = setTimeout(() => setShown(true), CUT_TEXT_DELAY_MS);
      }}
      onPointerLeave={() => {
        clearTimeout(timer.current);
        setShown(false);
      }}
    />
  );
  if (!shown) return <span {...line.props}>{children ?? text}</span>;
  return (
    <Tooltip
      onOpenChange={(open) => {
        if (!open) setShown(false);
      }}
      open
    >
      <TooltipTrigger render={line}>{children ?? text}</TooltipTrigger>
      <TooltipPopup side="top">{text}</TooltipPopup>
    </Tooltip>
  );
}

/** When something last moved, in a row's facts: muted, its figures on one edge. */
const CHANGE_TIME =
  "pt-0.5 text-caption leading-4.5 whitespace-nowrap text-muted-foreground tabular-nums";

/** A change's git mark where no face of its own stands, in the face's 20 px seat. */
export const CHANGE_ICON = "mx-0.5 mt-0.5 size-4 text-muted-foreground";

/** When something last moved, as a card's rows say it: `9m`, `6h`, `2d`. */
export function ChangeAge({
  at,
  className = CHANGE_TIME,
}: {
  readonly at: string | undefined;
  readonly className?: string;
}) {
  const nowMs = useNowMs();
  const when = agoWords(at, nowMs, { style: "bare" }) ?? "";
  return when.length === 0 ? null : <span className={className}>{when}</span>;
}

/** What a row is about: a change, by its pull request; or work that is no change yet, by its words. */
type ChangeRowSubject = {
  readonly pull?: FlowPullRequest | undefined;
  /**
   * A change's Work title (`workTitleOf`); for work that is no change yet, its words: "3 files not
   * committed yet", "Could not read this repository".
   */
  readonly title: string;
};

type ChangeRowProps = ChangeRowSubject & {
  /** Still open: *Review* stands at its end, where no other `verb` is given. */
  readonly open?: boolean;
  /** Whose, and where it stands: `changeRowLine(mate, words)` — "Juno · Ready to merge". */
  readonly line?: string | undefined;
  readonly tone?: ServiceStatusToneId | undefined;
  /** Where it stands, where the list read its card (`useMarkedLine`); else as its record says. */
  readonly standing?: ReturnType<typeof useMarkedLine>;
  /** When it last moved (ISO); no time where `undefined`. */
  readonly at?: string | undefined;
  /** Its Mate's face, 20 px; its git mark where `undefined` and it is a change. */
  readonly face?: ReactNode;
  /**
   * Opens it — a change's review (`openReview({ kind: "change", … })` or `useOpenZeropsChange`).
   * The row is a button only with it; without it the row is plain.
   */
  readonly onOpen?: ((from: HTMLElement) => void) | undefined;
  /**
   * The one verb at its end, in place of *Review*: a `Button size="sm" variant="secondary"` —
   * Update from main, Read again, Ask <Mate> to fix it. Stands beside the row, never inside its
   * press.
   */
  readonly verb?: ReactNode;
};

/**
 * One row of a change, or of work that is no change yet. Renders an `<li>`: put it in a
 * `ChangeList`, whose columns its trailing facts stand in — its pull request, then when it last
 * moved, then its verb — so they run down the list whichever rows have them. In a page's list
 * (`ChangeList page`) when it last moved stands after its title instead, and a row that opens and
 * has no verb ends in a chevron while it is pointed at or focused.
 */
export function ChangeRow(props: ChangeRowProps) {
  const { title, pull, open = false, line, tone, at, face, onOpen, verb } = props;
  const Icon = open ? GitPullRequestIcon : GitMergeIcon;
  // A change is named by its own number, never GitHub's: a row that opens the change leaves its
  // pull requests to the change's sheet, so "PR #20" never stands beside change #16.
  const github =
    onOpen !== undefined
      ? []
      : (pull?.repos ?? []).flatMap(({ repo, pullRequest }) =>
          pullRequest === undefined ? [] : [{ repo, pullRequest }],
        );
  const page = use(PageRows);
  const standing =
    open && pull !== undefined ? (props.standing ?? flowStandingLine(pull)) : undefined;
  const button = standing?.button;
  const review = button !== undefined && verb === undefined && onOpen !== undefined;
  // Where it leads: only a row that opens, and says so with no verb of its own.
  const goes = page && onOpen !== undefined && !review && (verb === undefined || verb === null);
  // When it last moved: no air over it where it stands on the title's line.
  const when = <ChangeAge at={at} className={cn(CHANGE_TIME, page && "pt-0")} />;
  const mark =
    face === undefined || face === null ? (
      pull === undefined ? (
        <span aria-hidden="true" className={FACE} data-change-face="" />
      ) : (
        <Icon
          aria-hidden="true"
          className={cn(
            CHANGE_ICON,
            "col-start-1 row-start-1 me-[calc(2px+var(--change-gap))]",
            open && "text-foreground",
          )}
          data-change-icon=""
        />
      )
    ) : (
      <span aria-hidden="true" className={FACE} data-change-face="">
        {face}
      </span>
    );
  const act = review ? (
    <span className={ACT}>
      {/* The row is the press. Review uses the stronger look when it asks the reader. */}
      <Button
        data-zerops-surface="card-change-review"
        render={<span />}
        size="xs"
        variant={standing?.step.waits === true ? "secondary" : "ghost"}
      >
        {button}
      </Button>
    </span>
  ) : goes ? (
    <span className={ACT}>
      <ChevronRightIcon
        aria-hidden="true"
        className="size-4 flex-none text-muted-foreground opacity-0 transition-opacity duration-150 ease-out-strong group-hover/row:opacity-100 group-focus-visible/row:opacity-100 motion-reduce:transition-none [@media(hover:none)]:opacity-100"
      />
    </span>
  ) : null;
  // Its title, cut at its end; a phone's reads whole on two lines.
  const titleClass = "truncate text-body leading-5 max-sm:line-clamp-2 max-sm:whitespace-normal";
  const contents = (
    <>
      {mark}
      <span className="col-start-2 row-start-1 grid min-w-0">
        {page ? (
          // A page's row is as wide as its column: when it last moved stands after its title,
          // and in a narrow column at the title line's end.
          <span className="flex min-w-0 items-baseline gap-1.5">
            <CutText className={cn(titleClass, "min-w-0")} text={title} />
            <span className="ms-auto flex flex-none empty:hidden @min-[720px]/changes:ms-0 @min-[720px]/changes:before:me-1.5 @min-[720px]/changes:before:text-caption @min-[720px]/changes:before:leading-4.5 @min-[720px]/changes:before:text-muted-foreground/60 @min-[720px]/changes:before:content-['·']">
              {when}
            </span>
          </span>
        ) : (
          <CutText className={titleClass} text={title} />
        )}
        {line === undefined ? null : (
          <span
            className={cn(
              "truncate text-caption leading-4",
              tone === undefined ? "text-muted-foreground" : toneInk(tone),
            )}
          >
            {line}
          </span>
        )}
      </span>
      {/* Review on a change still open, as the menu has it (the owner, 2026-10-12: "more
          limited in functionality than the left menu"); the row opens it too. */}
      {/* When it last moved: the list's last column of facts, after its pull request's. */}
      {page ? null : <span className={cn(WHEN, open && "self-center")}>{when}</span>}
      {act}
    </>
  );
  return (
    <li
      className="col-span-full grid min-w-0 grid-cols-subgrid items-center [--change-gap:10px] [--row-pad-x:8px] [--row-pad-y:6px]"
      data-zerops-change={pull === undefined ? undefined : lineChangeKey(pull)}
    >
      {onOpen === undefined ? (
        <Row className="row-start-1" columns data-open={open ? "true" : undefined}>
          {contents}
        </Row>
      ) : (
        <Row
          className="row-start-1"
          columns
          data-open={open ? "true" : undefined}
          onClick={(event) => {
            onOpen(event.currentTarget);
          }}
          pressable
          render={<button type="button" />}
        >
          {contents}
        </Row>
      )}
      {verb === undefined || verb === null ? null : (
        // A row's own verb, beside its press: Update from main, Read again.
        <span className="col-start-5 row-start-1 ms-2 me-(--row-pad-x) flex">{verb}</span>
      )}
      {/* Its pull requests on GitHub, one per repository it is mirrored in, on a row that opens
          nothing — its only way to them: in the column before when it last moved, on the title's
          line. */}
      {github.length === 0 ? null : (
        <span
          className={cn(
            "z-1 col-start-3 row-start-1 ms-(--change-gap) mt-[calc(var(--row-pad-y)+2px)] inline-flex items-center gap-2 self-start justify-self-end text-caption leading-4.5 tabular-nums",
            open && "mt-0 self-center",
          )}
        >
          <PullRequestLinks pullRequests={github} />
        </span>
      )}
    </li>
  );
}

/**
 * A change's pull requests on GitHub, out to each: "PR #14", or each after its repository's name
 * ("api PR #14 · web PR #9") where it has one in several.
 */
export function PullRequestLinks({
  pullRequests,
}: {
  readonly pullRequests: ReadonlyArray<{
    readonly repo: string;
    readonly pullRequest: {
      readonly number: number;
      readonly url: string;
      readonly state: "open" | "closed" | "merged";
      readonly checks?: "pending" | "passing" | "failing";
    };
  }>;
}) {
  const named = pullRequests.length > 1;
  return pullRequests.map(({ repo, pullRequest }) => (
    <InlineButton
      aria-label={pullRequestLinkWords(pullRequest, named ? repo : undefined)}
      key={repo}
      render={<a href={pullRequest.url} rel="noreferrer" target="_blank" />}
      tone="muted"
    >
      {pullRequestName(pullRequest, named ? repo : undefined)}
      <ArrowUpRightIcon aria-hidden="true" />
    </InlineButton>
  ));
}

/** A change's Mate's face, a bit smaller than a Mate row's, where the git mark would stand. */
const FACE = "col-start-1 row-start-1 me-(--change-gap) flex size-5";

/** When it last moved: the list's last column of facts, its figures ending on one edge. */
const WHEN = "col-start-4 row-start-1 ms-(--change-gap) flex justify-end empty:hidden";

/** Review, or where the row leads, at its end. */
const ACT = "col-start-5 row-start-1 ms-2 flex justify-end self-center";
/** A state's ink: amber where it waits on someone, red where it failed, else muted. */
function toneInk(tone: ServiceStatusToneId | undefined): string {
  return tone === "attention"
    ? "text-status-attention-text"
    : tone === "failed"
      ? "text-status-failed-text"
      : "text-muted-foreground";
}

/** A list of `ChangeRow`s, their hover hanging past the column's edge as the card's do. */
export function ChangeList({
  children,
  label,
  page = false,
}: {
  readonly children: ReactNode;
  /** Its accessible name where no heading names it. */
  readonly label?: string;
  /** A page's own list, as wide as its column (`PageRows`). */
  readonly page?: boolean;
}) {
  return (
    <ul
      aria-label={label}
      className={cn(
        // One grid for the list: a row's face and words, then its trailing facts in columns of
        // their own, each as wide as the widest in the list.
        "-mx-2 -mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]",
        page && "@container/changes",
        // A place's next release that lists commits of no change fills no face's seat: the seat
        // goes, and the subjects stand on the card's own edge.
        "[[data-zerops-next-block]_&:not(:has([data-change-face]>*,[data-change-icon]))_[data-change-face]]:hidden",
      )}
    >
      <PageRows value={page}>{children}</PageRows>
    </ul>
  );
}
