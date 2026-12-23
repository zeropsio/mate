/**
 * A crew on the Crew tab: a group of the page (`PanelGroup`) headed by the crew's name with Edit at
 * its end, over its card: one line by the crew's state (`crewTabLine`), what it works on now with
 * its meter; then who does what now, a row each; then its people by role (`CrewLineUp`). Every
 * state keeps one line, so the card keeps its height and nothing under it moves, but *Remove
 * crew*'s question: what it would lose is said in full, wrapping, never cut off.
 *
 * Edit turns the card into its editing state where it stands: Done (and *Remove crew*) at the
 * heading's end in Edit's place, the name a field at the card's top, a ghost seat after each seat
 * group's faces, a remove mark on each face, and the line holding the crew's *Lead asks before
 * building* where it has a lead. *Remove crew* asks on the line. A new crew is this editing state
 * with *Create crew* and Cancel at the heading's end.
 *
 * A crew that waits on the reader ends its line in one ghost press: the needs-you dot, then what
 * waits (`CrewTabNeed`), and a quiet "+N" for the rest. At work it says what its run waits on the
 * reader for, as the run's card does (`crewWaitLine`), in the meter's place, and does what its
 * task's press does: brings the task's card, where it is answered, into view.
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
import { upNextWork } from "@t3tools/client-runtime/zerops/work/workCard";
import {
  CREW_TASK_WORDS,
  CREW_WORDS,
  crewCreateOff,
  crewDefaultName,
  crewRemoveAsk,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  PROCESS_PRESS_WORDS,
  WORK_PHASE_WORDS,
  WORK_ENDED_WORD,
} from "@t3tools/client-runtime/zerops/phaseWords";
import type { CrewMemberKind } from "@t3tools/contracts";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { PanelGroup, PanelRowEnd } from "../../sidePanel/PanelPageParts";
import { TurnClock } from "./TurnClock";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Dot } from "../../ui/dot";
import { Failure } from "../../ui/failure";
import { Input } from "../../ui/input";
import { Row } from "../../ui/row";
import { Popover, PopoverPopup, PopoverTrigger } from "../../ui/popover";
import { Spinner } from "../../ui/spinner";
import { StopGlyph } from "../../ui/stops";
import { Switch } from "../../ui/switch";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { TAKEN_TASK_PRESSES } from "../projectAutomation/taskBoard.logic";
import { CrewLineUp, MateFace, PersonAvatar } from "../primitives";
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

/** A Board task the crew may be given. */
interface CrewGiveTask {
  readonly id: string;
  readonly title: string;
}

/** The presses and facts the card's line draws, by its kind. */
export interface CrewCardPresses {
  /** A press is on its way: the line's presses wait. */
  readonly busy: boolean;
  /** *Give it a task*: the Board's tasks, and that a Give is on its way. */
  readonly give: {
    readonly tasks: ReadonlyArray<CrewGiveTask>;
    readonly giving: boolean;
    readonly onGive: (taskId: string) => void;
    /**
     * The Board's New task, written for this crew and given it once put; `null` where none may be
     * put (`CrewGive.newTaskMate`).
     */
    readonly onNewTask: (() => void) | null;
    /**
     * Why a start would be refused now, in the Mate's words (`snapshot.landing`), with the ask to
     * the Mate that clears it; `null` while a task may be given.
     */
    readonly held: {
      readonly words: string;
      readonly ask: string;
      readonly onAsk: () => void;
    } | null;
  };
  /** The task the crew works and how far its pieces are, where its run counts them. */
  readonly work: {
    readonly title: string;
    readonly count: { readonly done: number; readonly total: number } | null;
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
  /** Put back on the task up next; `null` where it names no Board task to put back. */
  readonly onPutBack: (() => void) | null;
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

/**
 * The crew at work, one row a crewmate, in the order its work flows: the face as the mark, in the
 * ring everyone at work wears (`WorkRing`), the name, what they are on or, with nothing in hand, their seat, and at the end how long their turn
 * runs or why it waits. A row opens its crewmate (`onFace`), and says so. Who reviews while no
 * crewmate does stands last, as words.
 */
function CrewAtWork({
  lineUp,
  pieces,
  onFace,
}: {
  readonly lineUp: CrewLineUpModel;
  readonly pieces: ReadonlyArray<CrewSectionPiece>;
  readonly onFace: ((handle: string) => void) | undefined;
}) {
  const onIt = (handle: string) => {
    const theirs = pieces.filter(({ piece }) => piece.handle === handle);
    return theirs.find(({ piece }) => piece.moves) ?? theirs[0];
  };
  return (
    <div className="flex min-w-0 flex-col" data-crew-pieces="">
      {lineUp.groups.flatMap(({ kind, caption, faces, you }) => [
        ...faces.map((face) => {
          const on = onIt(face.handle);
          const piece = on?.piece;
          const row = {
            "data-crew-piece": piece?.taskId,
            lead: (
              <span className="relative flex shrink-0">
                <MateFace
                  ring={piece?.moves === true}
                  shape={face.shape}
                  size={32}
                  state={piece?.moves === true ? "working" : face.mood}
                  tint={face.tint}
                />
              </span>
            ),
            line: piece?.title ?? caption,
            meta:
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
              ),
            size: "md",
            title: face.name,
          } as const;
          return onFace === undefined ? (
            <Row {...row} key={face.handle} />
          ) : (
            <Row
              {...row}
              control={<PanelRowEnd does="opens" />}
              controlStays
              key={face.handle}
              pressable
              render={<button onClick={() => onFace(face.handle)} type="button" />}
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
                lead={<PersonAvatar name={you.name} picture={you.picture ?? null} size={32} />}
                line={caption}
                size="md"
                title={you.label}
              />,
            ]),
      ])}
    </div>
  );
}

export function CrewSection({
  name,
  line,
  lineUp,
  pieces = [],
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
  readonly presses: CrewCardPresses;
  /**
   * For a viewer who may not change the crew: why, on the line in place of its presses, or under
   * its people while its work takes the line.
   */
  readonly lock: CrewLockRow | null;
  /**
   * Remove crew beside Done while the crew is edited: whether it may be removed now
   * (`crewRemovable`); `null` where the card offers no removal (a crew not made yet, whose line
   * holds Cancel).
   */
  readonly removable: boolean | null;
  /** The last refusal at the crew, in its words. */
  readonly error: string | null;
  /** The name as its field leaves it. */
  readonly onName: (name: string) => void;
  readonly onFace: ((handle: string) => void) | undefined;
  /** A ghost seat's menu; absent, ghost seats are drawn only. */
  readonly ghostMenu: ((kind: CrewMemberKind) => ReactNode) | undefined;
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
  // The heading's end: Edit at rest; Done, and Remove crew, while edited; Create crew and Cancel
  // for a new one; nothing for a viewer who may not change it, or while Remove crew asks.
  const action =
    lock !== null || asking ? undefined : line.kind === "edit" ? (
      <span className="flex items-center gap-2">
        {/* Remove crew asks first, on the card's line. While the crew holds a task the line says why
            it cannot go, in the press's place. */}
        {removable === true ? (
          <Button disabled={presses.busy} onClick={presses.onRemoveCrew} size="sm" variant="ghost">
            {CREW_WORDS.removeCrew}
          </Button>
        ) : null}
        <Button onClick={presses.onDone} size="sm">
          {WORK_ENDED_WORD}
        </Button>
      </span>
    ) : line.kind === "create" ? (
      <CreatePresses
        missing={line.missing}
        name={name}
        placesUnread={line.placesUnread}
        presses={presses}
      />
    ) : (
      <Button onClick={presses.onEdit} size="sm" variant="ghost">
        {CREW_WORDS.edit}
      </Button>
    );
  return (
    <PanelGroup action={action} data-crew-card={line.kind} title={called}>
      <Card size="rows" variant="flat">
        <section aria-label={called} className="flex min-w-0 flex-col">
          {named ? (
            <div className="flex min-w-0 px-2.5 pt-2">
              <CrewNameField name={name} onName={onName} />
            </div>
          ) : null}
          {/* What a start waits for, and why a copy failed, stand whole: their line wraps for them. */}
          <div
            className="flex min-h-10 min-w-0 items-center gap-2 px-2.5 py-1.5 has-data-crew-whole:flex-wrap has-data-crew-whole:gap-y-1"
            data-crew-line={line.kind}
          >
            {lock === null || reads ? (
              <Line line={line} presses={presses} />
            ) : (
              <LockLine lock={lock} />
            )}
            {line.kind === "edit" && lock === null && removable === false ? (
              <Text
                className="basis-full"
                data-crew-whole=""
                render={<span />}
                variant="description"
              >
                {CREW_WORDS.removeCrewOff}
              </Text>
            ) : null}
          </div>
          {line.kind === "work" && pieces.length > 0 ? (
            <CrewAtWork lineUp={lineUp} onFace={onFace} pieces={pieces} />
          ) : (
            <div className="px-2.5 pt-3 pb-2.5">
              <CrewLineUp
                ghostMenu={ghostMenu}
                lineUp={lineUp}
                onFace={onFace}
                onRemove={onRemoveFace}
              />
            </div>
          )}
          {reads ? (
            <div className="flex min-w-0 items-center gap-2 px-2.5 pb-2.5" data-crew-lock="">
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
    <span className="-my-px -ms-3 flex min-w-0 flex-1">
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
          <GivePress off={line.off !== null} presses={presses} />
          <NeedPress need={line.need} onNeed={presses.onNeed} />
        </>
      );
    case "work": {
      const work = presses.work;
      const lead = (
        <>
          <StopGlyph label={WORK_PHASE_WORDS[1]} stop={1} />
          <span className={cn("min-w-0", work?.waits == null && "truncate")}>
            {work?.title ?? ""}
          </span>
        </>
      );
      return (
        <>
          {work?.onOpen == null ? (
            <Text className="flex min-w-0 items-center gap-1.5" render={<span />} variant="heading">
              {lead}
            </Text>
          ) : (
            // The task is a press wherever its card can be shown, and says so.
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    className={cn(
                      "-ms-2.5 min-w-0 shrink",
                      // A task that waits says so under its name: both stand whole.
                      work.waits != null && "h-auto min-h-7 text-start whitespace-normal",
                    )}
                    data-crew-task=""
                    onClick={work.onOpen}
                    size="sm"
                    variant="ghost"
                  />
                }
              >
                {lead}
              </TooltipTrigger>
              <TooltipPopup>{CREW_TASK_WORDS.showCard}</TooltipPopup>
            </Tooltip>
          )}
          {work?.need != null ? (
            // What waits on the reader, where the count stood: the task's card answers it.
            <WorkNeedPress need={work.need} onOpen={work.onAnswer} />
          ) : work?.waits != null ? (
            // What its start waits on the Mate for, whole under the task's name: nothing of it is
            // the reader's to press.
            <Text
              className="basis-full ps-5.5"
              data-crew-whole=""
              render={<span />}
              variant="remark"
            >
              {work.waits}
            </Text>
          ) : work?.meter != null ? (
            // Its pieces done of planned, in the one meter the menu and its card draw.
            <span className="ms-auto">
              <PiecesMeter
                meter={work.meter}
                words={`${String(work.meter.done)} of ${String(work.meter.total)}`}
              />
            </span>
          ) : work?.count == null ? null : (
            <Text className="ms-auto shrink-0 tabular-nums" render={<span />} variant="meta">
              {`${String(work.count.done)} of ${String(work.count.total)}`}
            </Text>
          )}
        </>
      );
    }
    case "up-next": {
      // Drawn as every Up next is (`upNextWork`): the chat's folded row and the Board's.
      const upNext = upNextWork(line.task ?? "", null);
      return (
        <>
          <span className="flex min-w-0 items-center gap-1.5">
            <StopGlyph label={upNext.stopName} stop={upNext.stop} tone="own" />
            <Text render={<span />} truncate variant="heading">
              {upNext.title}
            </Text>
          </span>
          <Text className="ms-auto shrink-0" render={<span />} variant="description">
            {upNext.word}
          </Text>
          {presses.onPutBack === null ? null : (
            <Button
              aria-label={TAKEN_TASK_PRESSES.releaseName}
              className={line.need === null ? "-me-2.5" : undefined}
              disabled={busy}
              onClick={presses.onPutBack}
              size="sm"
              variant="ghost"
            >
              {TAKEN_TASK_PRESSES.release}
            </Button>
          )}
          {/* "Up next" already stands at the line's end: the press follows it. */}
          <NeedPress need={line.need} onNeed={presses.onNeed} pushed={false} />
        </>
      );
    }
    case "setup":
      return (
        <>
          <Spinner aria-hidden="true" role="presentation" size="sm" tone="busy" />
          <Text render={<span />} variant="description">
            {CREW_WORDS.settingUp}
          </Text>
          <NeedPress need={line.need} onNeed={presses.onNeed} />
        </>
      );
    case "setup-failed": {
      const fix = PROCESS_PRESS_WORDS.askToFix(presses.mateName);
      return (
        <>
          <Text className="min-w-0" data-crew-whole="" render={<span />} variant="description">
            {line.said}
          </Text>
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
          <NeedPress need={line.need} onNeed={presses.onNeed} />
        </>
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
              "inline-flex min-w-0 items-center gap-2 text-line",
              asksFirst.offered ? "cursor-pointer text-foreground" : "text-muted-foreground",
            )}
            data-crew-asks-first=""
          />
        }
      >
        <Switch
          checked={asksFirst.on}
          disabled={!asksFirst.offered || presses.busy}
          onCheckedChange={asksFirst.onChange}
        />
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

/** A press that cannot be pressed, with the tooltip that says why: its holder takes the pointer. */
function Off({ tip, children }: { readonly tip: string; readonly children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="inline-flex" />}>{children}</TooltipTrigger>
      <TooltipPopup>{tip}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * *Give it a task* and its popover under it: what each task may use, then the Board's untaken
 * tasks as plain titles; picking one gives it. Under them *New task…* writes one in the Board's
 * own dialog, given to the crew once it is on the Board.
 */
function GivePress({ off, presses }: { readonly off: boolean; readonly presses: CrewCardPresses }) {
  const [open, setOpen] = useState(false);
  const { give, busy } = presses;
  const press = (
    <Button aria-busy={give.giving} disabled={off || busy} size="sm" variant="secondary">
      {CREW_WORDS.give}
      {give.giving ? (
        <Spinner aria-hidden="true" role="presentation" />
      ) : (
        <ChevronDownIcon aria-hidden="true" />
      )}
    </Button>
  );
  if (off) return <Off tip={CREW_WORDS.giveOff}>{press}</Off>;
  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger render={press} />
      <PopoverPopup align="start" padding="none" width="lg">
        <div className="flex flex-col gap-4 px-1.5 pt-3 pb-2" data-crew-give="">
          {/* A start the Mate would refuse says why first, in full, with the ask that clears it. */}
          {give.held === null ? null : (
            <div className="flex flex-col items-start gap-2 px-2">
              <Text render={<p />} variant="description">
                {give.held.words}
              </Text>
              <Button
                onClick={() => {
                  setOpen(false);
                  give.held?.onAsk();
                }}
                size="sm"
                variant="secondary"
              >
                {give.held.ask}
              </Button>
            </div>
          )}
          <div className="flex flex-col gap-2">
            {/* Backlog heads only the tasks it holds: with none, the line stands alone. */}
            {give.tasks.length === 0 ? null : (
              <Text className="px-2" variant="label">
                {WORK_PHASE_WORDS[0]}
              </Text>
            )}
            {give.tasks.length === 0 ? (
              <Text className="px-2" variant="description">
                {CREW_WORDS.giveNone}
              </Text>
            ) : (
              <div className="flex flex-col">
                {give.tasks.map((task) => (
                  <Button
                    className="group/task flex w-full"
                    disabled={give.held !== null}
                    key={task.id}
                    onClick={() => {
                      setOpen(false);
                      give.onGive(task.id);
                    }}
                    variant="bare"
                  >
                    <span className="flex min-h-7 w-full min-w-0 items-center rounded-control px-2 text-body text-foreground transition-colors duration-150 ease-out group-hover/task:bg-item-hover">
                      <span className="min-w-0 truncate">{task.title}</span>
                    </span>
                  </Button>
                ))}
              </div>
            )}
            {/* A task not on the Board yet is written here, in the Board's own dialog. */}
            {give.onNewTask === null ? null : (
              <div className="flex">
                <Button
                  disabled={give.held !== null}
                  onClick={() => {
                    setOpen(false);
                    give.onNewTask?.();
                  }}
                  size="sm"
                  variant="ghost"
                >
                  <PlusIcon aria-hidden="true" />
                  {CREW_WORDS.newTask}
                </Button>
              </div>
            )}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

/** Why the viewer may not change the crew, on the card's line, with the one way out at its end. */
function LockLine({ lock }: { readonly lock: CrewLockRow }) {
  return (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-line text-foreground/85 [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
        {lock.icon}
        {/* Why nothing here is a press is said whole: narrow, it wraps. */}
        <span className="min-w-0">{lock.words}</span>
      </span>
      {lock.press === null ? null : <span className="ms-auto shrink-0">{lock.press}</span>}
    </>
  );
}
