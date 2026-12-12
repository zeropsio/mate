/**
 * What a Backlog task's **Take** offers: the reader's Mates it may go into, and under each every
 * crew it has, a crew that cannot be given a task now (`crewTabLine`: its line is not Give it a
 * task, or is off, or its answer is not current, or the Mate would refuse its start) listed off with
 * why in a few words. A plain press only for one Mate with no crew, so one Mate's Take is always the
 * same press whatever its crews are doing. Every crew picked from it starts with its own values, as
 * its Give on the Crew tab holds them (`useCrewValues`: the person's picks over its last run's); the
 * menu says them where every crew it can give to holds the same, and says none where they differ,
 * so it never says what a crew will not start with.
 *
 * A give to a crew is said on the task's row as a take is, and its refusal in the Crew tab's words.
 *
 * Pure: every fact arrives from the task's offer, the Mates' crews and the give's standing.
 */
import { crewStartOf, type CrewValues } from "@t3tools/client-runtime/zerops/crew/crewValues";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { CrewCommand } from "@t3tools/contracts";

import type { BoardCrewGiving, TakeCrew } from "~/zerops/crew/useBoardCrewGive";

import { crewGiveRefusalWords } from "../crew/CrewGive.logic";

/** A crew the menu lists, and the start it is given its task with. */
export interface TakeMenuCrew {
  readonly crewId: string;
  readonly name: string;
  readonly start: Extract<CrewCommand, { readonly _tag: "start" }>;
  /** Why it cannot be given the task now, in a few words; `null` where it can. */
  readonly off: string | null;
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
   * *Take it into*: each Mate, its crews under it; `mayUse`: what every listed crew's task may use,
   * where they all hold the same (`showsMoney`: they keep a dollar budget, so it is said).
   */
  | {
      readonly kind: "menu";
      readonly mates: ReadonlyArray<TakeMenuMate>;
      readonly mayUse: { readonly values: CrewValues; readonly showsMoney: boolean } | null;
    };

/**
 * Why a crew cannot be given a task now, in a few words; `null` where it can. A start the Mate would
 * refuse (its builder's dev service is not on main) says the Mate's own words ("appdev is on Draft
 * #39"); its Crew tab adds the ask that clears it.
 */
const offOf = (crew: TakeCrew): string | null => {
  if (!crew.current) return CREW_WORDS.takeOff.reading;
  switch (crew.line.kind) {
    case "give":
      return crew.line.off !== null ? CREW_WORDS.giveOff : crew.held === null ? null : crew.held;
    case "work":
      return CREW_WORDS.takeOff.atWork;
    case "up-next":
      return CREW_WORDS.takeOff.upNext;
    case "setup":
      return CREW_WORDS.settingUp;
    case "setup-failed":
      return CREW_WORDS.takeOff.copyFailed;
    case "edit":
    case "remove":
    case "create":
      return CREW_WORDS.takeOff.reading;
  }
};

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
    crews: input.crewsOf(projectId) ?? [],
  }));
  const crews = listed.flatMap((mate) => mate.crews).filter((crew) => offOf(crew) === null);
  const mates = listed.map((mate) => ({
    ...mate,
    crews: mate.crews.map((crew) => ({
      crewId: crew.crewId,
      name: crew.name,
      start: crewStartOf(crew.values, {
        hasLead: true,
        spend: crew.spend,
        showsPlan: crew.showsPlan,
      }),
      off: offOf(crew),
    })),
  }));
  const [only] = mates;
  if (mates.length === 1 && only !== undefined && only.crews.length === 0)
    return { kind: "press", mate: only };
  const [first] = crews;
  const said = (crew: TakeCrew) => JSON.stringify([crew.values, crew.spend.kind === "pick"]);
  return {
    kind: "menu",
    mates,
    mayUse:
      first === undefined || crews.some((crew) => said(crew) !== said(first))
        ? null
        : { values: first.values, showsMoney: first.spend.kind === "pick" },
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
