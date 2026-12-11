/**
 * What a Backlog task's **Take** offers: the reader's Mates it may go into, and under each the
 * crews that can be given a task now, as the Crew tab's card says it (`crewTabLine`: its line is
 * Give it a task, not off, on an answer that is current). A plain press only for one Mate with no
 * such crew. Where a crew is listed, the menu says what its task may use: the values of the crew
 * that ran last, the person's latest choice, and every crew picked from it starts with them.
 *
 * A give to a crew is said on the task's row as a take is, and its refusal in the Crew tab's words.
 *
 * Pure: every fact arrives from the task's offer, the Mates' crews and the give's standing.
 */
import { crewStartOf, type CrewValues } from "@t3tools/client-runtime/zerops/crew/crewValues";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { CrewCommand } from "@t3tools/contracts";

import type { BoardCrewGiving, TakeCrew } from "~/zerops/crew/useBoardCrewGive";

import { crewGiveRefusalWords } from "../crew/CrewGive.logic";

/** A crew the menu lists, and the start it is given its task with. */
export interface TakeMenuCrew {
  readonly crewId: string;
  readonly name: string;
  readonly start: Extract<CrewCommand, { readonly _tag: "start" }>;
}

export interface TakeMenuMate {
  readonly projectId: string;
  readonly name: string;
  readonly crews: ReadonlyArray<TakeMenuCrew>;
}

export type TakeMenu =
  /** One Mate, no crew to give: Take takes the task into it at once. */
  | { readonly kind: "press"; readonly mate: TakeMenuMate }
  /**
   * *Take it into*: each Mate, its crews under it; `mayUse`: what a crew's task may use, where a
   * crew is listed (`showsMoney`: one of them may keep a dollar budget, so its budget is said).
   */
  | {
      readonly kind: "menu";
      readonly mates: ReadonlyArray<TakeMenuMate>;
      readonly mayUse: { readonly values: CrewValues; readonly showsMoney: boolean } | null;
    };

const givable = (crew: TakeCrew): boolean =>
  crew.current && crew.line.kind === "give" && crew.line.off === null;

export function takeMenu(input: {
  /** The Mates the task's offer may take it into (`takeInto`), in its order. */
  readonly takeInto: ReadonlyArray<string>;
  readonly mateName: (projectId: string) => string;
  /** Each Mate's made crews, in their order; absent: none known. */
  readonly crewsOf: (projectId: string) => ReadonlyArray<TakeCrew> | undefined;
}): TakeMenu {
  const listed = input.takeInto.map((projectId) => ({
    projectId,
    name: input.mateName(projectId),
    crews: (input.crewsOf(projectId) ?? []).filter(givable),
  }));
  const crews = listed.flatMap((mate) => mate.crews);
  // The crew that ran last holds the person's latest choice; none ran: the first listed.
  const chosen = crews.reduce<TakeCrew | undefined>(
    (last, crew) =>
      last === undefined || (crew.ranAt !== null && (last.ranAt ?? "") < crew.ranAt) ? crew : last,
    undefined,
  );
  const mates = listed.map((mate) => ({
    ...mate,
    crews: mate.crews.map((crew) => ({
      crewId: crew.crewId,
      name: crew.name,
      start: crewStartOf(chosen?.values ?? crew.values, {
        hasLead: true,
        spend: crew.spend,
        showsPlan: crew.showsPlan,
      }),
    })),
  }));
  const [only] = mates;
  if (mates.length === 1 && only !== undefined && only.crews.length === 0)
    return { kind: "press", mate: only };
  return {
    kind: "menu",
    mates,
    mayUse:
      chosen === undefined
        ? null
        : { values: chosen.values, showsMoney: crews.some((crew) => crew.spend.kind === "pick") },
  };
}

/**
 * Where a task's write stands for its row: a give to a crew, under way or refused in the Crew
 * tab's words, said as a take is, over this account's last write to it at HQ.
 */
export function takeWriteOf(
  giving: BoardCrewGiving | undefined,
  write: TaskWriteAction | undefined,
): TaskWriteAction | undefined {
  if (giving === undefined) return write;
  return giving.kind === "working"
    ? { kind: "working", verb: "task-take" }
    : { kind: "failed", words: crewGiveRefusalWords(giving.why, giving.mateName) };
}
