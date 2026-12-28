import { InlineFold } from "~/components/ui/opens";
import { use, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { ChevronDownIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Collapsible, CollapsibleTrigger } from "../ui/collapsible";
import { META, rises, ROW } from "./RunBubble";
import { RunShimmer } from "./RunShimmer";
import { keepInPlace, scrollerOf } from "./keepInPlace";
import { CappedBox } from "./RunCappedBox";
import type { RestingPointer } from "./useRests";
import {
  InSlotContext,
  ListedContext,
  RunScrollShowContext,
  useCarried,
  useHoldReading,
  useHoldsLandedOpen,
} from "./runCardContext";

/** A well in the log — a command's code opened, what it printed: the page's own ground, under the tray. */
export const WELL = "rounded-card bg-background/70";

// ---------------------------------------------------------------------------
// What a bubble holds, opened in place
// ---------------------------------------------------------------------------

/** A bubble's detail: open or not, and its switch — the person's reading held while it opens. */
export function useDisclosure(initial = false, part = "open", follows = false, shut = false) {
  const hold = useHoldReading(part);
  useHoldsLandedOpen(part);
  const [open, setOpen] = useCarried(part, () => initial, follows, shut);
  // Opened by the person here: only that open moves (a carried, a first or a
  // landing one is simply there).
  const [made, setMade] = useState(false);
  return {
    open,
    made,
    set: (next: boolean) => {
      // Set as it stands, nothing opened or closed.
      if (next === open) return;
      hold(next);
      setMade(true);
      setOpen(next);
    },
    toggle: () => {
      hold(!open);
      setMade(true);
      setOpen(!open);
    },
  };
}

/**
 * The part of a call that opens what it holds: its first line, pressable, and
 * a chevron at the end of it that is always there — at rest too, so what
 * opens is plain before the pointer finds it. Nothing under the pointer paints
 * a band across the line: the call is its whole row, not its first line (the
 * owner, 2026-09-28: "the way result is shown with the expand / collapse
 * suck").
 */
export function DisclosureButton({
  open,
  onToggle,
  pointer,
  label,
  className,
  children,
}: {
  readonly open: boolean;
  readonly onToggle: () => void;
  /** Told as the pointer comes to it and leaves: a press may follow (`useRests`). */
  readonly pointer?: RestingPointer;
  readonly label: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const show = use(RunScrollShowContext);
  const pressRef = useRef<HTMLButtonElement>(null);
  return (
    // A disclosure row is the kit's CollapsibleTrigger; what it opens is drawn by its caller.
    <Collapsible
      className="contents"
      onOpenChange={(opens) => {
        onToggle();
        const row = pressRef.current?.closest("[data-chat-row], [data-quick-call]");
        if (opens && row != null) show?.(row);
      }}
      open={open}
    >
      <CollapsibleTrigger
        aria-label={label}
        className={cn(
          "group/disclose block w-full min-w-0 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/70 focus-visible:ring-inset",
          className,
        )}
        data-chat-disclose
        ref={pressRef}
        {...pointer}
      >
        {children}
      </CollapsibleTrigger>
    </Collapsible>
  );
}

/**
 * The chevron a call that opens wears after its time: shown while the pointer is on its row, the
 * row has focus or stands open, and always on a touch screen, turned over while open; its room is
 * kept, so nothing moves when it shows. A chevron on every row at rest read as a column of noise;
 * on what runs in the working row it stands at rest (`rests`): a deploy of minutes is opened there.
 */
export function OpensMark({ rests = false }: { readonly rests?: boolean }) {
  return (
    <ChevronDownIcon
      aria-hidden="true"
      className={cn(
        "size-3.5 shrink-0 text-muted-foreground/55 transition-[color,opacity,rotate] duration-150 ease-out-strong group-hover/disclose:text-foreground group-aria-expanded/disclose:rotate-180 motion-reduce:transition-none",
        !rests &&
          "opacity-0 group-hover/disclose:opacity-100 group-focus-visible/disclose:opacity-100 group-aria-expanded/disclose:opacity-100 pointer-coarse:opacity-100",
      )}
    />
  );
}

/**
 * Closes what `pressed` opened, keeping `pressed` where it stands on screen —
 * or, where it is gone once closed, the foot of the bubble it stood in (K12).
 */
function collapseInPlace(pressed: HTMLElement, close: () => void) {
  keepInPlace({
    anchor: pressed,
    fallback: pressed.closest<HTMLElement>("[data-chat-bubble], [data-chat-row]"),
    scroller: scrollerOf(pressed),
    change: () => flushSync(close),
  });
}

/**
 * A line's words in its item's box. In the working row, the box as it
 * streams; a thought past its two lines opens there onto twelve, by its text
 * or the chevron at its end. In the log, the head of them; past the cap the
 * line is a press onto the whole of them — "more" at the end of its last
 * line — and "Show less" under them closes it again, standing where it was
 * pressed.
 */
export function OpensWhole({
  follows = false,
  words = false,
  lines,
  stood,
  what,
  children,
}: {
  readonly follows?: boolean;
  /** Which lines cap it (`CappedBox`'s `lines`). */
  readonly lines?: "thought";
  /** The Mate's words to the person: the taller box (`CappedBox`'s `words`). */
  readonly words?: boolean;
  /** The message they are (`CappedBox`'s `stood`). */
  readonly stood?: string;
  /** What it holds, for the press's name: "thought", "message", "question". */
  readonly what: string;
  readonly children: ReactNode;
}) {
  const inSlot = use(InSlotContext);
  const disclosure = useDisclosure(false, "open");
  const [cut, setCut] = useState(false);
  if (inSlot && lines === "thought")
    return (
      // The chevron's room is kept at its end, so no word moves as it comes.
      <div className="relative min-w-0 pe-6">
        <CappedBox
          detail={disclosure.open}
          follows={follows}
          onCut={setCut}
          part="capped-end"
          {...(disclosure.open ? {} : { lines })}
        >
          {children}
        </CappedBox>
        {cut || disclosure.open ? (
          <Button
            aria-expanded={disclosure.open}
            aria-label={`${disclosure.open ? "Show less" : "Show more"} of the ${what}`}
            // Open, its words scroll and are selected: the chevron alone closes it.
            className={cn(
              "group/disclose absolute end-0 top-0",
              disclosure.open ? "h-[1lh] w-6" : "inset-0",
            )}
            data-chat-disclose
            onClick={disclosure.toggle}
            variant="bare"
          >
            <span className="absolute end-0 top-0 flex h-5 items-center">
              <OpensMark rests />
            </span>
          </Button>
        ) : null}
      </div>
    );
  if (inSlot)
    return (
      <CappedBox follows={follows} words={words} {...(stood === undefined ? {} : { stood })}>
        {children}
      </CappedBox>
    );
  return (
    <>
      <div className="relative min-w-0">
        <CappedBox
          onCut={setCut}
          open={disclosure.open}
          words={words}
          {...(lines === undefined ? {} : { lines })}
        >
          {children}
        </CappedBox>
        {cut && !disclosure.open ? (
          <Button
            aria-expanded={false}
            aria-label={`Show all of the ${what}`}
            className="absolute inset-0 after:absolute after:inset-0 pointer-coarse:after:-inset-y-1"
            data-chat-disclose
            onClick={() => disclosure.set(true)}
            variant="bare"
          >
            {/* One quiet word over the cut line's faded last words, brighter under the pointer
                or the focus; its fade into the ground under it (`--run-item-ground`). */}
            <span
              aria-hidden="true"
              className={cn(
                META,
                "absolute right-0 bottom-0 bg-linear-to-r from-transparent to-(--run-item-ground) to-55% ps-13 not-italic text-foreground/80 transition-colors duration-150 ease-out-strong in-[[data-chat-disclose]:focus-visible]:text-foreground in-[[data-chat-disclose]:hover]:text-foreground",
              )}
            >
              more
            </span>
          </Button>
        ) : null}
      </div>
      {disclosure.open ? (
        <div className={cn(META, "mt-1 not-italic")}>
          <InlineFold
            aria-expanded
            // It stands at the foot of what it opened: closing folds what
            // stands above it, and it stays under the pointer (K12).
            onClick={(event) => collapseInPlace(event.currentTarget, () => disclosure.set(false))}
          >
            Show less
          </InlineFold>
        </div>
      ) : null}
    </>
  );
}

/**
 * What a call's detail says, in its own inset on the code's left edge: what it ran, what that
 * printed, a report, an error, a well under the line, never text that drifts left of it. In the
 * working row past twelve lines it scrolls inside its box, at its newest while it `follows`; in
 * the log it stands whole, as it was opened. Under the pointer it offers its text to copy.
 */
export function Well({
  label = null,
  part,
  follows = false,
  copies,
  value,
  children,
}: {
  readonly label?: string | null;
  /** Which of its line's wells it is, where the line has several. */
  readonly part?: string | undefined;
  readonly follows?: boolean;
  /** What Copy copies, after "Copy". */
  readonly copies: string;
  readonly value: string;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={label ?? undefined} className="grid min-w-0 gap-1">
      {label === null ? null : <h4 className={cn(META, "text-muted-foreground")}>{label}</h4>}
      <div className="group/well relative min-w-0">
        <CappedBox
          className={WELL}
          detail
          follows={follows}
          {...(part === undefined ? {} : { part })}
        >
          <div className={cn("min-w-0 p-3 select-text", META)}>
            {/* The corner Copy stands in: its line goes round it, every other has the whole width. */}
            <span aria-hidden="true" className="float-end h-[1lh] w-6" />
            {children}
          </div>
        </CappedBox>
        <span className="absolute end-2 top-2.5 bg-background opacity-0 transition-opacity duration-150 ease-out-strong group-hover/well:opacity-100 has-focus-visible:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100">
          <CopyButton label={copies} size="icon-xs" value={value} />
        </span>
      </div>
    </section>
  );
}

/** A line of the card's own among a well's: a press, or a word on what is not there. */
export function WellLine({ children }: { readonly children: ReactNode }) {
  return <div className="py-1.5 text-muted-foreground">{children}</div>;
}

/** What a well holds past what the log can stand: its start and its end, a press between onto all of it. */
export function WellFold({
  part,
  start,
  press,
  end,
  children,
}: {
  readonly part: string;
  readonly start: ReactNode;
  readonly press: string;
  readonly end: ReactNode;
  /** All of it. */
  readonly children: ReactNode;
}) {
  const disclosure = useDisclosure(false, part);
  if (!disclosure.open)
    return (
      <>
        {start}
        <WellLine>
          <InlineFold onClick={() => disclosure.set(true)} open={false}>
            {press}
          </InlineFold>
        </WellLine>
        {end}
      </>
    );
  return (
    <div className={cn("min-w-0", rises(disclosure.made))}>
      {children}
      <WellLine>
        <InlineFold
          onClick={(event) => collapseInPlace(event.currentTarget, () => disclosure.set(false))}
          open
        >
          Show less
        </InlineFold>
      </WellLine>
    </div>
  );
}

/** Plain text in a well: a report, an error, a reason. */
export function OutputBlock({
  mono = true,
  part,
  text,
}: {
  readonly mono?: boolean;
  readonly part?: string;
  readonly text: string;
}) {
  return (
    <Well copies="the text" part={part} value={text}>
      <code
        className={cn(
          "block min-w-0 whitespace-pre-wrap break-words text-foreground/80",
          mono ? "font-mono" : "font-sans",
        )}
      >
        {text}
      </code>
    </Well>
  );
}

/**
 * A line's first line, one form in the working row and in the log, so a step lands as the row it
 * was (the board, 2026-12-27): its words, and on the card's right edge, under its clock, how it
 * stands — its spinner and its time while it runs, its time or "Failed" once it ended — with the
 * chevron before it, centred on the first line of words however far they wrap. In ink while it is
 * what the Mate does now; ended, it turns grey where it stands.
 */
export function Headline({
  children,
  time = null,
  timeTone = "muted",
  opens = false,
  running = false,
  now = null,
  code = null,
  line,
}: {
  readonly children: ReactNode;
  /**
   * What it ran, after its words on its one line (`line`): cut where the line ends, and not there
   * at all where it would have no room for a word of it.
   */
  readonly code?: ReactNode;
  /** Its words keep to one line: given that line, for what of it is cut (`useLineCut`). */
  readonly line?: ((line: HTMLElement | null) => void) | undefined;
  /** While it runs in the working row: that it runs, and for how long (`RunsNow`). */
  readonly now?: ReactNode;
  readonly time?: ReactNode;
  readonly timeTone?: "muted" | "failed";
  readonly opens?: boolean;
  /**
   * The call is running now: a light sweeps across its words, in their own
   * inks, until it returns — the card's "this, now" without a spinner.
   */
  readonly running?: boolean;
}) {
  const listed = use(ListedContext);
  const inSlot = use(InSlotContext);
  const stands = inSlot && now !== null;
  const end = stands ? now : time;
  return (
    <span
      className={cn(
        "flex min-w-0 items-start gap-2 transition-colors duration-150 ease-out-strong motion-reduce:transition-none",
        stands ? "text-foreground" : "text-muted-foreground",
        listed ? META : ROW,
      )}
    >
      {line === undefined ? (
        <RunShimmer className="min-w-0 flex-1 break-words" sweeps={running}>
          {children}
        </RunShimmer>
      ) : (
        // Its code wraps under its words where 8 characters of it do not fit beside them: out of
        // the one line this shows.
        <span ref={line} className="flex h-[1lh] min-w-0 flex-1 flex-wrap gap-x-3 overflow-hidden">
          <RunShimmer className="block max-w-full truncate" sweeps={running}>
            <span data-line-words="">{children}</span>
          </RunShimmer>
          {code}
        </span>
      )}
      {end !== null || opens ? (
        <span className="flex h-[1lh] shrink-0 items-center gap-1.5 ps-2">
          {/* Another mark as it ends: with its time gone it stands elsewhere, and never slides there. */}
          {opens ? <OpensMark key={stands ? "rests" : "shows"} rests={stands} /> : null}
          {stands ? (
            now
          ) : end === null ? null : (
            <span
              className={cn(
                META,
                "tabular-nums",
                timeTone === "failed" ? "text-status-failed-text" : "text-muted-foreground",
              )}
            >
              {end}
            </span>
          )}
        </span>
      ) : null}
    </span>
  );
}
