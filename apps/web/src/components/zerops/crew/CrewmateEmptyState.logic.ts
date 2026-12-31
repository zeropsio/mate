/**
 * What a crewmate's empty conversation says about the crewmate (PRD §4.5):
 * whose it is and what it does, under its name; and the work it finished, so a conversation cleared
 * or started fresh never reads as if the crewmate had never done anything —
 * what went into the Mate's code and what closed with nothing to add, newest
 * first, each by its title and what became of it, as its chat's seam says it.
 * Every word is the crew phrases' (R5).
 *
 * Pure: no clock, no I/O.
 */
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import {
  crewClosedOutcome,
  crewmateWhoseLine,
  crewWentInOutcome,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import {
  CREW_BOARD_FINISHED_PER_CREWMATE,
  type CrewTask,
  type CrewTaskPage,
  type CrewTaskPageInput,
  type Crewmate,
} from "@t3tools/contracts";

/** One piece of the crewmate's finished work. */
export interface CrewmateWorkRow {
  readonly taskId: string;
  readonly title: string;
  /** What became of it: "went into Fen's code", "closed with nothing to add to Fen's code". */
  readonly outcome: string;
  /** A commit went into the Mate's code: its review shows what changed. */
  readonly wentIn: boolean;
  /** When it went in or closed; `null` where the engine did not say. */
  readonly at: string | null;
}

interface CrewmateEmptyModel {
  /** "Fen's lead · plans and reviews the crew's work". */
  readonly whose: string;
  /** Its finished work, newest first. */
  readonly work: ReadonlyArray<CrewmateWorkRow>;
  /** More of its finished work is past the engine's bounded board, not read yet. */
  readonly more: boolean;
}

/**
 * `older` is its finished work read past the board (`readFinishedWork`), `null` while not read:
 * the engine's board holds each crewmate's newest finished work only, so one whose board is full
 * may have more.
 */
export function crewmateEmptyModel(
  crewmate: Pick<Crewmate, "handle" | "kind" | "part">,
  tasks: ReadonlyArray<CrewTask>,
  mateName: string,
  older: ReadonlyArray<CrewTask> | null = null,
): CrewmateEmptyModel {
  const own = tasks.filter((task) => task.owner === crewmate.handle);
  const finishedOnBoard = own.filter((task) => crewPieceRead(task).finished).length;
  const held = new Set(own.map((task) => task.id));
  const work = [...own, ...(older ?? []).filter((task) => !held.has(task.id))]
    .filter((task) => {
      const { landed, closed } = crewPieceRead(task);
      return task.owner === crewmate.handle && (landed || closed);
    })
    .toSorted(
      (left, right) =>
        (right.landedAt ?? right.createdAt).localeCompare(left.landedAt ?? left.createdAt) ||
        right.number - left.number,
    )
    .map((task): CrewmateWorkRow => {
      const { landed } = crewPieceRead(task);
      return {
        taskId: task.id,
        title: task.title,
        outcome: landed ? crewWentInOutcome(mateName) : crewClosedOutcome(mateName),
        wentIn: landed,
        at: task.landedAt,
      };
    });
  return {
    whose: crewmateWhoseLine(crewmate.kind, mateName, crewmate.part),
    work,
    more: older === null && finishedOnBoard >= CREW_BOARD_FINISHED_PER_CREWMATE,
  };
}

/**
 * A crewmate's finished work past the engine's board, read page by page to the oldest. A page
 * that fails ends the read with what came before it: the list shows what is known.
 */
export async function readFinishedWork(
  page: (input: Omit<CrewTaskPageInput, "crewId">) => Promise<CrewTaskPage>,
  handle: string,
): Promise<ReadonlyArray<CrewTask>> {
  const read: CrewTask[] = [];
  let before: string | null = null;
  for (;;) {
    let next: CrewTaskPage;
    try {
      next = await page({ handle, before });
    } catch {
      return read;
    }
    read.push(...next.tasks);
    if (next.next === null || next.next === before) return read;
    before = next.next;
  }
}
