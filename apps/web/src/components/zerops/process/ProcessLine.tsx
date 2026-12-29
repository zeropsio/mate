/**
 * A piece of work's steps, drawn from `processSteps`: the one way a change's or a task's sheet,
 * the release sheet, a crew piece's sheet and a crew's set-up show the steps of the stop it stands
 * at, one line each with who and when, and a release's card its one step (`folded`). It turns the
 * derivation's actors into faces and its presses into the kit's buttons, each with its sentence
 * under it; what a press does is the caller's (`onPress`, by its act and target).
 */
import {
  processSteps,
  type ProcessActor,
  type ProcessInput,
  type ProcessPerson,
  type ProcessPress,
  type ProcessReader,
  type ProcessStepMark,
  type ProcessStepView,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { elapsedWords } from "@t3tools/shared/timeWords";
import { PROCESS_STEP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  CHANGE_CARD_WORDS,
  type ChangeCardRun,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import { ArrowUpRightIcon, ChevronRightIcon, GlobeIcon, SquareIcon, XIcon } from "lucide-react";
import { createContext, use, useId, useMemo, type ReactNode } from "react";

import { GitHubIcon } from "~/components/Icons";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Chip } from "~/components/ui/chip";
import { CopyLine } from "~/components/ui/copy-line";
import { Progress } from "~/components/ui/progress";
import { StepNumber } from "~/components/ui/step-number";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { MateFace, PersonAvatar, WordsOf } from "../primitives";
import { useWorkSheetDock, WorkSheetDocked } from "../review/workSheetDock";

/** Runs a press; `press.target` names what it acts on. */
type OnPress = ((press: ProcessPress) => void) | undefined;

/** What a press's look says it does: the work's own acts are the filled and outlined ones. */
const ACTS: ReadonlySet<ProcessPress["look"]> = new Set(["primary", "secondary"]);
/** The line's `writing` and `held`, read by each press however deep the step that holds it. */
const Writing = createContext<{ readonly writing: boolean; readonly held: boolean }>({
  writing: false,
  held: false,
});

function Avatar({ person, size }: { readonly person: ProcessPerson; readonly size: 16 | 24 }) {
  return <PersonAvatar name={person.name} picture={person.picture} size={size} />;
}

function ActorFace({ actor }: { readonly actor: ProcessActor }) {
  switch (actor.kind) {
    case "person":
      return <Avatar person={actor.person} size={16} />;
    case "mate":
      return (
        <MateFace shape={actor.mate.shape} size={16} state={actor.state} tint={actor.mate.tint} />
      );
    case "crew": {
      const faces = [
        ...(actor.crew.lead === undefined ? [] : [actor.crew.lead]),
        ...actor.crew.builders,
      ];
      return (
        <span className="flex items-center -space-x-0.75">
          {faces.map((mate) => (
            <MateFace key={mate.id} shape={mate.shape} size={16} state="idle" tint={mate.tint} />
          ))}
        </span>
      );
    }
    case "place":
      return <GlobeIcon className="size-3.5 text-muted-foreground" />;
    case "github":
      return <GitHubIcon className="size-3.5 text-muted-foreground" />;
    // A role is nobody's face: the empty seat the Board's role seats wear.
    case "role":
      return <PersonAvatar nobody size={16} />;
  }
}

const PRESS_LOOK = {
  primary: { variant: "primary", size: "sm" },
  secondary: { variant: "secondary", size: "sm" },
  quiet: { variant: "ghost", size: "md" },
  more: { variant: "ghost-aside", size: "xs" },
  danger: { variant: "destructive", size: "sm" },
} as const;

function Press({ press, onPress }: { readonly press: ProcessPress; readonly onPress: OnPress }) {
  const look = PRESS_LOOK[press.look];
  const { writing, held } = use(Writing);
  const tipId = useId();
  const button = (
    <Button
      aria-describedby={press.tip === undefined ? undefined : tipId}
      aria-disabled={(held && ACTS.has(press.look)) || undefined}
      disabled={press.disabled === true || (writing && ACTS.has(press.look))}
      onClick={() => onPress?.(press)}
      size={look.size}
      variant={look.variant}
    >
      {press.label}
      {press.look === "more" ? <ChevronRightIcon className="size-3.5" /> : null}
    </Button>
  );
  if (press.tip === undefined) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <span hidden id={tipId}>
        {press.tip}
      </span>
      {/* Under the press: over it stands the step before it, or the sheet's title. */}
      <TooltipPopup align="start" side="bottom">
        {press.tip}
      </TooltipPopup>
    </Tooltip>
  );
}
export { Press as StepPress };

function presses(list: ReadonlyArray<ProcessPress>, onPress: OnPress): ReactNode {
  return list.length === 0 ? undefined : (
    <>
      {list.map((press) => (
        <Press
          key={`${press.act}:${press.target ?? ""}:${press.choice ?? ""}`}
          onPress={onPress}
          press={press}
        />
      ))}
    </>
  );
}

/** The steps `processSteps` derives for the line, read again only when what it reads changes. */
function useProcessView(process: ProcessInput, reader: ProcessReader) {
  return useMemo(() => processSteps(process, reader, { sheet: true }), [process, reader]);
}

export interface ProcessLineProps {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  /** The check under way as the work's card shows it (`changeCard`'s run): its step's words. */
  readonly run?: ChangeCardRun | undefined;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /**
   * The reader's presses, the card's own (`ChangeCardExpanded`): they stand on the reader's step
   * in place of the step's, or under the merge they may ask for (`asks`), so the sheet offers what
   * the card does; `null`, none.
   */
  readonly yours: ReactNode | null;
  /** A write of the surface's is on its way: its acts wait, drawn disabled. */
  readonly writing?: boolean | undefined;
  /** A write of the surface's is held: its acts are drawn held and, pressed, say why. */
  readonly held?: boolean | undefined;
  /**
   * What the reader's step needs before its presses (the values a release adds to production's
   * vault first): over them, in their block.
   */
  readonly needs?: ReactNode;
  /**
   * Only the step under way or waiting (`ProcessView.current`), as a card draws it: one row on the
   * card's own ground, no rail and no block.
   */
  readonly folded?: boolean | undefined;
  /**
   * What the surface says beside the step under way, after its words and wrapping under them: how
   * far a release is, where it runs.
   */
  readonly beside?: ReactNode;
  /**
   * What the surface opens under a step, by its key: the pieces a crew built, under its step; under
   * the reader's own, why their held press waits, right under it.
   */
  readonly under?: Readonly<Record<string, ReactNode>> | undefined;
}

/** The empty ring of a step still to come; on a card, at its lead's size. */
const RING = "size-6 rounded-full ring-2 ring-foreground/16 ring-inset";
const RING_SMALL = "size-4.5 rounded-full ring-2 ring-foreground/16 ring-inset";

/**
 * A step's mark, which says who acts at the step under way: the reader's face with the amber dot
 * where it waits on them, a colleague's face where it waits on them (`waitsFor`), the Mate's face
 * while it works, the spinner while a check runs. A done step wears a quiet check, the one that went
 * live a green one, a failed one
 * the failed ink's cross, one still to come an empty ring.
 */
function LineMark({
  mark,
  actor,
  reader,
  waitsFor,
  live,
  small,
}: {
  readonly mark: ProcessStepMark;
  readonly actor: ProcessActor | undefined;
  readonly reader: ProcessPerson;
  readonly waitsFor: ProcessPerson | undefined;
  /** It is the step that takes the work live, the way's one green. */
  readonly live: boolean;
  /** On a card, at its lead's size: the line's one step beside a 16 px glyph. */
  readonly small: boolean;
}) {
  const size = small ? "sm" : "md";
  const ring = small ? RING_SMALL : RING;
  switch (mark) {
    case "done":
      return <StepNumber n={0} size={size} state={live ? "done" : "passed"} />;
    case "failed":
      return <StepNumber icon={<XIcon strokeWidth={3} />} n={0} size={size} state="failed" />;
    case "yours":
      return <ReaderMark person={reader} small={small} />;
    case "running":
      if (actor?.kind === "mate")
        return (
          <MateFace
            shape={actor.mate.shape}
            size={small ? 16 : 20}
            state="working"
            tint={actor.mate.tint}
          />
        );
      // A crew at it is its lead's working face: the column holds one face, the crew's line who all.
      const face = actor?.kind === "crew" ? (actor.crew.lead ?? actor.crew.builders[0]) : undefined;
      if (face !== undefined)
        return (
          <MateFace shape={face.shape} size={small ? 16 : 20} state="working" tint={face.tint} />
        );
      return <StepNumber n={0} size={size} state="busy" />;
    case "stopped":
      return (
        <span className={cn(ring, "flex items-center justify-center")}>
          <SquareIcon className="size-2 fill-current text-muted-foreground" />
        </span>
      );
    case "waiting":
      return waitsFor === undefined ? (
        <span className={ring} />
      ) : (
        <Avatar person={waitsFor} size={small ? 16 : 24} />
      );
  }
}

/** The reader's face with the amber dot: the step waits on them. */
function ReaderMark({
  person,
  small = false,
}: {
  readonly person: ProcessPerson;
  readonly small?: boolean;
}) {
  return (
    <WaitsOnYou>
      <Avatar person={person} size={small ? 16 : 24} />
    </WaitsOnYou>
  );
}

/**
 * Who acts at a step, in muted words: a Mate or a crew with its face, anyone else by name alone;
 * where the step runs, its mark already is that face (`LineMark`), so the name stands alone.
 */
function LineWho({ actor, marked }: { readonly actor: ProcessActor; readonly marked: boolean }) {
  const face =
    !marked && (actor.kind === "mate" || actor.kind === "crew") ? (
      <ActorFace actor={actor} />
    ) : null;
  return (
    <Text className="inline-flex min-w-0 items-center gap-1.25" render={<span />} variant="remark">
      {face}
      <span className="min-w-0 truncate">{actor.name}</span>
    </Text>
  );
}

/** A step's quiet fact after who does it or its presses: the order a merge goes in. */
function StepRemark({ remark }: { readonly remark: string | undefined }) {
  return remark === undefined ? null : (
    <Text render={<span />} variant="remark">
      {remark}
    </Text>
  );
}

/** What a step's line shows of its presses: none that leads on to more. */
const linePresses = (list: ReadonlyArray<ProcessPress>) =>
  list.filter(({ look }) => look !== "more");

/** The 24 px mark column, the words, and when at the end; a 2 px rail runs down to the next mark. */
const LINE_STEP =
  "relative grid grid-cols-[24px_minmax(0,1fr)_auto] gap-x-3 not-last:pb-4 not-last:after:absolute not-last:after:start-2.75 not-last:after:top-7 not-last:after:bottom-1 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
const LINE_MARK = "col-start-1 row-start-1 flex size-6 items-center justify-center";
const LINE_WORDS =
  "col-start-2 row-start-1 flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5";
const LINE_END =
  "col-start-3 row-start-1 flex items-center gap-2 self-start text-line leading-6 whitespace-nowrap text-muted-foreground tabular-nums";
const LINE_UNDER = "col-span-2 col-start-2 row-start-2 mt-2 min-w-0";
/**
 * The reader's own step in a sheet: a block on the inset ground, wider than the line by its own
 * padding so its face keeps the marks' column; the rail stops at it and starts again under it.
 */
const LINE_BLOCK = "relative -mx-3 not-last:pb-3";
/** The line's one step on a card (`folded`): its mark in the card's 16 px lead column, no rail. */
const CARD_STEP = "relative grid grid-cols-[16px_minmax(0,1fr)_auto] gap-x-2";
const CARD_MARK = "col-start-1 row-start-1 flex h-6 w-4 items-center justify-center";
const BLOCK_GRID = "grid grid-cols-[24px_minmax(0,1fr)_auto] gap-x-3 p-3";

function LineStep({
  item,
  current,
  waitsFor,
  reader,
  run,
  onPress,
  yours,
  needs,
  flat,
  beside,
  under,
}: {
  readonly item: ProcessStepView;
  readonly current: boolean;
  /** The colleague the line waits on at this step, the one under way. */
  readonly waitsFor: ProcessPerson | undefined;
  readonly reader: ProcessReader;
  readonly run: ChangeCardRun | undefined;
  readonly onPress: ProcessLineProps["onPress"];
  readonly yours: ReactNode | null;
  readonly needs: ReactNode;
  /** The step stands alone on a card (`folded`): the reader's step is a row, not a block. */
  readonly flat: boolean;
  readonly beside: ReactNode;
  readonly under: ReactNode;
}) {
  const stepClass = flat ? CARD_STEP : LINE_STEP;
  const markClass = flat ? CARD_MARK : LINE_MARK;
  const sheetDock = useWorkSheetDock();
  const dock = flat ? null : sheetDock;
  // How far it is, in parts, one of one being no count: under way in a sheet, its foot says it on
  // its line (`ChangeSeat`).
  const count =
    item.kind === "person" ||
    item.meter === undefined ||
    item.meter.total < 2 ||
    (dock !== null && (item.kind === "step" ? item.mark !== "failed" : item.word === undefined))
      ? undefined
      : `${String(item.meter.done)}/${String(item.meter.total)}`;
  switch (item.kind) {
    case "person": {
      // The reader's own step: their face, what the step needs first, and the card's presses. Its
      // title says what went wrong where it is a failure or a hold; plain "You" the face already
      // says, so with nothing to press it is no step. Their face marks only a step that holds
      // their press: a failure whose press stands elsewhere (a card's own row) is a failed step
      // like any other, under the failed mark.
      const named = item.tone === "failed" || item.title !== PROCESS_STEP_WORDS.you;
      const list = yours ?? undefined;
      // The sheet's dock holds their presses, and what they wait on, at its foot; a change's own
      // stand there already (`SheetSeat`), so its step adds only what it says of them.
      const says = list !== undefined || item.remark !== undefined || under !== undefined;
      if (!named && dock === null && list === undefined) return null;
      const docked =
        dock === null || !says ? null : (
          <WorkSheetDocked dock={dock}>
            {list}
            <StepRemark remark={item.remark} />
            {under === undefined ? null : <div className="min-w-0 basis-full">{under}</div>}
          </WorkSheetDocked>
        );
      // Its row stands from before it was theirs until it is done, so nothing under the steps moves.
      if (dock !== null && !named && needs === undefined)
        return (
          <li
            aria-current={current ? "step" : undefined}
            className={stepClass}
            data-process-mark="yours"
          >
            <span className={markClass}>
              <ReaderMark person={item.person} small={flat} />
            </span>
            <span className={LINE_WORDS}>
              <span className="text-body font-medium">{item.act}</span>
              <Text render={<span />} variant="remark">
                {item.title}
              </Text>
            </span>
            {docked}
          </li>
        );
      const theirs =
        needs === undefined && (list === undefined || docked !== null) ? null : (
          <>
            {needs}
            {list === undefined || docked !== null ? null : (
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                {list}
                <StepRemark remark={item.remark} />
              </span>
            )}
            {docked === null ? under : null}
          </>
        );
      const failedOnly = item.tone === "failed" && theirs === null;
      const body = (
        <>
          <span
            className={cn(
              markClass,
              // Beside its presses alone, on their middle; over rows, on the first row's.
              // Over a line under its presses, on the presses' middle still.
              !named && (needs === undefined && under === undefined ? "self-center" : "mt-0.5"),
            )}
          >
            {failedOnly ? (
              <LineMark
                actor={undefined}
                live={false}
                mark="failed"
                reader={item.person}
                small={flat}
                waitsFor={undefined}
              />
            ) : (
              <ReaderMark person={item.person} small={flat} />
            )}
          </span>
          {named ? (
            <>
              <span className={LINE_WORDS}>
                <span
                  className={cn(
                    "text-body font-medium",
                    item.tone === "failed" && "text-status-failed-text",
                  )}
                >
                  {item.title}
                </span>
                {item.cause === undefined ? null : (
                  <Text render={<span />} variant={failedOnly ? "error" : "remark"}>
                    {item.cause}
                  </Text>
                )}
                {beside}
              </span>
              {theirs === null ? null : (
                <span className={cn(LINE_UNDER, "grid gap-2.5")}>{theirs}</span>
              )}
            </>
          ) : (
            <span className="col-span-2 col-start-2 row-start-1 grid min-w-0 gap-2.5">
              {theirs}
            </span>
          )}
          {docked}
        </>
      );
      return flat || theirs === null ? (
        <li
          aria-current={current ? "step" : undefined}
          className={stepClass}
          data-process-mark={failedOnly ? "failed" : "yours"}
        >
          {body}
        </li>
      ) : (
        <li
          aria-current={current ? "step" : undefined}
          className={LINE_BLOCK}
          data-process-mark="yours"
        >
          <Card variant="inset">
            <div className={BLOCK_GRID}>{body}</div>
          </Card>
        </li>
      );
    }
    case "link":
      return (
        <li className={stepClass} data-process-mark="waiting">
          <span className={markClass}>
            <span className={flat ? RING_SMALL : RING} />
          </span>
          <span className={cn(LINE_WORDS, "text-body")}>
            <InlineButton onClick={() => onPress?.(item.press)} tone="plain">
              {item.title}
            </InlineButton>
          </span>
          {item.meter === undefined && item.word === undefined ? null : (
            <span className={LINE_END}>
              {count === undefined ? null : <span>{count}</span>}
              {item.word === undefined ? null : (
                <span className="font-medium text-status-failed-text">{item.word}</span>
              )}
            </span>
          )}
        </li>
      );
    case "step":
      break;
  }
  const own = linePresses(item.presses);
  const quiet = presses(
    own.filter(({ look }) => look === "quiet"),
    onPress,
  );
  const acts = presses(
    own.filter(({ look }) => look !== "quiet"),
    onPress,
  );
  // Where it went live: the address to open and copy, in the step's words' place.
  if (item.site !== undefined)
    return (
      <li
        aria-current={current ? "step" : undefined}
        className={stepClass}
        data-process-mark="done"
      >
        <span className={markClass}>
          <Badge aria-label="Live" dot tone="success" />
        </span>
        <span className="col-span-2 col-start-2 row-start-1 flex min-w-0 items-center gap-1">
          <CopyLine className="min-w-0 flex-1" label="the address" value={item.site.host} />
          <Button
            aria-label={`Open ${item.site.host}`}
            render={<a href={item.site.url} rel="noreferrer" target="_blank" />}
            size="icon-sm"
            variant="ghost-muted"
          >
            <ArrowUpRightIcon aria-hidden="true" />
          </Button>
        </span>
      </li>
    );
  // The check under way says itself once, in the card's own words, clock and bar.
  const running = item.mark === "running" && run !== undefined && item.key === "check";
  const { tagPress } = item;
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={stepClass}
      data-process-mark={item.mark}
    >
      <span className={markClass}>
        <LineMark
          actor={item.actor}
          live={item.key === "live"}
          mark={item.mark}
          reader={reader.person}
          small={flat}
          waitsFor={waitsFor}
        />
      </span>
      {running ? (
        <span className="col-span-2 col-start-2 row-start-1 grid min-w-0 gap-2">
          <span className="flex min-w-0 items-start gap-2">
            <Progress
              at={run.at}
              className="min-w-0 flex-1"
              estimateMs={run.usualMs ?? null}
              glyph={false}
              identity={run.label}
              label={run.label}
              startedAtMs={run.startedAt === undefined ? null : Date.parse(run.startedAt)}
              steps={run.steps}
            />
            {quiet}
          </span>
          <Text variant="note">{CHANGE_CARD_WORDS.leaveRuns}</Text>
        </span>
      ) : (
        <>
          <span className={LINE_WORDS}>
            <span
              className={cn(
                "text-body",
                // What is behind it is quiet; the step it stands at, and its end, are read first.
                item.mark === "done" && item.key !== "live"
                  ? "text-muted-foreground"
                  : "font-medium",
                item.mark === "failed" && "text-status-failed-text",
              )}
            >
              {item.act}
            </span>
            {item.tag === undefined ? null : tagPress !== undefined ? (
              // A pointer in Mate: the sheet of what it names, the release a live change went out in.
              <InlineButton onClick={() => onPress?.(tagPress)}>{item.tag}</InlineButton>
            ) : item.tagUrl === undefined ? (
              <Chip form="change">{item.tag}</Chip>
            ) : (
              // Its page on GitHub, a link out: a new tab, marked as leaving Mate.
              <InlineButton render={<a href={item.tagUrl} rel="noreferrer" target="_blank" />}>
                {item.tag}
                <ArrowUpRightIcon aria-hidden="true" />
              </InlineButton>
            )}
            {item.actor === undefined ? null : (
              <LineWho actor={item.actor} marked={item.mark === "running"} />
            )}
            {item.cause === undefined ? null : (
              <Text render={<span />} variant={item.mark === "failed" ? "error" : "remark"}>
                {item.cause}
              </Text>
            )}
            <StepRemark remark={item.remark} />
            {beside}
            {/* The parts a step makes wrap with its words, never beside them: the end column
                never wraps, so a long list there squeezed the words under it and widened the
                sheet past its edge. */}
            {item.parts === undefined ? null : (
              <span className="flex flex-wrap items-center gap-1">
                {item.parts.map((part) => (
                  <Badge key={part}>{part}</Badge>
                ))}
              </span>
            )}
          </span>
          {count === undefined &&
          item.figure === undefined &&
          item.since === undefined &&
          quiet === undefined &&
          item.time === undefined ? null : (
            <span className={LINE_END}>
              {count === undefined ? null : <span>{count}</span>}
              {item.figure === undefined ? null : <Text variant="code">{item.figure}</Text>}
              {item.since === undefined ? null : <StepClock since={item.since} />}
              {/* In the row's middle however tall a finger's press is, its words at the row's end. */}
              {quiet === undefined ? null : (
                <span className={cn("flex h-6 items-center", item.time === undefined && "-me-3")}>
                  {quiet}
                </span>
              )}
              {item.time === undefined ? null : <span>{item.time}</span>}
            </span>
          )}
          {item.note === undefined ? null : (
            <Text
              className="col-span-2 col-start-2 row-start-2 mt-0.5 min-w-0"
              render={<span />}
              variant="remark"
            >
              <WordsOf words={item.note} />
            </Text>
          )}
          {acts === undefined ? null : (
            <span className={cn(LINE_UNDER, "flex flex-wrap items-center gap-2")}>{acts}</span>
          )}
          {item.asks !== true || yours === null ? null : dock !== null ? (
            <WorkSheetDocked dock={dock}>{yours}</WorkSheetDocked>
          ) : (
            <div className={cn(LINE_UNDER, "flex flex-wrap items-center gap-2")}>{yours}</div>
          )}
          {under === undefined || acts !== undefined ? null : (
            <span className={LINE_UNDER}>{under}</span>
          )}
        </>
      )}
    </li>
  );
}

/** How long a running step has run: it ticks here alone, never the line. */
function StepClock({ since }: { readonly since: number }) {
  const nowMs = useSecondsNowMs(true);
  return <span>{elapsedWords(nowMs - since, { style: "clock", notation: "units" })}</span>;
}

/**
 * A change's steps as its sheet draws them: the line its card says, grown into the steps of the
 * stop it stands at, one line each with who and when, under no heading. The mark column says who
 * acts at the step under way. The reader's own step is the one block, on the inset ground: their
 * face, what the step needs first and their presses, so a press reads as theirs to make and never
 * as a step's name. What changed is the sheet's own fold and a site is never offered here, so no
 * step presses either; a step's rows (its check's parts) are the sheet's Checks fold.
 */
export function ProcessLine({
  process,
  reader,
  run,
  onPress,
  yours,
  writing = false,
  held = false,
  needs,
  folded = false,
  beside,
  under,
}: ProcessLineProps) {
  const view = useProcessView(process, reader);
  const presses = useMemo(() => ({ writing, held }), [writing, held]);
  return (
    <Writing value={presses}>
      <ol aria-label="Steps" className="m-0 grid min-w-0 list-none p-0" data-process-line="">
        {view.steps.map((item, index) =>
          folded && index !== view.current ? null : (
            <LineStep
              current={index === view.current}
              flat={folded}
              item={item}
              waitsFor={index === view.current ? view.waitsFor : undefined}
              key={item.key}
              beside={index === view.current ? beside : undefined}
              under={under?.[item.key]}
              needs={needs}
              onPress={onPress}
              reader={reader}
              run={run}
              yours={yours}
            />
          ),
        )}
      </ol>
    </Writing>
  );
}
