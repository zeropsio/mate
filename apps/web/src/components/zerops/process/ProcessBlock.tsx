/**
 * A piece of work's process block, drawn from `processSteps`: the one way a task's sheet, the
 * release sheet and a crew's set-up show the steps of the stop it stands at. A change's sheet
 * draws the same steps as its card's line grown into them (`ProcessLine`). Both turn the
 * derivation's actors into faces and its presses into the kit's buttons, each with its sentence;
 * what a press does is the caller's (`onPress`, by its act and target).
 */
import {
  processSteps,
  type ProcessActor,
  type ProcessBodyLine,
  type ProcessInput,
  type ProcessPerson,
  type ProcessPress,
  type ProcessReader,
  type ProcessRow,
  type ProcessSaid,
  type ProcessStepMark,
  type ProcessStepView,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { PROCESS_STEP_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { CREW_PROCESS_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  CHANGE_CARD_WORDS,
  type ChangeCardRun,
} from "@t3tools/client-runtime/zerops/work/changeCard";
import { ChevronRightIcon, GlobeIcon, SquareIcon, XIcon } from "lucide-react";
import { createContext, use, useId, useMemo, useState, type ReactNode } from "react";

import { GitHubIcon } from "~/components/Icons";
import { Button, InlineButton } from "~/components/ui/button";
import { Chip } from "~/components/ui/chip";
import { Input } from "~/components/ui/input";
import { Progress } from "~/components/ui/progress";
import { StepNumber } from "~/components/ui/step-number";
import { WaitsOnYou } from "~/components/ui/stops";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import {
  MateFace,
  PersonAvatar,
  ProcessSteps,
  type ProcessBlockItem,
  type ProcessBodyItem,
  type ProcessSubRow,
} from "../primitives";

export interface ProcessBlockProps {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  /** Who the surface's head already names: their steps drop their actor line. */
  readonly said?: ProcessSaid | undefined;
  /** The block stands in the work's sheet: no step offers its Description, the sheet's own section. */
  readonly sheet?: boolean | undefined;
  /** Where the work stands, as the surface's head already says it (`processSteps`' `standing`). */
  readonly standing?: string | undefined;
  /** Runs a press; `press.target` names the row it acts on, `press.choice` an answer. */
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /** The indicator above the composer counts this work: what waits is drawn named. */
  readonly named?: boolean | undefined;
  /** A write of the surface's is on its way: its acts wait, drawn disabled; a site still opens. */
  readonly writing?: boolean | undefined;
}

/** What a press's look says it does: the work's own acts are the filled and outlined ones. */
const ACTS: ReadonlySet<ProcessPress["look"]> = new Set(["primary", "secondary"]);
/** The block's `writing`, read by each press however deep the step that holds it. */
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

function Press({
  press,
  onPress,
}: {
  readonly press: ProcessPress;
  readonly onPress: ProcessBlockProps["onPress"];
}) {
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

/**
 * A question answered in the person's own words: the field and its press, which sends what was
 * written as the press's `choice`. Enter sends too; an empty answer sends nothing.
 */
function Reply({
  press,
  onPress,
}: {
  readonly press: ProcessPress;
  readonly onPress: ProcessBlockProps["onPress"];
}) {
  const [text, setText] = useState("");
  const send = () => {
    const answer = text.trim();
    if (answer.length === 0) return;
    onPress?.({ ...press, choice: answer });
    setText("");
  };
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <span className="flex min-w-0 flex-1">
        <Input
          aria-label={CREW_PROCESS_WORDS.answerField}
          onChange={(event) => setText(event.target.value)}
          placeholder={CREW_PROCESS_WORDS.answerField}
          size="sm"
          value={text}
        />
      </span>
      <Button disabled={text.trim().length === 0} size="sm" type="submit" variant="primary">
        {press.label}
      </Button>
    </form>
  );
}

function presses(
  list: ReadonlyArray<ProcessPress>,
  onPress: ProcessBlockProps["onPress"],
): ReactNode {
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

function bodyItem(line: ProcessBodyLine, onPress: ProcessBlockProps["onPress"]): ProcessBodyItem {
  switch (line.kind) {
    case "answered":
      return {
        kind: "answered",
        key: line.key,
        text: line.question,
        answer: (
          <>
            <span className="text-foreground">{line.choice}</span>
            <Avatar person={line.by} size={16} />
          </>
        ),
        time: line.at,
      };
    case "said":
      return { kind: "said", key: line.key, text: line.text, muted: line.muted };
    case "reply":
      return {
        kind: "presses",
        key: line.key,
        presses: <Reply onPress={onPress} press={line.press} />,
      };
    case "presses":
      return {
        kind: "presses",
        key: line.key,
        presses: presses(line.presses, onPress),
        quiet: presses(line.quiet ?? [], onPress),
      };
  }
}

/** A row's face, a press where it opens its crewmate's own conversation. */
function RowFace({
  actor,
  press,
  onPress,
}: {
  readonly actor: ProcessActor;
  readonly press: ProcessPress | undefined;
  readonly onPress: ProcessBlockProps["onPress"];
}) {
  if (press === undefined || onPress === undefined) return <ActorFace actor={actor} />;
  return (
    <Button
      aria-label={press.label}
      onClick={(event) => {
        // The row opens and closes on a click; its face goes elsewhere.
        event.stopPropagation();
        onPress(press);
      }}
      variant="bare"
    >
      <ActorFace actor={actor} />
    </Button>
  );
}

function subRow(row: ProcessRow, onPress: ProcessBlockProps["onPress"]): ProcessSubRow {
  const { titlePress } = row;
  return {
    id: row.key,
    glyph: row.glyph,
    face:
      row.actor === undefined ? undefined : (
        <RowFace actor={row.actor} onPress={onPress} press={row.facePress} />
      ),
    title: row.title,
    onTitle: titlePress === undefined ? undefined : () => onPress?.(titlePress),
    record:
      row.record === undefined ? undefined : (
        <>
          <span>{row.record.choice}</span>
          <Avatar person={row.record.by} size={16} />
        </>
      ),
    need: row.need,
    time: row.time,
    body:
      row.body === undefined
        ? undefined
        : {
            tone: row.body.tone,
            head:
              row.body.head === undefined
                ? undefined
                : {
                    avatar: <Avatar person={row.body.head.person} size={24} />,
                    title: row.body.head.title,
                  },
            items: row.body.lines.map((line) => bodyItem(line, onPress)),
          },
    open: row.open,
  };
}

function blockItem(item: ProcessStepView, onPress: ProcessBlockProps["onPress"]): ProcessBlockItem {
  switch (item.kind) {
    case "step":
      return {
        kind: "step",
        id: item.key,
        mark: item.mark,
        title: item.act,
        actor:
          item.actor === undefined
            ? undefined
            : { face: <ActorFace actor={item.actor} />, name: item.actor.name },
        meter: item.meter,
        tag: item.tag,
        figure: item.figure,
        // A step's own presses: Description › and Stop before its time, a site after it.
        trailing: presses(
          item.presses.filter(({ look }) => look === "more" || look === "quiet"),
          onPress,
        ),
        time: item.time,
        end: presses(
          item.presses.filter(({ look }) => look !== "more" && look !== "quiet"),
          onPress,
        ),
        word: item.word,
        rows: item.rows?.map((row) => subRow(row, onPress)),
      };
    case "person": {
      const { opens } = item;
      return {
        kind: "person",
        id: item.key,
        title: item.title,
        avatar: <Avatar person={item.person} size={24} />,
        tone: item.tone,
        cause: item.cause,
        rows: item.rows?.map((row) => subRow(row, onPress)),
        presses: presses(item.presses, onPress),
        quiet: presses(item.quiet ?? [], onPress),
        onOpen: opens === undefined ? undefined : () => onPress?.(opens),
      };
    }
    case "link": {
      const { press } = item;
      return {
        kind: "link",
        id: item.key,
        title: item.title,
        meter: item.meter,
        word: item.word,
        onPress: () => onPress?.(press),
      };
    }
  }
}

/** The steps `processSteps` derives for a block or a line, read again only when what it reads changes. */
function useProcessView(
  process: ProcessInput,
  reader: ProcessReader,
  { said, sheet, standing }: Pick<ProcessBlockProps, "said" | "sheet" | "standing">,
) {
  return useMemo(
    () => processSteps(process, reader, { said, sheet, standing }),
    [process, reader, said, sheet, standing],
  );
}

export function ProcessBlock({
  process,
  reader,
  said,
  sheet,
  standing,
  onPress,
  named = false,
  writing = false,
}: ProcessBlockProps) {
  const view = useProcessView(process, reader, { said, sheet, standing });
  return (
    <Writing value={writing}>
      <ProcessSteps
        current={view.current}
        density="block"
        named={named}
        steps={view.steps.map((item) => blockItem(item, onPress))}
      />
    </Writing>
  );
}

export interface ProcessLineProps {
  readonly process: ProcessInput;
  readonly reader: ProcessReader;
  /** The check under way as the work's card shows it (`changeCard`'s run): its step's words. */
  readonly run?: ChangeCardRun | undefined;
  /** The caller's clock, for a still picture of a run. */
  readonly nowMs?: number | undefined;
  readonly onPress?: ((press: ProcessPress) => void) | undefined;
  /**
   * The reader's presses, the card's own (`ChangeCardExpanded`): they stand on the reader's step
   * in place of the step's, so the sheet offers what the card does; `null`, none.
   */
  readonly yours: ReactNode | null;
  /** A write of the surface's is on its way: its acts wait, drawn disabled. */
  readonly writing?: boolean | undefined;
}

/** The empty ring of a step still to come. */
const RING = "size-6 rounded-full ring-2 ring-foreground/16 ring-inset";

/**
 * A step's mark, which says who acts at the step under way: the reader's face with the amber dot
 * where it waits on them, the Mate's face while it works, the spinner while a check runs. A done
 * step wears the green check, a failed one the failed ink's cross, one still to come an empty ring.
 */
function LineMark({
  mark,
  actor,
  reader,
}: {
  readonly mark: ProcessStepMark;
  readonly actor: ProcessActor | undefined;
  readonly reader: ProcessPerson;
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
      return <span className={RING} />;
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
  reader,
  run,
  nowMs,
  onPress,
  yours,
}: {
  readonly item: ProcessStepView;
  readonly current: boolean;
  readonly reader: ProcessReader;
  readonly run: ChangeCardRun | undefined;
  readonly nowMs: number | undefined;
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
                <span className={cn(LINE_UNDER, "flex flex-wrap items-center gap-2")}>{list}</span>
              )}
            </>
          ) : (
            <span className="col-span-2 col-start-2 row-start-1 flex min-w-0 flex-wrap items-center gap-2">
              {list}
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
  // The check under way says itself once, in the card's own words, clock and bar.
  const running = item.mark === "running" && run !== undefined && item.key === "check";
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={LINE_STEP}
      data-process-mark={item.mark}
    >
      <span className={LINE_MARK}>
        <LineMark actor={item.actor} mark={item.mark} reader={reader.person} />
      </span>
      {running ? (
        <span className="col-span-2 col-start-2 row-start-1 grid min-w-0 gap-2">
          <span className="flex min-w-0 items-start gap-2">
            <Progress
              at={run.at}
              className="min-w-0 flex-1"
              glyph={false}
              identity={run.label}
              label={run.label}
              nowMs={nowMs}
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
          </span>
          {item.meter === undefined &&
          item.figure === undefined &&
          quiet === undefined &&
          item.time === undefined &&
          item.word === undefined ? null : (
            <span className={LINE_END}>
              {item.meter === undefined ? null : (
                <span>{`${String(item.meter.done)}/${String(item.meter.total)}`}</span>
              )}
              {item.figure === undefined ? null : <Text variant="code">{item.figure}</Text>}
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
  nowMs,
  onPress,
  yours,
  writing = false,
}: ProcessLineProps) {
  const view = useProcessView(process, reader, { sheet: true });
  return (
    <Writing value={writing}>
      <ol aria-label="Steps" className="m-0 grid min-w-0 list-none p-0" data-process-line="">
        {view.steps.map((item, index) => (
          <LineStep
            current={index === view.current}
            item={item}
            key={item.key}
            nowMs={nowMs}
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
