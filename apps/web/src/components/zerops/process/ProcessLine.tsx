/**
 * A piece of work's steps, drawn from `processSteps`: the one way a change's or a task's sheet,
 * the release sheet, a crew piece's sheet and a crew's set-up show the steps of the stop it stands
 * at, one line each with who and when. It turns the derivation's actors into faces and its presses
 * into the kit's buttons, each with its sentence; what a press does is the caller's (`onPress`, by
 * its act and target).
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
import { Chip } from "~/components/ui/chip";
import { CopyLine } from "~/components/ui/copy-line";
import { formatElapsed } from "~/components/ui/progress.logic";
import { Progress } from "~/components/ui/progress";
import { StepNumber } from "~/components/ui/step-number";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";
import { MateFace, PersonAvatar } from "../primitives";

/** Runs a press; `press.target` names what it acts on. */
type OnPress = ((press: ProcessPress) => void) | undefined;

/** What a press's look says it does: the work's own acts are the filled and outlined ones. */
const ACTS: ReadonlySet<ProcessPress["look"]> = new Set(["primary", "secondary"]);
/** The line's `writing`, read by each press however deep the step that holds it. */
const Writing = createContext(false);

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
  site: { variant: "secondary", size: "sm" },
  quiet: { variant: "ghost", size: "md" },
  more: { variant: "ghost-aside", size: "xs" },
} as const;

function Press({ press, onPress }: { readonly press: ProcessPress; readonly onPress: OnPress }) {
  const look = PRESS_LOOK[press.look];
  const writing = use(Writing);
  const tipId = useId();
  const button = (
    <Button
      aria-describedby={press.tip === undefined ? undefined : tipId}
      disabled={writing && ACTS.has(press.look)}
      onClick={() => onPress?.(press)}
      size={look.size}
      variant={look.variant}
    >
      {press.look === "site" ? <GlobeIcon /> : null}
      {press.act === "stop-check" ? <SquareIcon className="fill-current" /> : null}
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
      <TooltipPopup>{press.tip}</TooltipPopup>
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
   * in place of the step's, so the sheet offers what the card does; `null`, none.
   */
  readonly yours: ReactNode | null;
  /** A write of the surface's is on its way: its acts wait, drawn disabled. */
  readonly writing?: boolean | undefined;
  /** A step of the surface's own before the derived ones, in their grammar (`ProcessAsk`). */
  readonly lead?: ReactNode;
}

/** The empty ring of a step still to come. */
const RING = "size-6 rounded-full ring-2 ring-foreground/16 ring-inset";

/**
 * A step's mark, which says who acts at the step under way: the reader's face with the amber dot
 * where it waits on them, a colleague's face where it waits on them (`waitsFor`), the Mate's face
 * while it works, the spinner while a check runs. A done step wears the green check, a failed one
 * the failed ink's cross, one still to come an empty ring.
 */
function LineMark({
  mark,
  actor,
  reader,
  waitsFor,
}: {
  readonly mark: ProcessStepMark;
  readonly actor: ProcessActor | undefined;
  readonly reader: ProcessPerson;
  readonly waitsFor: ProcessPerson | undefined;
}) {
  switch (mark) {
    case "done":
      return <StepNumber n={0} state="done" />;
    case "failed":
      return <StepNumber icon={<XIcon strokeWidth={3} />} n={0} state="failed" />;
    case "yours":
      return <ReaderMark person={reader} />;
    case "running":
      if (actor?.kind === "mate")
        return (
          <MateFace shape={actor.mate.shape} size={20} state="working" tint={actor.mate.tint} />
        );
      if (actor?.kind === "crew") return <ActorFace actor={actor} />;
      return <StepNumber n={0} state="busy" />;
    case "stopped":
      return (
        <span className={cn(RING, "flex items-center justify-center")}>
          <SquareIcon className="size-2 fill-current text-muted-foreground" />
        </span>
      );
    case "waiting":
      return waitsFor === undefined ? (
        <span className={RING} />
      ) : (
        <Avatar person={waitsFor} size={24} />
      );
  }
}

/** The reader's face with the amber dot: the step waits on them. */
function ReaderMark({ person }: { readonly person: ProcessPerson }) {
  return (
    <WaitsOnYou>
      <Avatar person={person} size={24} />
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

/** What a step's line shows of its presses: none that opens a site, which the sheet never offers. */
const linePresses = (list: ReadonlyArray<ProcessPress>) =>
  list.filter(({ look }) => look !== "site" && look !== "more");

/** The 24 px mark column, the words, and when at the end; a 2 px rail runs down to the next mark. */
const LINE_STEP =
  "relative grid grid-cols-[24px_minmax(0,1fr)_auto] gap-x-3 not-last:pb-4 not-last:after:absolute not-last:after:start-2.75 not-last:after:top-7 not-last:after:bottom-1 not-last:after:w-0.5 not-last:after:rounded-full not-last:after:bg-foreground/12";
const LINE_MARK = "col-start-1 row-start-1 flex size-6 items-center justify-center";
const LINE_WORDS =
  "col-start-2 row-start-1 flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5";
const LINE_END =
  "col-start-3 row-start-1 flex items-center gap-2 self-start text-line leading-6 whitespace-nowrap text-muted-foreground tabular-nums";
const LINE_UNDER = "col-span-2 col-start-2 row-start-2 mt-2 min-w-0";

function LineStep({
  item,
  current,
  waitsFor,
  reader,
  run,
  onPress,
  yours,
}: {
  readonly item: ProcessStepView;
  readonly current: boolean;
  /** The colleague the line waits on at this step, the one under way. */
  readonly waitsFor: ProcessPerson | undefined;
  readonly reader: ProcessReader;
  readonly run: ChangeCardRun | undefined;
  readonly onPress: ProcessLineProps["onPress"];
  readonly yours: ReactNode | null;
}) {
  switch (item.kind) {
    case "person": {
      // The reader's own step: their face, and the card's presses beside it. Its title says what
      // went wrong where it is a failure or a hold; plain "You" the face already says, so with
      // nothing to press it is no step.
      const named = item.tone === "failed" || item.title !== PROCESS_STEP_WORDS.you;
      const list = yours ?? undefined;
      if (!named && list === undefined) return null;
      return (
        <li
          aria-current={current ? "step" : undefined}
          className={LINE_STEP}
          data-process-mark="yours"
        >
          <span className={cn(LINE_MARK, !named && "self-center")}>
            <ReaderMark person={item.person} />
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
                  <Text render={<span />} variant="remark">
                    {item.cause}
                  </Text>
                )}
              </span>
              {list === undefined ? null : (
                <span className={cn(LINE_UNDER, "flex flex-wrap items-center gap-2")}>
                  {list}
                  <StepRemark remark={item.remark} />
                </span>
              )}
            </>
          ) : (
            <span className="col-span-2 col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-2">
              {list}
              <StepRemark remark={item.remark} />
            </span>
          )}
        </li>
      );
    }
    case "link":
      return (
        <li className={LINE_STEP} data-process-mark="waiting">
          <span className={LINE_MARK}>
            <span className={RING} />
          </span>
          <span className={cn(LINE_WORDS, "text-body")}>
            <InlineButton onClick={() => onPress?.(item.press)} tone="plain">
              {item.title}
            </InlineButton>
          </span>
          {item.meter === undefined && item.word === undefined ? null : (
            <span className={LINE_END}>
              {item.meter === undefined ? null : (
                <span>{`${String(item.meter.done)}/${String(item.meter.total)}`}</span>
              )}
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
        className={LINE_STEP}
        data-process-mark="done"
      >
        <span className={LINE_MARK}>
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
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={LINE_STEP}
      data-process-mark={item.mark}
    >
      <span className={LINE_MARK}>
        <LineMark actor={item.actor} mark={item.mark} reader={reader.person} waitsFor={waitsFor} />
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
                "text-body font-medium",
                item.mark === "failed" && "text-status-failed-text",
              )}
            >
              {item.act}
            </span>
            {item.tag === undefined ? null : <Chip form="change">{item.tag}</Chip>}
            {item.actor === undefined ? null : (
              <LineWho actor={item.actor} marked={item.mark === "running"} />
            )}
            {item.cause === undefined ? null : (
              <Text render={<span />} variant={item.mark === "failed" ? "error" : "remark"}>
                {item.cause}
              </Text>
            )}
            <StepRemark remark={item.remark} />
          </span>
          {item.meter === undefined &&
          item.figure === undefined &&
          item.parts === undefined &&
          item.since === undefined &&
          quiet === undefined &&
          item.time === undefined &&
          item.word === undefined ? null : (
            <span className={LINE_END}>
              {item.meter === undefined ? null : (
                <span>{`${String(item.meter.done)}/${String(item.meter.total)}`}</span>
              )}
              {item.parts === undefined ? null : (
                <span className="flex items-center gap-1">
                  {item.parts.map((part) => (
                    <Badge key={part}>{part}</Badge>
                  ))}
                </span>
              )}
              {item.figure === undefined ? null : <Text variant="code">{item.figure}</Text>}
              {item.since === undefined ? null : <StepClock since={item.since} />}
              {quiet}
              {item.time === undefined ? null : <span>{item.time}</span>}
              {item.word === undefined ? null : (
                <span className="font-medium text-status-failed-text">{item.word}</span>
              )}
            </span>
          )}
          {acts === undefined ? null : (
            <span className={cn(LINE_UNDER, "flex flex-wrap items-center gap-2")}>{acts}</span>
          )}
        </>
      )}
    </li>
  );
}

/** How long a running step has run: it ticks here alone, never the line. */
function StepClock({ since }: { readonly since: number }) {
  const nowMs = useSecondsNowMs(true);
  return <span>{formatElapsed(nowMs - since)}</span>;
}

/**
 * A question the surface asks on its own step, in the line's grammar: the reader's dot while it
 * waits on them, a tick once answered, its words, and its answers under them (a Put it live's
 * who it is for).
 */
export function ProcessAsk({
  question,
  answered,
  children,
}: {
  readonly question: string;
  readonly answered: boolean;
  readonly children: ReactNode;
}) {
  return (
    <li className={LINE_STEP} data-process-mark={answered ? "done" : "yours"}>
      <span className={LINE_MARK}>
        {answered ? (
          <StepNumber n={0} state="done" />
        ) : (
          <Badge aria-label="Waits on you" dot tone="warning" />
        )}
      </span>
      <span className={cn(LINE_WORDS, "text-body font-medium")}>{question}</span>
      <span className={LINE_UNDER}>{children}</span>
    </li>
  );
}

/**
 * A change's steps as its sheet draws them: the line its card says, grown into the steps of the
 * stop it stands at, one line each with who and when, in no box and under no heading. The mark
 * column says who acts at the step under way; the reader's presses stand beside their face. What
 * changed is the sheet's own fold and a site is never offered here, so no step presses either;
 * a step's rows (its check's parts) are the sheet's Checks fold.
 */
export function ProcessLine({
  process,
  reader,
  run,
  onPress,
  yours,
  writing = false,
  lead,
}: ProcessLineProps) {
  const view = useProcessView(process, reader);
  return (
    <Writing value={writing}>
      <ol aria-label="Steps" className="m-0 grid min-w-0 list-none p-0" data-process-line="">
        {lead}
        {view.steps.map((item, index) => (
          <LineStep
            current={index === view.current}
            item={item}
            waitsFor={index === view.current ? view.waitsFor : undefined}
            key={item.key}
            onPress={onPress}
            reader={reader}
            run={run}
            yours={yours}
          />
        ))}
      </ol>
    </Writing>
  );
}
