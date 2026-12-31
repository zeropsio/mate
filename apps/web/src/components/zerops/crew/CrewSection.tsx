/**
 * A crew on the Crew tab: a group of the page (`PanelGroup`) headed by the crew's name with Edit at
 * its end, over its card: the crew's task first, by its state (`crewTabLine`), then its people, a row
 * each (`CrewPeople`). A crew at rest is the same card with no work in it: where its task will stand
 * is the press that gives it one (`TaskSlot`), and each row says its seat and its model where it will
 * say its piece. So a crew looks like itself whatever it is at, and nobody changes place. What a
 * start waits for, and *Remove crew*'s question, stand whole, wrapping, never cut off.
 *
 * Edit turns the card into its editing state where it stands: Done (and *Remove crew*) at the
 * heading's end in Edit's place, the name a field at the card's top, an empty seat's row after each
 * seat's people, a removal at the end of each row, and the line holding the crew's *Lead asks before
 * building* where it has a lead. *Remove crew* asks on the line. A new crew is this editing state
 * with *Create crew* and Cancel at the heading's end.
 *
 * A crew that waits on the reader ends its line in one ghost press: the needs-you dot, then what
 * waits (`CrewTabNeed`), and a quiet "+N" for the rest. At work it says what its run waits on the
 * reader for, as the run's card does (`crewWaitLine`), in the meter's place, and brings the task's card, where it is answered, into view.
 *
 * Pieces its lead planned with no run on stand under its people, under *Next* with whose each is, and
 * *Start* at its end, or for a viewer who cannot, who starts them (`crewPlannedWords`).
 *
 * What a run its person stopped left begun stands there too, under *Unfinished*, each piece with
 * *Continue* and *Drop it*: nothing else goes on with it.
 *
 * A viewer who may not run it reads its work on the same line and its pieces under it, and why it
 * offers no press under its people (`lock`); at rest, that reason is its line.
 *
 * Every part of the card stands on the page's rows' text edge, 16 px in from the card's.
 *
 * Presentational: every press is a callback, so the host (`CrewSectionHost`) owns the commands.
 */
import type {
  CrewMissingSeat,
  CrewTabLine,
  CrewTabNeed,
} from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import type { CrewLineUpModel, CrewSeatOpen } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import type { CrewRunsOnMarks } from "@t3tools/client-runtime/zerops/crew/crewRunsOn";
import { upNextWork } from "@t3tools/client-runtime/zerops/work/workCard";
import {
  CREW_ROW_VERBS,
  CREW_TASK_WORDS,
  CREW_WORDS,
  crewCreateOff,
  crewDefaultName,
  crewFarWords,
  crewInReviewWords,
  crewRemoveAsk,
  crewSeatRemoveTip,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  PROCESS_PRESS_WORDS,
  WORK_PHASE_WORDS,
  WORK_ENDED_WORD,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { CrewMemberKind, CrewProgress } from "@t3tools/contracts";
import { PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { PanelGroup, PanelRowEnd } from "../../sidePanel/PanelPageParts";
import type { CrewGiving } from "~/zerops/crew/useCrewGiving";
import { TaskSlot } from "./TaskSlot";
import { TurnClock } from "./TurnClock";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Menu, MenuTrigger } from "../../ui/menu";
import { Row } from "../../ui/row";
import { Spinner } from "../../ui/spinner";
import { StopGlyph } from "../../ui/stops";
import { Switch } from "../../ui/switch";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace, PersonAvatar } from "../primitives";
import { FACE_GREY } from "../menuFace";
import { NobodyRing } from "../primitives/PersonAvatar";
import { RunsOnMark } from "./RunsOnMark";
import type { CrewCardPiece } from "~/components/chat/appBar/CrewsCard";
import { PiecesMeter } from "~/components/ask/EndedRunRow";
import type { CrewRunMeter } from "~/components/ask/crewRunCard.logic";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";

/** Why this viewer may not run or change the crew, and the one way out where there is one. */
export interface CrewLockRow {
  readonly words: string;
  readonly icon: ReactNode;
  readonly press: ReactNode;
}

/** The presses and facts the card's line draws, by its kind. */
export interface CrewCardPresses {
  /** A press is on its way: the line's presses wait. */
  readonly busy: boolean;
  /** *Give it a task* (`TaskSlot`). */
  readonly give: CrewGiving;
  /** The task the crew works and how far its pieces are, where its run counts them. */
  readonly work: {
    readonly title: string;
    readonly count: CrewProgress | null;
    /** Its run's one meter, as the menu and its card in the chat draw it; `null` before a plan. */
    readonly meter: CrewRunMeter | null;
    /**
     * What its run waits on the reader for, in the count's place (`crewWaitLine`): its words and how
     * many more wait; `null` while nothing does.
     */
    readonly need: { readonly words: string; readonly more: number } | null;
    /** What its start waits on the Mate for, in words, where the count stands once it runs. */
    readonly waits?: string | null;
    /** Opens the work over the page (`crewRunOpen`); `null` while the crew has no run. */
    readonly onOpen: (() => void) | null;
    /** Brings the task's card into view in its conversation, where what waits is answered. */
    readonly onAnswer: (() => void) | null;
  } | null;
  /**
   * Takes the task up next off: *Put back* on the Board's, *Don't start it* on any other; `null`
   * where the Mate says neither.
   */
  readonly takesOff: {
    readonly label: string;
    readonly name: string;
    readonly press: () => void;
  } | null;
  /** *Ask <Mate> to fix it*, for a copy that could not be made. */
  readonly onFix: () => void;
  /** The press for what waits on the reader: where it is answered. */
  readonly onNeed: (opens: CrewSeatOpen) => void;
  readonly mateName: string;
  readonly onEdit: () => void;
  readonly onDone: () => void;
  readonly onRemoveCrew: () => void;
  readonly onRemove: () => void;
  readonly onKeep: () => void;
  /** Creates the new crew under the name its field holds. */
  readonly onCreate: (name: string) => void;
  /** Create crew was pressed and the crew does not stand yet: its press says so. */
  readonly creating: boolean;
  readonly onCancel: () => void;
  /**
   * The crew's *Lead asks before building* (its home's `leadAsksFirst`, `crewAsksFirst`), off
   * unless the person turns it on, on its line while it is edited or made; not `offered` for a
   * crew nobody leads.
   */
  readonly asksFirst: {
    readonly on: boolean;
    readonly offered: boolean;
    readonly onChange: (on: boolean) => void;
  };
}

/** A piece of its run under way, with the face of the crewmate on it. */
export interface CrewSectionPiece {
  readonly piece: CrewCardPiece;
  /** When its crewmate's turn began, while one runs. */
  readonly since: string | null;
  readonly face: { readonly tint: MateTintId; readonly shape: MateShapeId; readonly name: string };
}

/** A state only a face's corner says: it waits on the reader, or its copy could not be made. */
const CORNER_TONE = { asks: "warning", failed: "danger" } as const;

/**
 * The crew's people, one row each in the order its work flows, the same rows whatever the crew is
 * at: the face as the mark, in the ring everyone at work wears (`WorkRing`), the name, and under it,
 * after the mark of the agent it runs on, the piece in hand or else its seat and its model. At the
 * end, how long its turn runs or why it waits. A row opens its crewmate (`onFace`), and says so.
 *
 * Who reviews while no crewmate does stands last. A seat nobody holds is a row too: while the crew
 * is edited or made each seat ends in one, a press that seats someone, and each crewmate's row ends
 * in its removal.
 */
function CrewPeople({
  lineUp,
  pieces,
  runsOn,
  atWork,
  onFace,
  ghostMenu,
  onRemove,
}: {
  readonly lineUp: CrewLineUpModel;
  readonly pieces: ReadonlyArray<CrewSectionPiece>;
  readonly runsOn: CrewRunsOnMarks;
  /** The crew works its task: whoever neither works nor asks stands back, as in the top bar. */
  readonly atWork: boolean;
  readonly onFace: ((handle: string) => void) | undefined;
  readonly ghostMenu: SeatMenu | undefined;
  readonly onRemove: ((handle: string) => void) | undefined;
}) {
  const onIt = (handle: string) => {
    const theirs = pieces.filter(({ piece }) => piece.handle === handle);
    return theirs.find(({ piece }) => piece.moves) ?? theirs[0];
  };
  const removes = lineUp.editing ? onRemove : undefined;
  return (
    <div className="flex min-w-0 flex-col" data-crew-people="">
      {lineUp.groups.flatMap(({ kind, caption, faces, you, ghost }) => [
        ...faces.map((face) => {
          const on = onIt(face.handle);
          const piece = on?.piece;
          const works = piece?.moves === true || face.corner === "working";
          const agent = runsOn[face.handle];
          const model = agent?.model ?? null;
          const rests = atWork && !works && face.corner === null;
          return (
            <Row
              control={
                removes !== undefined ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          aria-label={crewSeatRemoveTip(face.name)}
                          onClick={() => removes(face.handle)}
                          className="-me-1"
                          size="icon-xs"
                          variant="ghost"
                        />
                      }
                    >
                      <XIcon aria-hidden="true" />
                    </TooltipTrigger>
                    <TooltipPopup>{crewSeatRemoveTip(face.name)}</TooltipPopup>
                  </Tooltip>
                ) : onFace === undefined ? undefined : (
                  <PanelRowEnd does="opens" />
                )
              }
              controlStays
              data-crew-face={face.handle}
              data-crew-piece={piece?.taskId}
              key={face.handle}
              lead={
                <span className={cn("relative flex shrink-0", face.leaving && "opacity-40")}>
                  <span className={cn("flex", rests && FACE_GREY)}>
                    <MateFace
                      ring={works}
                      shape={face.shape}
                      size={32}
                      state={works ? "working" : face.mood}
                      tint={face.tint}
                    />
                  </span>
                  {face.corner === null || face.corner === "working" ? null : (
                    <Dot aria-label={face.tip} corner="top-end" tone={CORNER_TONE[face.corner]} />
                  )}
                </span>
              }
              line={
                <span className="flex min-w-0 items-center gap-1.5">
                  {agent === undefined ? null : <RunsOnMark quiet={rests} runsOn={agent} />}
                  <span className="min-w-0 truncate">
                    {piece?.title ?? (model === null ? caption : `${caption} \u00b7 ${model}`)}
                  </span>
                </span>
              }
              meta={
                piece === undefined ? null : piece.moves ? (
                  on?.since == null ? null : (
                    <Text render={<span />} variant="meta">
                      <TurnClock since={on.since} />
                    </Text>
                  )
                ) : piece.why === null ? null : (
                  <Text render={<span />} variant="meta">
                    {piece.why}
                  </Text>
                )
              }
              {...(onFace === undefined ? {} : { onPress: () => onFace(face.handle) })}
              pressable={onFace !== undefined}
              size="md"
              title={rests ? <span className="text-muted-foreground">{face.name}</span> : face.name}
            />
          );
        }),
        ...(you === null
          ? []
          : [
              <Row
                control={onFace === undefined ? undefined : <PanelRowEnd does="none" />}
                controlStays
                key={`you:${kind}`}
                lead={
                  <span className="relative flex shrink-0">
                    <PersonAvatar name={you.name} picture={you.picture ?? null} size={32} />
                    {you.waits === true ? <Dot corner="top-end" tone="warning" /> : null}
                  </span>
                }
                line={caption}
                size="md"
                title={you.label}
              />,
            ]),
        ...(ghost === null
          ? []
          : [<EmptySeat key={`ghost:${kind}`} kind={kind} label={ghost} menu={ghostMenu} />]),
      ])}
    </div>
  );
}

/** Who may take a seat of this kind, behind its row. */
type SeatMenu = (kind: CrewMemberKind) => ReactNode;

/** A seat nobody holds, as a row: the press that seats someone, as Give it a task is one. */
function EmptySeat({
  kind,
  label,
  menu,
}: {
  readonly kind: CrewMemberKind;
  readonly label: string;
  readonly menu: SeatMenu | undefined;
}) {
  // Where nobody may seat someone, the row says what whoever sits there does.
  if (menu === undefined)
    return (
      <Row
        data-crew-line-up-ghost={kind}
        lead={
          <span aria-hidden="true" className="flex size-8 text-muted-foreground/30">
            <NobodyRing stroke={0.75} />
          </span>
        }
        size="md"
        title={
          <span className="font-normal text-muted-foreground">{CREW_WORDS.seatDoes[kind]}</span>
        }
        titleWraps
      />
    );
  return (
    <Menu>
      <Row
        data-crew-line-up-ghost={kind}
        lead={<PlusIcon aria-hidden="true" className="text-primary" />}
        pressable
        render={<MenuTrigger />}
        size="md"
        title={label}
      />
      {menu(kind)}
    </Menu>
  );
}

const NO_MARKS: CrewRunsOnMarks = {};
const NO_PIECES: ReadonlyArray<CrewSectionPiece> = [];

/** Pieces planned and not started, and what starts them: this viewer's press, or `words` say who. */
export interface CrewPlanned {
  /** Starts the crew on these pieces; `null` where this viewer cannot now, and `words` stand. */
  readonly start: { readonly pending: boolean; readonly onStart: () => void } | null;
  readonly words: string | null;
  readonly pieces: ReadonlyArray<{
    readonly taskId: string;
    readonly title: string;
    readonly face: CrewSectionPiece["face"];
  }>;
}

/**
 * What the crew does next, as the run's card lists it (`CrewPieceList`): under its group's name, each
 * piece led by whose it is, in its own colour while no run has begun. The name's end holds Start.
 */
function CrewPlannedRows({ planned }: { readonly planned: CrewPlanned }) {
  return (
    <div className="flex min-w-0 flex-col pt-1" data-crew-planned="">
      <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 px-2.5">
        <Text className="flex-1" variant="label">
          {CREW_TASK_WORDS.piecesNext}
        </Text>
        {planned.start === null ? (
          <Text variant="remark">{planned.words}</Text>
        ) : (
          <Button
            disabled={planned.start.pending}
            onClick={planned.start.onStart}
            size="sm"
            variant="secondary"
          >
            {CREW_WORDS.startPlanned}
          </Button>
        )}
      </div>
      {planned.pieces.map(({ taskId, title, face }) => (
        <Row
          key={taskId}
          lead={<MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />}
          meta={<span className="leading-5">{face.name}</span>}
          size="md"
          title={<span className="font-normal">{title}</span>}
          titleWraps
        />
      ))}
    </div>
  );
}

/** What a stopped run left begun (`crewLeftPieces`), and what this viewer may do with each piece. */
export interface CrewLeft {
  /** `null` where this viewer may not run the crew. */
  readonly acts: {
    readonly pending: boolean;
    readonly onContinue: (taskId: string) => void;
    readonly onDrop: (taskId: string) => void;
  } | null;
  readonly pieces: CrewPlanned["pieces"];
}

/** What a stopped run left begun, a row a piece as `CrewPlannedRows` draws one, its presses at its end. */
function CrewLeftRows({ left: { acts, pieces } }: { readonly left: CrewLeft }) {
  return (
    <div className="flex min-w-0 flex-col pt-1" data-crew-left="">
      <div className="flex min-h-9 min-w-0 items-center px-2.5">
        <Text variant="label">{CREW_TASK_WORDS.piecesLeft}</Text>
      </div>
      {pieces.map(({ taskId, title, face }) => (
        <Row
          control={
            acts === null ? undefined : (
              <>
                <Button
                  disabled={acts.pending}
                  onClick={() => acts.onDrop(taskId)}
                  size="sm"
                  variant="ghost"
                >
                  {CREW_ROW_VERBS.dropIt}
                </Button>
                <Button
                  disabled={acts.pending}
                  onClick={() => acts.onContinue(taskId)}
                  size="sm"
                  variant="secondary"
                >
                  {CREW_ROW_VERBS.carryOn}
                </Button>
              </>
            )
          }
          key={taskId}
          lead={<MateFace shape={face.shape} size={16} state="idle" tint={face.tint} />}
          line={face.name}
          size="md"
          title={<span className="font-normal">{title}</span>}
          titleWraps
        />
      ))}
    </div>
  );
}

export function CrewSection({
  name,
  line,
  lineUp,
  pieces = [],
  runsOn = NO_MARKS,
  planned = null,
  left = null,
  presses,
  lock,
  removable,
  error,
  onName,
  onFace,
  ghostMenu,
  onRemoveFace,
}: {
  readonly name: string;
  /** `crewTabLine`'s answer. */
  readonly line: CrewTabLine;
  readonly lineUp: CrewLineUpModel;
  /** Its run's pieces under way: with any, its people stand as rows of what each is on. */
  readonly pieces?: ReadonlyArray<CrewSectionPiece>;
  /** What each of its crewmates runs on, by handle. */
  readonly runsOn?: CrewRunsOnMarks;
  /** What its lead planned that waits for its next task; `null` for nothing. */
  readonly planned?: CrewPlanned | null;
  /** What a stopped run of it left begun; `null` for nothing. */
  readonly left?: CrewLeft | null;
  readonly presses: CrewCardPresses;
  /**
   * For a viewer who may not change the crew: why, on the line in place of its presses, or under
   * its people while its work takes the line.
   */
  readonly lock: CrewLockRow | null;
  /**
   * Remove crew beside Edit: whether it may be removed now (`crewRemovable`), else it stands off
   * and says why; `null` where the card offers no removal (a crew not made yet, whose line holds
   * Cancel).
   */
  readonly removable: boolean | null;
  /** The last refusal at the crew, in its words. */
  readonly error: string | null;
  /** The name as its field leaves it. */
  readonly onName: (name: string) => void;
  readonly onFace: ((handle: string) => void) | undefined;
  /** A ghost seat's menu; absent, ghost seats are drawn only. */
  readonly ghostMenu: SeatMenu | undefined;
  readonly onRemoveFace: ((handle: string) => void) | undefined;
}) {
  const named = line.kind === "edit" || line.kind === "create";
  // Only a crew being made has no name yet; one not read yet is not called new.
  const called = name !== "" ? name : named ? CREW_WORDS.unnamed : crewDefaultName(1);
  // While its line asks Remove crew's question, the heading offers nothing else.
  const asking = line.kind === "remove";
  // A viewer who may not run the crew still reads what it does: its work takes the line, and why it
  // offers no press stands under its people.
  const reads = lock !== null && line.kind === "work";
  // The heading's end: Remove crew and Edit; Done while edited; Create crew and Cancel for a new
  // one; nothing for a viewer who may not change it, or while Remove crew asks.
  const action =
    lock !== null || asking ? undefined : line.kind === "edit" ? (
      <Button onClick={presses.onDone} size="sm">
        {WORK_ENDED_WORD}
      </Button>
    ) : line.kind === "create" ? (
      <CreatePresses
        missing={line.missing}
        name={name}
        placesUnread={line.placesUnread}
        presses={presses}
      />
    ) : (
      <span className="flex items-center gap-1">
        {removable === null ? null : <RemovePress presses={presses} removable={removable} />}
        <Button onClick={presses.onEdit} size="sm" variant="ghost">
          {CREW_WORDS.edit}
        </Button>
      </span>
    );
  // What a start waits for, and why a copy failed, stand whole: their line wraps for them. Edited or
  // made, it is the crew's own setting, which stands under the people it is about.
  const own = (
    <div
      className="flex min-h-12 min-w-0 items-center gap-x-3 px-2.5 py-1.5 has-data-[slot=row]:p-0 *:data-[slot=row]:flex-1 has-data-crew-whole:flex-wrap has-data-crew-whole:gap-y-1"
      data-crew-line={line.kind}
    >
      {lock === null || reads ? <Line line={line} presses={presses} /> : <LockLine lock={lock} />}
    </div>
  );
  return (
    <PanelGroup action={action} data-crew-card={line.kind} title={called}>
      <Card size="rows" variant="flat">
        <section aria-label={called} className="flex min-w-0 flex-col">
          {named ? (
            <div className="flex min-w-0 pt-2">
              <CrewNameField name={name} onName={onName} />
            </div>
          ) : null}
          {named ? null : own}
          <CrewPeople
            atWork={line.kind === "work"}
            ghostMenu={ghostMenu}
            lineUp={lineUp}
            onFace={onFace}
            onRemove={onRemoveFace}
            pieces={line.kind === "work" ? pieces : NO_PIECES}
            runsOn={runsOn}
          />
          {named ? own : null}
          {left === null || named || asking || line.kind === "work" ? null : (
            <CrewLeftRows left={left} />
          )}
          {planned === null || named || asking || line.kind === "work" ? null : (
            <CrewPlannedRows planned={planned} />
          )}
          {reads ? (
            <div data-crew-lock="">
              <LockLine lock={lock} />
            </div>
          ) : null}
          {error === null ? null : (
            <Failure cause={error} className="mx-2.5 mb-2.5" role="alert" size="line" />
          )}
        </section>
      </Card>
    </PanelGroup>
  );
}

/** The crew's name as a field, edited in place: it goes in as it is left, Enter or a press away. */
function CrewNameField({
  name,
  onName,
}: {
  readonly name: string;
  readonly onName: (name: string) => void;
}) {
  const [value, setValue] = useState(name);
  const leave = () => {
    if (value.trim() !== "" && value.trim() !== name) onName(value.trim());
  };
  return (
    <span className="-m-px flex min-w-0 flex-1">
      <Input
        aria-label={CREW_WORDS.nameField}
        // A crew just added has no name yet: its field takes the caret.
        autoFocus={name === ""}
        onBlur={leave}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setValue(name);
        }}
        placeholder={CREW_WORDS.namePlaceholder}
        size="name"
        value={value}
      />
    </span>
  );
}

function Line({
  line,
  presses,
}: {
  readonly line: CrewTabLine;
  readonly presses: CrewCardPresses;
}) {
  const { busy } = presses;
  switch (line.kind) {
    case "give":
      return (
        <>
          <TaskSlot busy={busy} give={presses.give} off={line.off !== null} />
          {line.need === null ? null : (
            <span className="flex min-w-0 shrink-0 pe-5">
              <NeedPress need={line.need} onNeed={presses.onNeed} />
            </span>
          )}
        </>
      );
    case "work": {
      const work = presses.work;
      const waits = work?.waits ?? null;
      const onOpen = work?.onOpen ?? null;
      return (
        <div className="@container min-w-0 flex-1">
          <Row
            // What waits on the reader stands where the count stood: the task's card answers it.
            control={
              work?.need != null ? (
                <WorkNeedPress need={work.need} onOpen={work.onAnswer} />
              ) : onOpen === null ? undefined : (
                <PanelRowEnd does="opens" />
              )
            }
            controlStays
            data-crew-task=""
            lead={<StopGlyph label={WORK_PHASE_WORDS[1]} stop={1} />}
            // What its start waits on the Mate for, whole: nothing of it is the reader's to press.
            line={waits}
            lineWraps
            meta={
              work?.need != null || waits !== null ? null : work?.meter != null ? (
                // How far its pieces are, in the one meter its card draws.
                <PiecesMeter meter={work.meter} />
              ) : work?.count == null ? null : (
                [crewFarWords(work.count), crewInReviewWords(work.count)]
                  .filter((words) => words !== null)
                  .join(" · ")
              )
            }
            {...(onOpen === null ? {} : { onPress: onOpen })}
            pressable={onOpen !== null}
            size="md"
            title={work?.title ?? ""}
            titleWraps={waits !== null}
          />
        </div>
      );
    }
    case "up-next": {
      // Drawn as every Up next is (`upNextWork`): the chat's folded row and the Board's.
      const upNext = upNextWork(line.task ?? "", null);
      return (
        <Row
          control={
            presses.takesOff === null && line.need === null ? undefined : (
              <>
                {presses.takesOff === null ? null : (
                  <Button
                    aria-label={presses.takesOff.name}
                    className={line.need === null ? "-me-2.5" : undefined}
                    disabled={busy}
                    onClick={presses.takesOff.press}
                    size="sm"
                    variant="ghost"
                  >
                    {presses.takesOff.label}
                  </Button>
                )}
                <NeedPress need={line.need} onNeed={presses.onNeed} pushed={false} />
              </>
            )
          }
          controlStays
          lead={<StopGlyph label={upNext.stopName} standing="ahead" stop={upNext.stop} />}
          meta={upNext.word}
          size="md"
          title={upNext.title}
        />
      );
    }
    case "setup":
      return (
        <Row
          control={
            line.need === null ? undefined : (
              <NeedPress need={line.need} onNeed={presses.onNeed} pushed={false} />
            )
          }
          controlStays
          lead={<Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />}
          size="md"
          title={<Text variant="description">{CREW_WORDS.settingUp}</Text>}
        />
      );
    case "setup-failed": {
      const fix = PROCESS_PRESS_WORDS.askToFix(presses.mateName);
      return (
        <Row
          control={
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button disabled={busy} onClick={presses.onFix} size="sm" variant="secondary" />
                  }
                >
                  {fix.label}
                </TooltipTrigger>
                <TooltipPopup>{fix.tip}</TooltipPopup>
              </Tooltip>
              <NeedPress need={line.need} onNeed={presses.onNeed} pushed={false} />
            </>
          }
          lead={<Dot size="md" tone="danger" />}
          size="md"
          title={line.said}
          titleWraps
        />
      );
    }
    // Its presses stand at the heading's end: its line holds what the crew does.
    case "edit":
    case "create":
      return <AsksFirstSwitch presses={presses} />;
    case "remove":
      return (
        <>
          {/* What it would lose is never cut off: the question wraps beside its presses. */}
          <span className="min-w-0 flex-1 text-body text-foreground">
            {crewRemoveAsk(line.leaving, line.drops)}
          </span>
          <Button disabled={busy} onClick={presses.onRemove} size="sm" variant="destructive">
            {CREW_WORDS.remove}
          </Button>
          <Button disabled={busy} onClick={presses.onKeep} size="sm" variant="ghost">
            {CREW_WORDS.keepIt}
          </Button>
        </>
      );
  }
}

/** A new crew's presses at its heading's end: Create crew, and Cancel. */
function CreatePresses({
  missing,
  name,
  placesUnread,
  presses,
}: {
  readonly missing: ReadonlyArray<CrewMissingSeat>;
  readonly name: string;
  readonly placesUnread: boolean;
  readonly presses: CrewCardPresses;
}) {
  const live = missing.length === 0;
  const { creating } = presses;
  const create = (
    <Button
      aria-busy={creating}
      disabled={!live || placesUnread || presses.busy || creating}
      onClick={() => presses.onCreate(name)}
      size="sm"
    >
      {creating ? (
        <>
          <Spinner aria-hidden="true" role="presentation" />
          {CREW_WORDS.creating}
        </>
      ) : (
        CREW_WORDS.create
      )}
    </Button>
  );
  return (
    <span className="flex shrink-0 items-center gap-2">
      {!live ? (
        <Off tip={crewCreateOff(missing)}>{create}</Off>
      ) : (
        <Tooltip>
          <TooltipTrigger render={create} />
          <TooltipPopup>{CREW_WORDS.createTip}</TooltipPopup>
        </Tooltip>
      )}
      <Button
        disabled={presses.busy || creating}
        onClick={presses.onCancel}
        size="sm"
        variant="ghost"
      >
        {CREW_WORDS.cancel}
      </Button>
    </span>
  );
}

/**
 * The crew's *Lead asks before building*, at its line's start, showing the crew's setting; held for
 * a crew nobody leads, where it keeps its place and value and says why.
 */
function AsksFirstSwitch({ presses }: { readonly presses: CrewCardPresses }) {
  const { asksFirst } = presses;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <label
            className={cn(
              "inline-flex min-w-0 items-center gap-3 text-line",
              asksFirst.offered ? "cursor-pointer text-foreground" : "text-muted-foreground",
            )}
            data-crew-asks-first=""
          />
        }
      >
        {/* In the column the people's marks take, its words on their names' edge. */}
        <span className="flex w-8 shrink-0 justify-center">
          <Switch
            checked={asksFirst.on}
            disabled={!asksFirst.offered || presses.busy}
            onCheckedChange={asksFirst.onChange}
          />
        </span>
        <span className="min-w-0 truncate">{CREW_WORDS.asksFirst}</span>
      </TooltipTrigger>
      <TooltipPopup>
        {asksFirst.offered ? CREW_WORDS.asksFirstTip : CREW_WORDS.asksFirstOff}
      </TooltipPopup>
    </Tooltip>
  );
}

/** What waits, as a press says it: the needs-you dot, the first need's words, "+N" for the rest. */
function NeedWords({ need }: { readonly need: { readonly words: string; readonly more: number } }) {
  return (
    <>
      <Dot tone="warning" />
      <span className="min-w-0 truncate">{need.words}</span>
      {need.more === 0 ? null : (
        <span className="shrink-0 text-muted-foreground tabular-nums">{`+${String(need.more)}`}</span>
      )}
    </>
  );
}

/**
 * What waits on the reader, at the line's end: the needs-you dot, the first need's words in the
 * press's own ink, and a quiet "+N" for the rest. It opens where the need is answered.
 */
export function NeedPress({
  need,
  onNeed,
  pushed = true,
}: {
  readonly need: CrewTabNeed | null;
  readonly onNeed: (opens: CrewSeatOpen) => void;
  /** It takes the line's free room before it, to stand at the end. */
  readonly pushed?: boolean;
}) {
  if (need === null) return null;
  return (
    <Button
      className={cn("-me-2.5 min-w-0 shrink", pushed && "ms-auto")}
      data-crew-need=""
      onClick={() => onNeed(need.opens)}
      size="sm"
      variant="ghost"
    >
      <NeedWords need={need} />
    </Button>
  );
}

/**
 * What of a crew's run waits on the reader while it works, at the line's end: the task's press,
 * bringing its card into view where the need is answered; words alone where it has none to show.
 */
function WorkNeedPress({
  need,
  onOpen,
}: {
  readonly need: { readonly words: string; readonly more: number };
  readonly onOpen: (() => void) | null;
}) {
  if (onOpen === null)
    return (
      <Text
        className="ms-auto flex min-w-0 items-center gap-1.5"
        render={<span />}
        variant="remark"
      >
        <NeedWords need={need} />
      </Text>
    );
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className="-me-2.5 ms-auto min-w-0 shrink"
            data-crew-need=""
            onClick={onOpen}
            size="sm"
            variant="ghost"
          />
        }
      >
        <NeedWords need={need} />
      </TooltipTrigger>
      <TooltipPopup>{CREW_TASK_WORDS.showCard}</TooltipPopup>
    </Tooltip>
  );
}

/** Remove crew, always there: it asks first, on the card's line, or says why it is off. */
function RemovePress({
  presses,
  removable,
}: {
  readonly presses: CrewCardPresses;
  readonly removable: boolean;
}) {
  return (
    <Off tip={removable ? CREW_WORDS.removeCrew : CREW_WORDS.removeCrewOff}>
      <Button
        aria-label={CREW_WORDS.removeCrew}
        disabled={presses.busy || !removable}
        onClick={presses.onRemoveCrew}
        size="icon-sm"
        variant="ghost"
      >
        <Trash2Icon aria-hidden="true" />
      </Button>
    </Off>
  );
}

/** A press that may be off, with the tooltip that says why: its holder takes the pointer. */
function Off({ tip, children }: { readonly tip: string; readonly children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

/** Why the viewer may not change the crew, on the card's line, with the one way out at its end. */
function LockLine({ lock }: { readonly lock: CrewLockRow }) {
  return (
    <Row
      control={lock.press ?? undefined}
      controlStays
      lead={lock.icon}
      size="md"
      // Why nothing here is a press is said whole: narrow, it wraps.
      title={<span className="font-normal text-muted-foreground">{lock.words}</span>}
      titleWraps
    />
  );
}
