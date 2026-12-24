/**
 * What a crew's message is for whoever reads the conversation, with who and what it names: the
 * message told (`crewToldOf`), its piece as the board has it now, and the crewmates it is of. In a
 * crewmate's conversation they are its own crew's; in the Mate's they are read by the environment.
 */
import type { CrewCard, CrewTask, Crewmate, EnvironmentId } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";

import { type CrewTold, crewToldOf } from "./crewTold";
import { useCrewmates } from "./useCrew";

/** Who a message names, as its line draws it: `face` is absent while its crew is not read. */
export interface CrewToldBy {
  readonly name: string;
  readonly face: { readonly tint: MateTintId } | null;
}

export interface CrewToldPiece {
  readonly title: string;
  /** Its id on the board, whose sheet it opens; `null` for one the board does not hold. */
  readonly taskId: string | null;
  /** The crew's lead, where its plan handed the piece out. */
  readonly from: CrewToldBy | null;
  readonly doneWhen: string | null;
}

/** The conversation a message stands in: whose it is, by name, and where its Mate runs. */
export interface CrewToldHere {
  readonly to: string;
  readonly environmentId: EnvironmentId;
}

interface CrewWritten {
  readonly title: string;
  readonly text: string;
  readonly typed?: CrewCard | undefined;
}

/** An untyped card's first line holds its bookkeeping: its number, and what the card is for. */
const TASK_NUMBER = /^#(\d+)\s/u;
const CARD_LABEL = /\s·\s[^·]*$/u;

function pieceOf(card: CrewWritten, tasks: ReadonlyArray<CrewTask>) {
  const number = TASK_NUMBER.exec(card.title)?.[1];
  const task = tasks.find((candidate) =>
    card.typed === undefined
      ? number !== undefined && candidate.number === Number(number)
      : candidate.id === card.typed.taskId,
  );
  const written =
    card.typed?.title ??
    (number === undefined
      ? card.title
      : card.title.replace(TASK_NUMBER, "").replace(CARD_LABEL, ""));
  return { title: task?.title ?? written.trim(), task };
}

export function useCrewTold(
  card: CrewWritten,
  /** The crew whose conversation this is; `null` in the Mate's own. */
  crew: {
    readonly tasks: ReadonlyArray<CrewTask>;
    readonly crewmate: { readonly handle: string };
    readonly lead: Crewmate | null;
    readonly crewmates: ReadonlyArray<Crewmate> | null;
  } | null,
  environmentId: CrewToldHere["environmentId"] | null,
): {
  readonly told: CrewTold;
  readonly piece: CrewToldPiece;
  readonly named: (handle: string) => CrewToldBy;
} {
  const read = useCrewmates(crew === null ? environmentId : null);
  const crewmates = crew === null ? read : crew.crewmates;
  const lead = crew?.lead ?? null;
  const by = (crewmate: Crewmate): CrewToldBy => ({
    name: crewmate.displayName,
    face: { tint: crewmate.tint },
  });
  const named = (handle: string): CrewToldBy => {
    const found =
      lead?.handle === handle ? lead : crewmates?.find((crewmate) => crewmate.handle === handle);
    return found === undefined ? { name: `@${handle}`, face: null } : by(found);
  };
  const { title, task } = pieceOf(card, crew === null ? [] : crew.tasks);
  const told = crewToldOf(card, lead !== null && lead.handle === crew?.crewmate.handle);
  const review = task?.review ?? null;
  return {
    // A message that names no reviewer: the review on the board does, while it is still that one.
    told:
      told.kind === "sent-back" && told.by === null && review?.note.trim() === told.words
        ? { ...told, by: review.by }
        : told,
    piece: {
      title,
      taskId: task?.id ?? null,
      from: task?.source === "lead" && lead !== null ? by(lead) : null,
      doneWhen: task === undefined || task.doneWhen === "" ? null : task.doneWhen,
    },
    named,
  };
}
