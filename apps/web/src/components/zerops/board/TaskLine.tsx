/**
 * A Board task's life drawn (`taskLife`), on its card in a conversation and its opened panel's
 * head: who put it, then its line of the Board's lanes (`Stops`) with where it stands in a few
 * words and the one fact under them on demand, then its crew's count as a short meter. Its lead is
 * who holds it (`HolderMark`): the face of the Mate that has it, in the mood the reader's menu
 * draws that Mate in (a neutral face where the menu does not list it), else nobody's seat. Every
 * mark names itself on hover.
 */
import type { MateMarkState } from "@t3tools/shared/brand";
import { useAtomValue } from "@effect/atom-react";
import type { CrewOnTask } from "@t3tools/client-runtime/zerops/crew/crews";
import { crewFarWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { Atom } from "effect/reactivity";
import {
  BlocksIcon,
  CalendarClockIcon,
  HashIcon,
  MessagesSquareIcon,
  SquareKanbanIcon,
  WebhookIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { draftMark, type DraftMark } from "@t3tools/client-runtime/data/projections/work";
import { matesStopped } from "@t3tools/client-runtime/data/projections/mate";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { showsWorkNumber, WORK_PHASE_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import { cn } from "~/lib/utils";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { usePersonFace } from "~/zerops/useZeropsMateOwners";

import { GitHubIcon } from "../../Icons";
import { Meter } from "../../ui/meter";
import { numberInk, StopGlyph, Stops } from "../../ui/stops";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace, PersonAvatar } from "../primitives";
import type { BoardOrigin, BoardRow, RowLead } from "../projectAutomation/taskBoard.logic";
import { rowLead } from "../projectAutomation/taskBoard.logic";
import { TaskGlyph } from "./TaskGlyph";
import {
  holderWords,
  taskLabel,
  taskLife,
  type TaskLife,
  type TaskLifeInput,
  type TaskOutcome,
  type TaskProposal,
} from "./taskLife.logic";

const NO_ACTIVITY = Atom.make<ZeropsAgentActivity | undefined>(undefined);
const NO_MARK = Atom.make<DraftMark | undefined>(undefined);
const NONE_STOPPED = Atom.make<Readonly<Record<string, true>>>({});

/**
 * The Mate that has a task, as the reader's menu draws it: its face's state and what that says of
 * its work (`TaskLifeInput.mood`); a Mate the menu does not list (`face` absent) is at rest and
 * says nothing beyond the Board.
 */
export function useHolderMood(
  projectId: string | null,
  face: BoardFace | undefined,
): { readonly state: MateMarkState; readonly mood: TaskLifeInput["mood"] } {
  const listed = projectId !== null && face !== undefined;
  // Its face alone: a Mate's every live step changes its activity, never what the task draws.
  const state = useAtomValue(
    listed ? mateActivityAtom(projectId) : NO_ACTIVITY,
    (activity): MateMarkState =>
      activity === undefined || activity.remembered === true ? "idle" : activity.face,
  );
  if (!listed) return { state: "idle", mood: null };
  return {
    state,
    mood: state === "working" ? "working" : state === "needs" ? "needs" : "idle",
  };
}

/** Who put it, in the words its mark names it by on hover. */
function putWords(putBy: TaskPutBy): string {
  switch (putBy.kind) {
    case "mate":
      return `Proposed by ${putBy.face.name}`;
    case "origin":
      // In the chat it was put from, that chat goes unsaid.
      return putBy.here === true && putBy.origin.kind === "conversation"
        ? putBy.origin.words
        : putBy.origin.full;
  }
}

/**
 * Who put a task: the Mate that proposes it, or where the Board says it came from — `here`, on its
 * card in a conversation, which is the chat it was put from.
 */
export type TaskPutBy =
  | { readonly kind: "mate"; readonly face: BoardFace }
  | { readonly kind: "origin"; readonly origin: BoardOrigin; readonly here?: true };

/** The mark of a source with no person behind it: its own logo or kind. */
function SourceMark({ kind }: { readonly kind: BoardOrigin["kind"] }) {
  const className = "size-4 text-muted-foreground";
  switch (kind) {
    case "github-issue":
      return <GitHubIcon aria-hidden="true" className={className} />;
    case "slack-thread":
      return <HashIcon aria-hidden="true" className={className} />;
    case "discord-thread":
      return <MessagesSquareIcon aria-hidden="true" className={className} />;
    case "webhook":
      return <WebhookIcon aria-hidden="true" className={className} />;
    case "schedule":
      return <CalendarClockIcon aria-hidden="true" className={className} />;
    case "assistant":
      return <BlocksIcon aria-hidden="true" className={className} />;
    default:
      return <SquareKanbanIcon aria-hidden="true" className={className} />;
  }
}

/**
 * A person's face, by their user id: as the member list names them, else by the name the Board
 * says (its letter); nobody's seat while neither names them.
 */
export function BoardPersonMark({
  userId,
  named,
}: {
  readonly userId: string | null;
  readonly named: string | null;
}) {
  const person = usePersonFace(userId);
  if (person !== null)
    return <PersonAvatar name={person.name} picture={person.picture} size={16} />;
  return named === null || named === "you" || named === "someone" ? (
    <PersonAvatar nobody size={16} />
  ) : (
    <PersonAvatar name={named} size={16} />
  );
}

/** Who put it, as a 16 px mark: a face, an avatar, a source's logo; its words are its caller's. */
export function PutMark({ putBy }: { readonly putBy: TaskPutBy }) {
  return putBy.kind === "mate" ? (
    <MateFace shape={putBy.face.shape} size={16} state="idle" tint={putBy.face.tint} />
  ) : putBy.origin.putter !== null ? (
    <BoardPersonMark named={putBy.origin.putBy} userId={putBy.origin.putter} />
  ) : (
    <SourceMark kind={putBy.origin.kind} />
  );
}

/** Who put it, as a 16 px mark at the start of its line, named on hover. */
function PutByMark({ putBy }: { readonly putBy: TaskPutBy }) {
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={putWords(putBy)}
        render={<span className="flex size-4 shrink-0" role="img" />}
      >
        <PutMark putBy={putBy} />
      </TooltipTrigger>
      <TooltipPopup>{putWords(putBy)}</TooltipPopup>
    </Tooltip>
  );
}

/** A crew's count of pieces as a short meter with its figures; its words on hover. */
export function CrewMeter({ life }: { readonly life: Pick<TaskLife, "crew" | "yours"> }) {
  const { crew } = life;
  if (crew === null) return null;
  const said = `Its crew has added ${String(crew.done)} of ${String(crew.total)} pieces`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span className="flex shrink-0 items-center gap-1.5" data-task-crew="" />}
      >
        {/* On a phone its figures alone: the words beside it keep their room. */}
        <span className="flex w-12 max-sm:hidden">
          <Meter
            label={said}
            tone={life.yours ? "warning" : "primary"}
            value={crew.done / crew.total}
          />
        </span>
        <Text render={<span />} variant="meta">
          {crewFarWords(crew)}
        </Text>
      </TooltipTrigger>
      <TooltipPopup>{said}</TooltipPopup>
    </Tooltip>
  );
}

/** Its life on one line: who put it, its stops, where it stands in words, its crew's count. */
export function TaskLine({
  life,
  putBy,
}: {
  readonly life: TaskLife;
  readonly putBy: TaskPutBy | null;
}) {
  if (life.outcome !== null) return <TaskOutcomeLine outcome={life.outcome} />;
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2.5" data-task-life={life.words}>
      <Stops
        at={life.at}
        fact={life.fact}
        lead={putBy === null ? undefined : <PutByMark putBy={putBy} />}
        pulse={life.pulse}
        stops={life.stops.map((stop) => stop.name)}
        strong={life.yours}
        tone={life.tone}
        words={life.standing ?? life.words}
      />
      <CrewMeter life={life} />
      <WhyStuck life={life} />
    </span>
  );
}

/** Why a task will not go on by itself, whole, under its line. */
function WhyStuck({ life }: { readonly life: Pick<TaskLife, "stuck" | "reason" | "tone"> }) {
  if (!life.stuck || life.reason === null) return null;
  return (
    <span
      className={cn(
        "min-w-0 basis-full wrap-anywhere text-line",
        life.tone === "danger" ? "text-status-failed-text" : "text-muted-foreground",
      )}
    >
      {life.reason}
    </span>
  );
}

/**
 * Who put a task, as the head of a task taken into a conversation says it: the change's card there
 * says where its work stands, so the head names only what it alone knows. Its outcome once it ended.
 */
export function TaskPutLine({
  outcome,
  putBy,
}: {
  readonly outcome: TaskOutcome | null;
  readonly putBy: TaskPutBy;
}) {
  if (outcome !== null) return <TaskOutcomeLine outcome={outcome} />;
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden="true" className="flex size-4 shrink-0">
        <PutMark putBy={putBy} />
      </span>
      <Text render={<span />} truncate variant="meta">
        {putWords(putBy)}
      </Text>
    </span>
  );
}

/** Its phase and words in a plan's list of tasks. */
export function TaskRowState({
  life,
  number,
}: {
  readonly life: TaskLife;
  readonly number: string | undefined;
}) {
  if (life.outcome !== null) return <TaskOutcomeLine outcome={life.outcome} />;
  const { phase } = life;
  const tone = life.tone === "danger" ? "failed" : "own";
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2" data-task-life={life.words}>
      {phase === null ? null : (
        <StopGlyph label={WORK_PHASE_WORDS[phase]} stop={phase} tone={tone} />
      )}
      {phase !== null && showsWorkNumber(phase) && number !== undefined ? (
        <span className={cn("shrink-0 text-line tabular-nums", numberInk(tone))}>{number}</span>
      ) : null}
      <span
        className={cn(
          "min-w-0 truncate text-line",
          tone === "failed" ? "text-status-failed-text" : "text-muted-foreground",
        )}
      >
        {life.standing ?? life.words}
        {life.tone !== "danger" || life.stuck || life.fact === null ? null : ` · ${life.fact}`}
      </span>
      <CrewMeter life={life} />
      <WhyStuck life={life} />
    </span>
  );
}

/** The recorded outcome of a task with its reason and time. */
export function TaskOutcomeLine({ outcome }: { readonly outcome: TaskOutcome }) {
  return (
    <span
      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-line"
      data-task-life={outcome.word}
    >
      <TaskGlyph glyph={outcome.glyph} />
      <span className="font-medium">{outcome.word}</span>
      {outcome.reason === null ? null : (
        <span className="min-w-0 wrap-anywhere text-muted-foreground">{outcome.reason}</span>
      )}
      {outcome.time === "" ? null : (
        <time className="shrink-0 text-muted-foreground" dateTime={outcome.at}>
          {outcome.time}
        </time>
      )}
    </span>
  );
}

/** A person who holds a piece of work: their face as the member list has it, else their letter. */
function PersonHolder({
  userId,
  name,
  size,
}: {
  readonly userId: string;
  readonly name: string;
  readonly size: 20 | 24;
}) {
  const person = usePersonFace(userId);
  if (person !== null)
    return <PersonAvatar name={person.name} picture={person.picture} size={size} />;
  return <PersonAvatar name={name === "you" ? "You" : name} size={size} />;
}

/**
 * Who holds a piece of work now, at its row's lead (`RowLead`): a Mate's face in the mood the
 * reader's menu draws it in (`state`), a person's avatar, a seat that waits for a role (named on
 * hover), or, while nobody holds it, its own mark for how it stands; who, named on hover (`words`).
 */
export function HolderMark({
  lead,
  face,
  state,
  words,
  size,
}: {
  readonly lead: RowLead;
  readonly face: BoardFace | undefined;
  readonly state: MateMarkState;
  readonly words: string | null;
  readonly size: 20 | 24;
}) {
  const drawn: ReactNode =
    lead.kind === "mate" ? (
      <MateFace shape={face?.shape} size={size} state={state} tint={face?.tint ?? "slate"} />
    ) : lead.kind === "person" ? (
      <PersonHolder name={lead.name} size={size} userId={lead.userId} />
    ) : lead.kind === "seat" ? (
      <PersonAvatar nobody size={size} />
    ) : (
      <TaskGlyph glyph={lead.glyph} />
    );
  const named = words ?? (lead.kind === "seat" ? lead.words : null);
  if (named === null) return drawn;
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={named}
        render={<span className="pointer-events-auto flex" role="img" />}
      >
        {drawn}
      </TooltipTrigger>
      <TooltipPopup>{named}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * What leads a task (`rowLead`): the face of the Mate that has it in its menu's mood, named on
 * hover, else its own mark for how it stands — on a conversation's card, the Board's mark instead
 * (`board`).
 */
export function TaskLeadMark({
  row,
  face,
  state,
  holderWords,
  size,
  board,
}: {
  readonly row: Pick<BoardRow, "lane" | "status" | "holder" | "atWork" | "asks"> | null;
  readonly face: BoardFace | undefined;
  readonly state: MateMarkState;
  /** Who has it, as its tooltip says it: "With your Lark". */
  readonly holderWords: string | null;
  readonly size: 20 | 24;
  readonly board: "glyph" | "mark";
}) {
  const lead: RowLead = row === null ? { kind: "glyph", glyph: "queued" } : rowLead(row);
  if (lead.kind !== "mate" && board === "mark") return <SquareKanbanIcon aria-hidden="true" />;
  return (
    <HolderMark
      face={face}
      lead={lead}
      size={size}
      state={state}
      words={lead.kind === "mate" ? holderWords : null}
    />
  );
}

/**
 * A task's life as the reader sees it now (`taskLife`): from its row, or its proposal before the
 * Board holds it, with the menu's word on the Mate that has it; and that Mate's face state and
 * name, for its lead.
 */
export function useTaskLife(
  row: BoardRow | null,
  face: BoardFace | undefined,
  proposal: TaskProposal | null,
  stage?: TaskLifeInput["stage"],
  crewOn?: CrewOnTask | null,
  forMate?: string | null,
): {
  readonly life: TaskLife;
  /** The face state of the Mate that has it, as the menu draws it (`useHolderMood`). */
  readonly state: MateMarkState;
  /** The name the Mate that has it goes by; `null`: nobody has it, or none is known. */
  readonly holder: string | null;
  /** Who has it, as its lead names it on hover. */
  readonly holderWords: string | null;
} {
  const projectId = row?.holder?.projectId ?? null;
  const { state, mood } = useHolderMood(projectId, face);
  // Up for review, its line says what its change's card says.
  const orgId = useAccountOrgId();
  const work = row?.change?.work;
  const mark = useProjection(
    draftMark,
    orgId === null || work?.appId === undefined
      ? null
      : { orgId, appId: work.appId, number: work.number },
    NO_MARK,
  );
  const holder =
    row?.holder === null || row?.holder === undefined
      ? null
      : (face?.name ?? (row.holder.kind === "pool" ? row.holder.name : row.holder.mate));
  // Whether the Mate it is for or held by is stopped: its line says so.
  const stopped = useProjection(matesStopped, orgId, NONE_STOPPED);
  return {
    life: taskLife({
      proposal,
      forMate,
      row,
      holder,
      mood,
      stage,
      crewOn,
      card: mark,
      stopped: projectId !== null && stopped[projectId] === true,
    }),
    state,
    holder,
    holderWords: row === null ? null : holderWords(row.holder, face?.name ?? null),
  };
}

/** Where a task stands in one label, for a list that draws no line of its own (Usage). */
export function TaskStandsNote({
  row,
  face,
}: {
  readonly row: BoardRow;
  readonly face: BoardFace | undefined;
}) {
  return <>{taskLabel(useTaskLife(row, face, null).life)}</>;
}
