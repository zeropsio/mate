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
import { Atom } from "effect/reactivity";
import {
  CalendarClockIcon,
  HashIcon,
  MessagesSquareIcon,
  SquareKanbanIcon,
  WebhookIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import type { BoardFace } from "~/zerops/useBoardTasks";
import { usePersonFace } from "~/zerops/useZeropsMateOwners";

import { GitHubIcon } from "../../Icons";
import { Meter } from "../../ui/meter";
import { Stops } from "../../ui/stops";
import { Text } from "../../ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../ui/tooltip";
import { MateFace, PersonAvatar } from "../primitives";
import type { BoardOrigin, BoardRow, RowLead } from "../projectAutomation/taskBoard.logic";
import { rowLead } from "../projectAutomation/taskBoard.logic";
import { TaskGlyph } from "./TaskGlyph";
import {
  holderWords,
  taskLife,
  type TaskLife,
  type TaskLifeInput,
  type TaskProposal,
} from "./taskLife.logic";

const NO_ACTIVITY = Atom.make<ZeropsAgentActivity | undefined>(undefined);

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
      return putBy.origin.full;
  }
}

/** Who put a task: the Mate that proposes it, or where the Board says it came from. */
export type TaskPutBy =
  | { readonly kind: "mate"; readonly face: BoardFace }
  | { readonly kind: "origin"; readonly origin: BoardOrigin };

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
    default:
      return <SquareKanbanIcon aria-hidden="true" className={className} />;
  }
}

/**
 * A person's face, by their user id: as the member list names them, else by the name the Board
 * says (its letter); nobody's seat while neither names them.
 */
function PersonMark({ userId, named }: { readonly userId: string; readonly named: string | null }) {
  const person = usePersonFace(userId);
  if (person !== null)
    return <PersonAvatar name={person.name} picture={person.picture} size={16} />;
  return named === null || named === "you" || named === "someone" ? (
    <PersonAvatar nobody size={16} />
  ) : (
    <PersonAvatar name={named} size={16} />
  );
}

/** Who put it, as a 16 px mark at the start of its line: a face, an avatar, a source's logo. */
export function PutByMark({ putBy }: { readonly putBy: TaskPutBy }) {
  const mark =
    putBy.kind === "mate" ? (
      <MateFace shape={putBy.face.shape} size={16} state="idle" tint={putBy.face.tint} />
    ) : putBy.origin.putter !== null ? (
      <PersonMark named={putBy.origin.putBy} userId={putBy.origin.putter} />
    ) : (
      <SourceMark kind={putBy.origin.kind} />
    );
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={putWords(putBy)}
        render={<span className="flex size-4 shrink-0" role="img" />}
      >
        {mark}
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
          {`${String(crew.done)}/${String(crew.total)}`}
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
  return (
    <span className="flex min-w-0 items-center gap-2.5" data-task-life={life.words}>
      <Stops
        at={life.at}
        fact={life.fact}
        lead={putBy === null ? undefined : <PutByMark putBy={putBy} />}
        pulse={life.pulse}
        stops={life.stops.map((stop) => stop.name)}
        strong={life.yours}
        tone={life.tone}
        words={life.words}
      />
      <CrewMeter life={life} />
    </span>
  );
}

/** Its life with every stop named under its mark: its opened panel's head. */
export function TaskStopsNamed({ life }: { readonly life: TaskLife }) {
  return (
    <Stops
      at={life.at}
      labelled
      pulse={life.pulse}
      stops={life.stops.map((stop) => stop.name)}
      tone={life.tone}
    />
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
 * reader's menu draws it in (`state`), a person's avatar, nothing while nobody holds it (an empty
 * seat only where a wait for a role is named on hover), or a task's own mark where the Board does not
 * hold it; who, named on hover (`words`).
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
    ) : lead.kind === "nobody" ? (
      // Nobody holds it: the lead stays empty, its room kept so titles start on one edge. The seat
      // is drawn only where it says something on hover (a wait for any merger, an Owner or Admin).
      words === null && lead.words === undefined ? (
        <span
          aria-hidden
          className={size === 24 ? "block size-6 shrink-0" : "block size-5 shrink-0"}
        />
      ) : (
        <PersonAvatar nobody size={size} />
      )
    ) : (
      <TaskGlyph glyph={lead.glyph} />
    );
  const named = words ?? (lead.kind === "nobody" ? (lead.words ?? null) : null);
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
 * hover, else nobody's seat — on a conversation's card, the Board's mark instead (`board`).
 */
export function TaskLeadMark({
  row,
  face,
  state,
  holderWords,
  size,
  board,
}: {
  readonly row: Pick<BoardRow, "lane" | "status" | "holder" | "atWork"> | null;
  readonly face: BoardFace | undefined;
  readonly state: MateMarkState;
  /** Who has it, as its tooltip says it: "With your Lark". */
  readonly holderWords: string | null;
  readonly size: 20 | 24;
  readonly board: "seat" | "mark";
}) {
  const lead: RowLead = row === null ? { kind: "nobody" } : rowLead(row);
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
  goesLive?: boolean,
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
  const holder =
    row?.holder === null || row?.holder === undefined
      ? null
      : (face?.name ?? (row.holder.kind === "pool" ? row.holder.name : row.holder.mate));
  return {
    life: taskLife({ proposal, row, holder, mood, stage, goesLive }),
    state,
    holder,
    holderWords: row === null ? null : holderWords(row.holder, face?.name ?? null),
  };
}
