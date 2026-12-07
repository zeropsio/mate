import { ICON_MAP, type ServiceStatusToneId } from "@t3tools/shared/brand";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  ClockIcon,
  PlayIcon,
  RocketIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { createContext, use, useState, type ReactNode } from "react";
import type * as React from "react";

import { cn } from "~/lib/utils";
import { useGlidingHeight } from "~/components/chat/useGlidingHeight";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Meter } from "~/components/ui/meter";
import { StepNumber } from "~/components/ui/step-number";
import { Text } from "~/components/ui/text";
import { MicroLabel } from "./MicroLabel";
import { StepGlyph, type StepGlyphState } from "./StepGlyph";

/** A compact list's marks are every step list's: `StepGlyph`. */
const COMPACT_GLYPH: Record<ProcessStepState, StepGlyphState> = {
  queued: "waiting",
  running: "running",
  done: "done",
  failed: "failed",
};

type ProcessStepState = "queued" | "running" | "done" | "failed";

type ProcessStep = Readonly<{
  id: string;
  label: string;
  state: ProcessStepState;
  stateLabel: string;
  /** Muted text after the label, e.g. an attestation. */
  note?: string;
  /** Right-aligned, tabular-nums, formatted through {@link formatStepDuration}. */
  durationMs?: number;
}>;

/** `4s` under a minute, `1m` / `1m 12s` at or above it — the card's one format. Never negative. */
function formatStepDuration(durationMs: number): string {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    return "0s";
  }
  const totalSeconds = Math.round(durationMs / 1000);
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
}

const ICON_COMPONENT = {
  Check: CheckIcon,
  CircleAlert: CircleAlertIcon,
  Clock: ClockIcon,
  Play: PlayIcon,
} as const;

const PRESENTATION = {
  queued: {
    icon: ICON_MAP.queued,
    className: "border-status-off text-status-off",
    tone: "off",
  },
  running: {
    icon: ICON_MAP.running,
    className: "border-status-busy text-status-busy",
    tone: "busy",
  },
  done: {
    icon: ICON_MAP.done,
    className: "border-status-ok text-status-ok",
    tone: "ok",
  },
  failed: {
    icon: ICON_MAP.failed,
    className: "border-status-failed text-status-failed",
    tone: "failed",
  },
} as const satisfies Record<
  ProcessStepState,
  { icon: keyof typeof ICON_COMPONENT; className: string; tone: ServiceStatusToneId }
>;

// A word that says nothing the glyph doesn't already say — never shown.
// "Skipped" keeps its word even though it shares the "done" glyph: a
// checkmark alone reads as done, not skipped.
const REDUNDANT_STATE_LABELS: ReadonlySet<string> = new Set(["Done", "Waiting"]);

type ProcessStepsProps = Omit<React.ComponentProps<"ol">, "children"> &
  (
    | {
        readonly steps: ReadonlyArray<ProcessStep>;
        /**
         * `default` is a process timeline: ringed glyphs, the state on its own
         * line. `compact` is a list of results inside a card: a bare glyph and the
         * state in the same line, so five green rings do not outweigh the words.
         * `block` is a piece of work's process block ({@link ProcessBlockItem}).
         */
        readonly density?: "default" | "compact";
      }
    | ProcessBlockProps
    | ProcessRowsProps
  );

function ProcessSteps(props: ProcessStepsProps) {
  if (props.density === "block") return <ProcessBlock {...props} />;
  if (props.density === "rows") return <ProcessRows {...props} />;
  const {
    "aria-label": ariaLabel = "Process steps",
    className,
    density = "default",
    steps,
    ...rest
  } = props;
  const compact = density === "compact";
  return (
    <ol
      {...rest}
      aria-label={ariaLabel}
      className={cn(compact ? "space-y-1" : "space-y-2", className)}
      data-zerops-primitive="process-steps"
      data-zerops-process-density={density}
    >
      {steps.map((step) => {
        const { icon, className: glyphClassName, tone } = PRESENTATION[step.state];
        const Icon = ICON_COMPONENT[icon];
        const showStateLabel = !REDUNDANT_STATE_LABELS.has(step.stateLabel);

        if (compact) {
          return (
            <li
              aria-current={step.state === "running" ? "step" : undefined}
              className="flex items-center gap-2"
              data-zerops-process-state={step.state}
              data-zerops-process-tone={tone}
              key={step.id}
            >
              <StepGlyph state={COMPACT_GLYPH[step.state]} />
              <span className="min-w-0 flex-1 text-line leading-5 text-foreground">
                {step.label}
                {step.note !== undefined ? (
                  <span className="text-muted-foreground"> · {step.note}</span>
                ) : null}
                {showStateLabel ? (
                  <span className="ms-1.5 text-muted-foreground">{step.stateLabel}</span>
                ) : null}
              </span>
              {step.durationMs !== undefined ? (
                <Text className="shrink-0" variant="meta">
                  {formatStepDuration(step.durationMs)}
                </Text>
              ) : null}
            </li>
          );
        }

        return (
          <li
            aria-current={step.state === "running" ? "step" : undefined}
            className="grid grid-cols-[var(--zerops-process-step-column)_1fr] items-start gap-2"
            data-zerops-process-state={step.state}
            data-zerops-process-tone={tone}
            key={step.id}
          >
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-[var(--zerops-process-step-glyph-size)] items-center justify-center rounded-full border-2",
                glyphClassName,
                step.state === "running" && "animate-status-pulse motion-reduce:animate-none",
              )}
            >
              <Icon className="size-2.5" data-zerops-process-icon={icon} />
            </span>
            <span className="flex min-w-0 items-start justify-between gap-2">
              <span className="min-w-0">
                <span className="block text-body text-foreground">
                  {step.label}
                  {step.note !== undefined ? (
                    <span className="text-muted-foreground"> · {step.note}</span>
                  ) : null}
                </span>
                {showStateLabel ? <MicroLabel>{step.stateLabel}</MicroLabel> : null}
              </span>
              {step.durationMs !== undefined ? (
                <span className="shrink-0 pt-0.5 font-mono text-2xs text-muted-foreground tabular-nums">
                  {formatStepDuration(step.durationMs)}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------ the process block */

/**
 * Who does a step, as its second line: a 16 px face (a Mate's, a crewmate's, the person's avatar,
 * a crew's stack, a system's mark) and a name ("You" for the reader).
 */
type ProcessBlockActor = Readonly<{ face: ReactNode; name: string }>;

/**
 * A step's mark: `done` a check on the success tint, `running` the busy spinner, `waiting` its
 * number, `yours` its number on the attention tint (a step whose rows wait on the person),
 * `failed` a cross on the failed tint, `stopped` a square.
 */
type ProcessBlockMark = "done" | "running" | "waiting" | "yours" | "failed" | "stopped";

/** What an open row holds, top to bottom, its left edge on the row's title. */
type ProcessBodyItem =
  | Readonly<{
      /** A question already answered: muted, its answer and who gave it at its end, then when. */
      kind: "answered";
      key: string;
      text: string;
      answer: ReactNode;
      time: string;
    }>
  | Readonly<{
      /** A question or a value asked for, in the page's ink; a failure's reason, `muted`. */
      kind: "said";
      key: string;
      text: string;
      muted?: boolean;
    }>
  | Readonly<{
      /** A line of presses: the main one first; `quiet`, its quiet ones in order, after them. */
      kind: "presses";
      key: string;
      presses: ReactNode;
      quiet?: ReactNode;
    }>;

/**
 * One row of a step: a build's checks, GitHub's checks, a crew's pieces, a set-up's builders. Its
 * state glyph (none for a plan's pieces), who does it, its title, then at its end what it holds
 * (`record`: an answer and who gave it), what it needs as one word in the attention ink, its time,
 * and a chevron where it opens. A closed row is never tinted. A row with a `body` opens; one is
 * open at a time, first the one marked `open`.
 */
type ProcessSubRow = Readonly<{
  id: string;
  glyph?: StepGlyphState | undefined;
  face?: ReactNode;
  title: string;
  /** The title opens what it names (a piece's own sheet). */
  onTitle?: (() => void) | undefined;
  record?: ReactNode;
  need?: string | undefined;
  time?: string | undefined;
  body?:
    | Readonly<{
        tone: "attention" | "failed";
        /** The box is the reader's step: headed as the person's step is, their face and "You". */
        head?: Readonly<{ avatar: ReactNode; title: string }> | undefined;
        items: ReadonlyArray<ProcessBodyItem>;
      }>
    | undefined;
  /** Opens first, before the person picks another. */
  open?: boolean | undefined;
}>;

/**
 * A process block's item. `step` is a step row: its mark joined to the next one's, its title (the
 * act, in the past once done) and who does it, and at its end in one column its meter (a bar while
 * part of it is done, its figures alone once all of it is), a `tag` chip, a monospaced `figure`,
 * `trailing` presses (What changed ›, Stop), its time, an `end` press after the time (Open its
 * site) and a `word` in the failure ink; its rows under it. `person` is the person's step: their
 * avatar and its title ("You", or what went wrong) on the attention ground (`failed` on the
 * failure ground), what it is about (a `cause`, a plan's bare rows), then its presses: the main
 * one first and filled, its quiet ones together at the line's end, wrapping under them as one
 * group. `link` is a quiet press under a finished process to what comes after it (the release a
 * merge goes out in), with its meter while that runs.
 */
type ProcessBlockItem =
  | Readonly<{
      kind: "step";
      id: string;
      mark: ProcessBlockMark;
      title: string;
      actor?: ProcessBlockActor | undefined;
      meter?: Readonly<{ done: number; total: number }> | undefined;
      tag?: string | undefined;
      figure?: string | undefined;
      trailing?: ReactNode;
      time?: string | undefined;
      end?: ReactNode;
      word?: string | undefined;
      rows?: ReadonlyArray<ProcessSubRow> | undefined;
    }>
  | Readonly<{
      kind: "person";
      id: string;
      title: string;
      avatar: ReactNode;
      tone: "attention" | "failed";
      cause?: string | undefined;
      rows?: ReadonlyArray<ProcessSubRow> | undefined;
      presses: ReactNode;
      quiet?: ReactNode;
      /** Its head opens what it is about (a failed deploy's log), with a chevron. */
      onOpen?: (() => void) | undefined;
    }>
  | Readonly<{
      kind: "link";
      id: string;
      title: string;
      meter?: Readonly<{ done: number; total: number }> | undefined;
      word?: string | undefined;
      onPress?: (() => void) | undefined;
    }>;

type ProcessBlockProps = {
  readonly density: "block";
  readonly steps: ReadonlyArray<ProcessBlockItem>;
  /** The item under way or waiting, from the derivation; the last one when absent. */
  readonly current?: number | undefined;
  /**
   * The indicator above the composer counts this work: what waits on the person (their step, or a
   * row's open body) wears its ring at 1.5 px in full colour. A copy elsewhere (the sheet's Now) is
   * not named.
   */
  readonly named?: boolean | undefined;
};

/**
 * A block's rows on their own, where a list of results stands outside any block (a sheet's Checks
 * fold): each row its state glyph, its title and its time at the end, the same row a step's
 * checks draw inside the block.
 */
type ProcessRowsProps = {
  readonly density: "rows";
  readonly rows: ReadonlyArray<ProcessSubRow>;
};

/** The release plan's step geometry: a 24 px mark column, the words, one column at the end. */
const BLOCK_STEP =
  "relative grid min-h-16 grid-cols-[24px_minmax(0,1fr)_auto] content-start items-start gap-x-3.75 pt-3.25 ps-4.25 pe-4 pb-3.75 not-last:after:absolute not-last:after:top-11.5 not-last:after:-bottom-4.5 not-last:after:left-7 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
/** The hairline between two steps, from their words to the end; never through the person's step. */
const BLOCK_RULE =
  "not-first:before:pointer-events-none not-first:before:absolute not-first:before:start-14 not-first:before:end-4 not-first:before:top-0 not-first:before:h-px not-first:before:bg-rule";
const BLOCK_END =
  "col-start-3 row-span-2 row-start-1 flex items-center gap-3 self-center whitespace-nowrap";
/**
 * In a block narrower than 384 px (a 360 conversation) a step that carries a press puts its time and
 * presses on their own line under its name, so the name is never cut to a letter (P102).
 */
const BLOCK_END_UNDER =
  "@max-sm:col-span-2 @max-sm:col-start-2 @max-sm:row-span-1 @max-sm:row-start-3 @max-sm:justify-self-start @max-sm:pt-2";
/** Times end on one x: a right-aligned column wide enough for "6m 20s". */
const BLOCK_TIME = "inline-block min-w-11 text-end";

/** The block grounds `Alert surface="block"` wears, on the person's step and an open row's body. */
const PERSON_GROUND: Record<"attention" | "failed", string> = {
  attention: "bg-block-ask ring-1 ring-inset ring-block-ask-edge",
  failed: "bg-block-failed ring-1 ring-inset ring-block-failed-edge",
};
/** The same grounds where the indicator names them: the ring a little stronger. */
const NAMED_GROUND: Record<"attention" | "failed", string> = {
  attention: "bg-block-ask ring-[1.5px] ring-inset ring-block-ask-named",
  failed: "bg-block-failed ring-[1.5px] ring-inset ring-block-failed-named",
};
/** Whether the indicator names this block's waiting grounds (`ProcessBlockProps.named`). */
const BlockNamed = createContext(false);

function BlockMark({ mark, n }: { readonly mark: ProcessBlockMark; readonly n: number }) {
  const at = "col-start-1 row-span-2 row-start-1 mt-2";
  switch (mark) {
    case "done":
      return <StepNumber className={at} n={n} state="done" />;
    case "running":
      return <StepNumber className={at} n={n} state="busy" />;
    case "yours":
      return <StepNumber className={at} icon={n} n={n} state="attention" />;
    case "failed":
      return <StepNumber className={at} icon={<XIcon strokeWidth={3} />} n={n} state="failed" />;
    case "stopped":
      return (
        <StepNumber
          className={at}
          icon={<SquareIcon className="size-2 fill-current text-muted-foreground" />}
          n={n}
        />
      );
    case "waiting":
      return <StepNumber className={at} n={n} />;
  }
}

/** A count under way: its bar and figures while part of it is done; whole, the figures alone. */
function MeterFigures({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {done >= total ? null : (
        <span className="flex w-8">
          <Meter
            label={`${String(done)} of ${String(total)}`}
            size="sm"
            tone="primary"
            value={total === 0 ? 0 : done / total}
          />
        </span>
      )}
      <span className="tabular-nums">
        {done}/{total}
      </span>
    </span>
  );
}

function BodyItems({ items }: { readonly items: ReadonlyArray<ProcessBodyItem> }) {
  return (
    <div className="grid min-w-0 gap-2.5">
      {items.map((item) =>
        item.kind === "answered" ? (
          <Text
            className="flex min-w-0 items-center gap-2"
            key={item.key}
            render={<div />}
            variant="meta"
          >
            <span className="min-w-0 flex-1 truncate">{item.text}</span>
            <span className="flex shrink-0 items-center gap-1.5">{item.answer}</span>
            <span>{item.time}</span>
          </Text>
        ) : item.kind === "said" ? (
          item.muted === true ? (
            <Text className="m-0" key={item.key} render={<p />} variant="description">
              {item.text}
            </Text>
          ) : (
            <p className="m-0 text-body text-foreground" key={item.key}>
              {item.text}
            </p>
          )
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-2" key={item.key}>
            {item.presses}
            {item.quiet === undefined ? null : (
              <span className="flex max-w-full shrink-0 flex-wrap items-center gap-2">
                {item.quiet}
              </span>
            )}
          </div>
        ),
      )}
    </div>
  );
}

/** A step's rows: one open at a time, first the one the derivation names. */
function SubRows({
  rows,
  bare = false,
  label,
}: {
  readonly rows: ReadonlyArray<ProcessSubRow>;
  readonly bare?: boolean;
  /** Standing on its own (`ProcessRows`): what the list is. */
  readonly label?: string | undefined;
}) {
  const blockNamed = use(BlockNamed);
  // undefined: the person has not picked; null: they closed the open one.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const named = rows.find((row) => row.open === true && row.body !== undefined)?.id ?? null;
  const open =
    picked === undefined || (picked !== null && !rows.some((row) => row.id === picked))
      ? named
      : picked;
  return (
    <ol
      aria-label={label}
      className="m-0 grid list-none gap-px p-0"
      data-zerops-primitive={label === undefined ? undefined : "process-rows"}
    >
      {rows.map((row) => {
        const opens = !bare && row.body !== undefined;
        const isOpen = opens && open === row.id;
        const toggle = () => setPicked(isOpen ? null : row.id);
        return (
          <li className="grid min-w-0" data-process-row={row.id} key={row.id}>
            <div
              aria-expanded={opens ? isOpen : undefined}
              className={cn(
                "-mx-2 flex min-h-7 min-w-0 items-center gap-2 rounded-control px-2 text-line text-foreground",
                opens &&
                  "cursor-pointer outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring [@media(hover:hover)]:hover:bg-item-hover",
              )}
              onClick={opens ? toggle : undefined}
              onKeyDown={
                opens
                  ? (event) => {
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      toggle();
                    }
                  : undefined
              }
              role={opens ? "button" : undefined}
              tabIndex={opens ? 0 : undefined}
            >
              {bare || row.glyph === undefined ? (
                <span aria-hidden="true" className="size-3.5 shrink-0" />
              ) : (
                <StepGlyph state={row.glyph} />
              )}
              {row.face === undefined ? null : <span className="flex shrink-0">{row.face}</span>}
              {row.onTitle === undefined ? (
                <span className="min-w-0 flex-1 truncate">{row.title}</span>
              ) : (
                <span className="flex min-w-0 flex-1">
                  <Button
                    className="min-w-0"
                    onClick={(event) => {
                      event.stopPropagation();
                      row.onTitle?.();
                    }}
                    variant="bare"
                  >
                    <span className="block truncate text-start decoration-current/40 underline-offset-3 [@media(hover:hover)]:in-[button:hover]:underline">
                      {row.title}
                    </span>
                  </Button>
                </span>
              )}
              <Text
                className="flex shrink-0 items-center gap-2.5 empty:hidden"
                render={<span />}
                variant="meta"
              >
                {row.record === undefined ? null : (
                  <span className="flex shrink-0 items-center gap-1.5">{row.record}</span>
                )}
                {row.need === undefined ? null : (
                  <span className="font-medium whitespace-nowrap text-status-attention-text">
                    {row.need}
                  </span>
                )}
                {row.time === undefined ? null : <span className={BLOCK_TIME}>{row.time}</span>}
                {opens ? (
                  <span className="grid size-4 place-items-center">
                    {isOpen ? (
                      <ChevronDownIcon className="size-3.5" />
                    ) : (
                      <ChevronRightIcon className="size-3.5" />
                    )}
                  </span>
                ) : null}
              </Text>
            </div>
            {isOpen && row.body !== undefined ? (
              <div
                className={cn(
                  "-mx-2 mt-1 mb-2 rounded-control py-3 pe-3",
                  row.face === undefined ? "ps-7.5" : "ps-13.5",
                  (blockNamed ? NAMED_GROUND : PERSON_GROUND)[row.body.tone],
                )}
                data-process-body={row.body.tone}
              >
                {row.body.head === undefined ? (
                  <BodyItems items={row.body.items} />
                ) : (
                  <div className="grid min-w-0 gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PersonHead avatar={row.body.head.avatar} title={row.body.head.title} />
                    </div>
                    <BodyItems items={row.body.items} />
                  </div>
                )}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The person's step's head: their face and its title ("You", or what went wrong). */
function PersonHead({ avatar, title }: { readonly avatar: ReactNode; readonly title: string }) {
  return (
    <>
      <span className="flex shrink-0">{avatar}</span>
      <Text className="min-w-0 flex-1" truncate variant="headline">
        {title}
      </Text>
    </>
  );
}

function PersonStep({
  item,
  current,
}: {
  readonly item: Extract<ProcessBlockItem, { kind: "person" }>;
  readonly current: boolean;
}) {
  const named = use(BlockNamed);
  const head = <PersonHead avatar={item.avatar} title={item.title} />;
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={cn(
        "relative mx-2.5 my-1.5 grid min-w-0 gap-3 rounded-card px-4 py-3.5",
        (named ? NAMED_GROUND : PERSON_GROUND)[item.tone],
      )}
      data-process-person={item.tone}
    >
      {item.onOpen === undefined ? (
        <div className="flex min-w-0 items-center gap-2.5">{head}</div>
      ) : (
        <Button className="min-w-0" onClick={item.onOpen} variant="bare">
          <span className="flex min-w-0 items-center gap-2.5 text-start">
            {head}
            <ChevronRightIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </span>
        </Button>
      )}
      {item.cause === undefined ? null : (
        <Text className="m-0 ps-8.5" render={<p />} variant="error">
          {item.cause}
        </Text>
      )}
      {item.rows === undefined ? null : (
        <div className="min-w-0 ps-8.5">
          <SubRows bare rows={item.rows} />
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {item.presses}
        {item.quiet === undefined ? null : (
          <span className="ms-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2">
            {item.quiet}
          </span>
        )}
      </div>
    </li>
  );
}

function LinkStep({
  item,
  first,
}: {
  readonly item: Extract<ProcessBlockItem, { kind: "link" }>;
  readonly first: boolean;
}) {
  return (
    <li
      className={cn(
        "relative",
        !first &&
          "before:pointer-events-none before:absolute before:start-14 before:end-4 before:top-0 before:h-px before:bg-rule",
      )}
    >
      <Button className="flex w-full" onClick={item.onPress} variant="bare">
        <span
          className={cn(
            "grid w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3.75 ps-4.25 pe-4 pb-2.5 text-start",
            first ? "pt-2.5" : "pt-2.75",
          )}
        >
          <span
            aria-hidden="true"
            className="flex items-center justify-center text-muted-foreground"
          >
            <RocketIcon className="size-4" />
          </span>
          <Text className="min-w-0" truncate variant="description">
            {item.title}
          </Text>
          <Text
            className="flex items-center gap-2.5 whitespace-nowrap"
            render={<span />}
            variant="meta"
          >
            {item.meter === undefined ? null : <MeterFigures {...item.meter} />}
            {item.word === undefined ? null : (
              <span className="font-medium text-status-failed-text">{item.word}</span>
            )}
            <span className="grid size-4 place-items-center">
              <ChevronRightIcon className="size-3.5" />
            </span>
          </Text>
        </span>
      </Button>
    </li>
  );
}

function StepRow({
  item,
  n,
  current,
}: {
  readonly item: Extract<ProcessBlockItem, { kind: "step" }>;
  readonly n: number;
  readonly current: boolean;
}) {
  const showTrailing = item.trailing !== undefined && item.trailing !== null;
  const showEnd = item.end !== undefined && item.end !== null;
  const hasEnd =
    item.meter !== undefined ||
    item.tag !== undefined ||
    item.figure !== undefined ||
    showTrailing ||
    showEnd ||
    item.time !== undefined ||
    item.word !== undefined;
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={cn(BLOCK_STEP, BLOCK_RULE)}
      data-process-mark={item.mark}
    >
      <BlockMark mark={item.mark} n={n} />
      <p
        className={cn(
          "col-start-2 row-start-1 m-0 truncate text-body font-medium",
          item.actor === undefined && "row-span-2 mt-2 self-center",
        )}
      >
        {item.title}
      </p>
      {item.actor === undefined ? null : (
        <Text
          className="col-start-2 row-start-2 m-0 flex min-w-0 items-center gap-1.5"
          render={<p />}
          variant="meta"
        >
          <span className="flex shrink-0">{item.actor.face}</span>
          <span className="min-w-0 truncate">{item.actor.name}</span>
        </Text>
      )}
      {hasEnd ? (
        <Text
          className={cn(BLOCK_END, (showTrailing || showEnd) && BLOCK_END_UNDER)}
          render={<span />}
          variant="meta"
        >
          {item.meter === undefined ? null : <MeterFigures {...item.meter} />}
          {item.tag === undefined ? null : <Badge>{item.tag}</Badge>}
          {item.figure === undefined ? null : <Text variant="code">{item.figure}</Text>}
          {showTrailing ? item.trailing : null}
          {item.time === undefined ? null : <span className={BLOCK_TIME}>{item.time}</span>}
          {showEnd ? item.end : null}
          {item.word === undefined ? null : (
            <span className="font-medium text-status-failed-text">{item.word}</span>
          )}
        </Text>
      ) : null}
      {item.rows === undefined || item.rows.length === 0 ? null : (
        <div
          className={cn(
            "col-span-2 col-start-2 row-start-3 min-w-0 pt-2.5 pb-0.5",
            (showTrailing || showEnd) && "@max-sm:row-start-4",
          )}
        >
          <SubRows rows={item.rows} />
        </div>
      )}
    </li>
  );
}

/**
 * A piece of work's process block: the steps of the stop it stands at as one vertical list in the
 * kit's inset tray, each with who does it and how long it took; the person's step is a block on
 * the attention ground with their presses. One look in a work's card, its sheet's Now, the release
 * sheet and a crew's set-up; `processSteps` (client-runtime) says what each item holds.
 */
function ProcessBlock({
  "aria-label": ariaLabel = "Steps",
  className,
  current,
  density: _density,
  named = false,
  steps,
  ...props
}: Omit<React.ComponentProps<"ol">, "children"> & ProcessBlockProps) {
  const at = current ?? steps.length - 1;
  // A change of its steps glides the tray's height, the conversation's rows moving with it.
  const glideRef = useGlidingHeight<HTMLDivElement>();
  return (
    <BlockNamed value={named}>
      <Card variant="inset">
        <div className="py-1.5" ref={glideRef}>
          <ol
            {...props}
            aria-label={ariaLabel}
            className={cn("@container m-0 grid min-w-0 list-none p-0", className)}
            data-zerops-primitive="process-block"
          >
            {steps.map((item, index) => {
              const isCurrent = index === at;
              if (item.kind === "person")
                return <PersonStep current={isCurrent} item={item} key={item.id} />;
              if (item.kind === "link")
                return <LinkStep first={index === 0} item={item} key={item.id} />;
              return <StepRow current={isCurrent} item={item} key={item.id} n={index + 1} />;
            })}
          </ol>
        </div>
      </Card>
    </BlockNamed>
  );
}

/** {@link ProcessRowsProps}: the block's own rows, with no block or tray around them. */
function ProcessRows({
  "aria-label": ariaLabel = "Steps",
  rows,
}: Pick<React.ComponentProps<"ol">, "aria-label"> & ProcessRowsProps) {
  return <SubRows label={ariaLabel} rows={rows} />;
}

export { formatStepDuration, ProcessSteps };
export type {
  ProcessBlockActor,
  ProcessBlockItem,
  ProcessBlockMark,
  ProcessBodyItem,
  ProcessStep,
  ProcessStepState,
  ProcessSubRow,
};
