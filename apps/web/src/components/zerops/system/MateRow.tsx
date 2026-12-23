/**
 * A Mate's row, the drawing of a Mate on its project's overview card: its face, its
 * name (a press opens its conversation), its time with the menu's dot, and its second line in the
 * menu row's own words (`cardMateReading`).
 */
import type { ReactNode } from "react";

import { InlineButton } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { MateDot } from "../MateDot";
import { drawn } from "../projects/flowSteps";
import type { CardMateReading } from "../projects/projectCard.logic";
import type { ServicesNotBuiltMark } from "../MateServicesNotBuilt";

/**
 * Props: `name`; `face` (its `MateFace`, 32 px on a card); `time` (the right of its name: a
 * `MateRowTime`); `reading` (`cardMateReading(…)`: its line and tone); `line` (drawn in place of
 * the words); `onOpen` (opens its conversation; `undefined` where it cannot open yet); `actions` (a
 * verb its container needs); `mark` (after its name, `MateAutomatedMark`); `notBuilt` (before it,
 * `useMateServicesNotBuilt`); `crew` (its crew's line,
 * `CrewPulseRow`). Renders `role="listitem"`: put it in a list.
 */
export interface MateRowProps {
  readonly name: string;
  /** Its face, 32 px, with whose it is on its corner. */
  readonly face: ReactNode;
  /** The right of its name: its time, its dot. */
  readonly time: ReactNode;
  readonly reading: CardMateReading;
  /** Drawn in place of the words where its container has something else to say. */
  readonly line?: ReactNode;
  /** Opens its conversation; `undefined` where it cannot open yet. */
  readonly onOpen: (() => void) | undefined;
  /** A verb its container needs (Start). */
  readonly actions?: ReactNode;
  /** The mark after its name: an automated Mate's (`MateAutomatedMark`); absent, none. */
  readonly mark?: ReactNode;
  /** The mark of its project's services that never built, first after its name; `null`: none. */
  readonly notBuilt?: ServicesNotBuiltMark | null;
  /**
   * Its crews' one line (`CrewPulseRow`), under its own line on the same text edge: the row's press
   * spans it, so it holds no press of its own.
   */
  readonly crew?: ReactNode;
}

/** A Mate on a card: a 32 px face, its name and time, its second line. */
export function MateRow({
  name,
  face,
  time,
  reading,
  line,
  onOpen,
  actions,
  mark,
  notBuilt = null,
  crew,
}: MateRowProps) {
  return (
    <div className={MATE} data-zerops-surface="card-mate" role="listitem">
      <span className="relative flex h-8">{face}</span>
      <span className="flex min-w-0 flex-col">
        <span className={LINE_ONE}>
          {onOpen === undefined ? (
            <span className={NAME}>{name}</span>
          ) : (
            <span className={NAME}>
              {/* The name opens the Mate: its press spans the row, under the row's own presses. */}
              <InlineButton
                aria-label={`Open ${name}`}
                className="max-w-full after:absolute after:inset-0"
                data-ov-mate-open=""
                onClick={(event) => {
                  if (notBuilt?.takes(event) !== true) onOpen();
                }}
                tone="plain"
              >
                <span className="truncate">{name}</span>
              </InlineButton>
            </span>
          )}
          {notBuilt === null ? null : (
            <span className="flex h-5.5">
              {notBuilt.mark}
              {notBuilt.press}
            </span>
          )}
          {mark}
          <span className="ms-auto inline-flex flex-none items-center gap-1.5 ps-2.5 text-caption leading-4.5 whitespace-nowrap text-muted-foreground tabular-nums">
            {time}
          </span>
        </span>
        {/* Cut at the card's edge, its whole is the row's press away: its conversation. */}
        <span className={lineTwo(reading.tone)}>{line ?? reading.text}</span>
        {drawn(crew) ? (
          // A crew that starts opens its line under the row's own, rather than pushing it in.
          <span
            className="grid min-w-0 grid-rows-[1fr] motion-safe:transition-[grid-template-rows,opacity] motion-safe:duration-200 motion-safe:ease-out-strong motion-safe:starting:grid-rows-[0fr] motion-safe:starting:opacity-0"
            data-zerops-surface="card-mate-crew"
          >
            <span className="flex min-h-0 min-w-0 overflow-hidden pt-1.5">{crew}</span>
          </span>
        ) : null}
        {drawn(actions) ? (
          <span className="relative z-1 mt-3 flex flex-wrap gap-1.5">{actions}</span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * A Mate still being created, on an overview card's row: its face asleep, its name, one statement
 * of how far its setup has got — amber where it stopped — and its ⋯ at the row's end. The row opens
 * the birth's own page, which says why and who can continue.
 *
 * Props: `name`; `face` (`ComingMateFace`); `line`; `stopped`; `onOpen` (its own page; `undefined`
 * where it has none yet); `menu` (its ⋯). Renders `role="listitem"`: put it in a list.
 */
export function ComingMateRow({
  name,
  face,
  line,
  stopped = false,
  onOpen,
  menu,
}: {
  readonly name: string;
  readonly face: ReactNode;
  readonly line: string;
  readonly stopped?: boolean;
  readonly onOpen?: (() => void) | undefined;
  readonly menu?: ReactNode;
}) {
  return (
    <div
      // Under way it is busy; stopped, nothing is coming until someone continues it.
      aria-busy={stopped ? undefined : true}
      className={MATE}
      data-zerops-surface="mate-coming"
      role="listitem"
    >
      <span className="relative flex h-8">{face}</span>
      <span className="flex min-w-0 flex-col">
        <span className={LINE_ONE}>
          {onOpen === undefined ? (
            <span className={NAME}>{name}</span>
          ) : (
            <span className={NAME}>
              {/* The name opens the Mate: its press spans the row, under the row's own presses. */}
              <InlineButton
                aria-label={`Open ${name}`}
                className="max-w-full after:absolute after:inset-0"
                data-ov-mate-open=""
                onClick={onOpen}
                tone="plain"
              >
                <span className="truncate">{name}</span>
              </InlineButton>
            </span>
          )}
        </span>
        <span className={lineTwo(stopped ? "attention" : undefined)}>{line}</span>
      </span>
      {/* A row's end, past its words: its ⋯, a column of its own only here. */}
      {drawn(menu) ? (
        <span className="relative z-1 col-start-3 row-start-1 flex items-center self-center">
          {menu}
        </span>
      ) : null}
    </div>
  );
}

/** The right of a Mate's name: the dot before its time (amber needs you, blue unseen, red broken). */
export function MateRowTime({
  dot,
  children,
}: {
  readonly dot: "attention" | "unread" | "failed" | undefined;
  readonly children: ReactNode;
}) {
  return (
    <>
      {dot === undefined ? null : <MateDot place="inline" tone={dot} />}
      <span data-zerops-surface="card-mate-time">{children}</span>
    </>
  );
}

/** A Mate on a card: its face, its name and time, its line. */
const MATE =
  "relative grid grid-cols-[32px_minmax(0,1fr)] items-start gap-x-3 rounded-card px-1.5 py-2 transition-[background-color,box-shadow] duration-200 ease-out-strong motion-reduce:transition-opacity has-[[data-ov-mate-open]:hover]:bg-item-hover";
const LINE_ONE = "flex min-h-5.5 min-w-0 items-start gap-1.5";
/** The name keeps its own width, up to most of the line. */
const NAME =
  "max-w-[65%] min-w-0 flex-none truncate text-left text-emphasis leading-5.5 font-medium";

/** What was asked, over the answer: the menu row's second ink, cut at the card's edge. */
function lineTwo(tone: CardMateReading["tone"] | "attention" | undefined): string {
  return cn(
    "mt-px block min-h-5 min-w-0 truncate text-body leading-5",
    tone === "ink"
      ? "text-foreground"
      : tone === "failed"
        ? "text-status-failed-text"
        : tone === "attention"
          ? "text-status-attention-text"
          : "text-muted-foreground",
  );
}
