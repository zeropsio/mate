/**
 * What a Backlog task's **Take** offers: the reader's Mates it may go into, each by its face and
 * name and whether it is at work now (the task then waits up next), and under each every
 * crew it has, a crew that cannot be given a task now (`crewTabLine`: its line is not Give it a
 * task, or is off, or its answer is not current, or the Mate would refuse its start) listed off with
 * why in a few words. A plain press only for one Mate with no crew, so one Mate's Take is always the
 * same press whatever its crews are doing. A stopped Mate is listed off, its crews with it, with
 * why: a task taken into it waits until it starts, so a plain press never takes one there. Every
 * crew picked from it starts as its Give on the Crew tab starts it (`crewStartOptions`).
 *
 * A give to a crew is said on the task's row as a take is, and its refusal in the Crew tab's words.
 *
 * Pure: every fact arrives from the task's offer, the Mates' crews and the give's standing.
 */
import { crewStartOptions } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import { CREW_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import { MATE_STOP_WORDS } from "@t3tools/client-runtime/data/mateStatus";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import type { CrewCommand } from "@t3tools/contracts";

import type { BoardCrewGiving, TakeCrew } from "~/zerops/crew/useBoardCrewGive";
import type { BoardFace } from "~/zerops/useBoardTasks";

import { crewGiveRefusalWords } from "../../../zerops/crew/crewGiveRefusal";

/** A crew the menu lists, and the start it is given its task with. */
interface TakeMenuCrew {
  readonly crewId: string;
  readonly name: string;
  readonly start: Extract<CrewCommand, { readonly _tag: "start" }>;
  /** Why it cannot be given the task now, in a few words; `null` where it can. */
  readonly off: string | null;
}

interface TakeMenuMate {
  readonly projectId: string;
  readonly name: string;
  /** Its face as the menu draws it; absent where the reader's list does not hold it. */
  readonly face: BoardFace | undefined;
  /** It is at work now (its menu face's mood): the task waits until that work ends, up next. */
  readonly busy: boolean;
  /**
   * Why it cannot take the task now, in a word: stopped (`matesStopped`), so a task taken into it
   * would wait until it starts; `null` where it can.
   */
  readonly off: string | null;
  readonly crews: ReadonlyArray<TakeMenuCrew>;
}

export type TakeMenu =
  /** One Mate, no crew to give: Take takes the task into it at once. */
  | { readonly kind: "press"; readonly mate: TakeMenuMate }
  /** *Assign to mate*: each Mate, its crews under it. */
  | { readonly kind: "menu"; readonly mates: ReadonlyArray<TakeMenuMate> };

/**
 * Why a crew cannot be given a task now, in a few words; `null` where it can. A start the Mate would
 * refuse (its builder's dev service is not on main) says the Mate's own words ("appdev is on Draft
 * #39's work"); its Crew tab adds the ask that clears it.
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
  readonly faceOf: (projectId: string) => BoardFace | undefined;
  /** Whether a Mate is at work now, as the menu draws its face (`matesWorkingAtom`). */
  readonly working: (projectId: string) => boolean;
  /** Whether Zerops lists a Mate stopped (`matesStopped`). */
  readonly stopped: (projectId: string) => boolean;
  /** An empty list confirms that the Mate has no crews. An absent list is still unread. */
  readonly crewsOf: (projectId: string) => ReadonlyArray<TakeCrew> | undefined;
}): TakeMenu {
  const listed = input.takeInto.map((projectId) => {
    const stopped = input.stopped(projectId);
    return {
      projectId,
      name: input.mateName(projectId),
      face: input.faceOf(projectId),
      busy: input.working(projectId),
      off: stopped ? MATE_STOP_WORDS.stopped : null,
      crews: stopped ? [] : input.crewsOf(projectId),
    };
  });
  const mates = listed.map((mate) => ({
    ...mate,
    crews: (mate.crews ?? []).map((crew) => ({
      crewId: crew.crewId,
      name: crew.name,
      start: { _tag: "start" as const, ...crewStartOptions(crew.meter, crew.hasLead) },
      off: offOf(crew),
    })),
  }));
  const [only] = mates;
  if (
    mates.length === 1 &&
    only !== undefined &&
    only.off === null &&
    listed[0]?.crews?.length === 0
  )
    return { kind: "press", mate: only };
  return { kind: "menu", mates };
}

/** Whether a task's Take offers anything: a Mate the task's offer may go into. */
export const takeOffered = (menu: TakeMenu): boolean =>
  menu.kind === "press" || menu.mates.length > 0;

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
    : { kind: "failed", words: crewGiveRefusalWords(giving.why) };
}
