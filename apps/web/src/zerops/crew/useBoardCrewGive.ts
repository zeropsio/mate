/**
 * The Board and the Crew tab both call `giveCrewTask`. The Board keeps each result by task
 * so the row and its panel show the same progress or refusal.
 */
import { crewMetered, type CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import { crewRunActive } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  crewCopies,
  crewTabLine,
  type CrewTabLine,
} from "@t3tools/client-runtime/zerops/crew/crewTabLine";
import {
  crewOnTask,
  crewOnTaskSheet,
  type CrewOnTask,
  type CrewOnTaskSheet,
} from "@t3tools/client-runtime/zerops/crew/crews";
import type { CrewCommand, EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";
import { create } from "zustand";

import { useServerConfigs } from "../../state/entities";
import { useBoardOffers } from "../useBoardTasks";
import { useAppTaskSource, useBoardTaskWrites } from "../useTaskSourceSettings";
import { useMateCrewsHeld, type MateCrewsHeld } from "./useCrew";
import { crewGivableTasks, giveCrewTask, type CrewGiveRefusal } from "./useCrewGive";

/** One crew of a Mate a Take may open in, as its card on the Crew tab reads it. */
export interface TakeCrew {
  readonly crewId: string;
  readonly name: string;
  /** Its card's line (`crewTabLine`): it can be given a task where that is `give` and not off. */
  readonly line: CrewTabLine;
  /** The crew feed is current. */
  readonly current: boolean;
  /** Why a start would be refused now, in the Mate's words (`snapshot.landing`); `null` while none. */
  readonly held: string | null;
  /** Its logins as they bill (`crewMetered`), which its start's usage stop follows. */
  readonly meter: CrewMeter;
  /** It seats a lead, which lands each finished piece of its start (`crewDefaultLanding`). */
  readonly hasLead: boolean;
}

export function useBoardTakeCrews(
  projectIds: ReadonlyArray<string>,
): ReadonlyMap<string, ReadonlyArray<TakeCrew>> {
  const { held, overviews } = useMateCrewsHeld(projectIds);
  const configs = useServerConfigs();
  return useMemo(() => {
    const result = new Map<string, ReadonlyArray<TakeCrew>>();
    for (const [projectId, { status }] of overviews) {
      if (status === "off" || status === "none") result.set(projectId, []);
    }
    for (const [projectId, { environmentId, crews }] of held) {
      const listed = crews.flatMap(({ crewId, crew }): ReadonlyArray<TakeCrew> => {
        const { snapshot } = crew;
        if (snapshot === null || snapshot.status !== "applied" || snapshot.crew === null) return [];
        const meter = crewMetered(
          snapshot.crewmates.map((row) => row.login.id),
          configs.get(environmentId)?.providers,
        );
        return [
          {
            crewId,
            name: snapshot.crew.name,
            line: crewTabLine({
              mode: "shown",
              seats: snapshot.crewmates,
              atWork: crewRunActive(snapshot.run) || snapshot.starting !== undefined,
              upNext: snapshot.upNext === undefined ? undefined : (snapshot.upNext.task ?? null),
              copies: crewCopies(snapshot.crewmates),
              crewId,
              needs: snapshot.attention,
              crewmates: snapshot.crewmates,
            }),
            current: crew.current,
            held: snapshot.landing?.refusal ?? null,
            meter,
            hasLead: snapshot.crewmates.some((row) => row.kind === "lead"),
          },
        ];
      });
      if (listed.length > 0) result.set(projectId, listed);
    }
    return result;
  }, [configs, held, overviews]);
}

/**
 * The crew of a task's Mate that holds it (`crewOnTask`), for each Mate in `projectIds`, read from
 * its own crews' feeds; `null` for another Mate, or a task none of its crews holds.
 */
export function useCrewOnTask(
  projectIds: ReadonlyArray<string>,
): (task: {
  readonly id: string;
  readonly holder: { readonly projectId: string } | null;
}) => CrewOnTask | null {
  const { held } = useMateCrewsHeld(projectIds);
  return useMemo(() => crewOnTaskOf(held), [held]);
}

/** A task's crew on its sheet, with the environment its Mate's conversations are in. */
export type CrewOnTaskSheetHeld = CrewOnTaskSheet & { readonly environmentId: EnvironmentId };

/**
 * The crew of a task's Mate that holds it, as the task's sheet draws it (`crewOnTaskSheet`), with
 * the Mate's environment its run's card stands in; `null` where none does or none is read.
 */
export function useCrewOnTaskSheet(task: {
  readonly id: string;
  readonly holder: { readonly projectId: string } | null;
}): CrewOnTaskSheetHeld | null {
  const projectId = task.holder?.projectId ?? null;
  const projectIds = useMemo(() => (projectId === null ? [] : [projectId]), [projectId]);
  const { held } = useMateCrewsHeld(projectIds);
  return useMemo(() => {
    const mate = projectId === null ? undefined : held.get(projectId);
    if (mate === undefined) return null;
    const sheet = crewOnTaskSheet(
      mate.crews.flatMap(({ crew }) =>
        crew.snapshot?.status === "applied" ? [crew.snapshot] : [],
      ),
      task.id,
    );
    return sheet === null ? null : { ...sheet, environmentId: mate.environmentId };
  }, [held, projectId, task.id]);
}

function crewOnTaskOf(held: ReadonlyMap<string, MateCrewsHeld>) {
  return (task: {
    readonly id: string;
    readonly holder: { readonly projectId: string } | null;
  }): CrewOnTask | null => {
    const crews = task.holder === null ? undefined : held.get(task.holder.projectId)?.crews;
    if (crews === undefined) return null;
    return crewOnTask(
      crews.flatMap(({ crew }) => (crew.snapshot?.status === "applied" ? [crew.snapshot] : [])),
      task.id,
    );
  };
}

/** Where a give of a task to a crew stands: under way, or refused and why. */
export type BoardCrewGiving =
  | { readonly kind: "working" }
  | { readonly kind: "refused"; readonly why: CrewGiveRefusal };

interface BoardCrewGivesState {
  readonly gives: ReadonlyMap<string, BoardCrewGiving>;
  readonly set: (taskId: string, giving: BoardCrewGiving | null) => void;
}

const useBoardCrewGives = create<BoardCrewGivesState>()((set) => ({
  gives: new Map(),
  set: (taskId, giving) =>
    set((state) => {
      const next = new Map(state.gives);
      if (giving === null) next.delete(taskId);
      else next.set(taskId, giving);
      return { gives: next };
    }),
}));

interface BoardCrewTarget {
  readonly crewId: string;
  readonly mateProjectId: string;
}

export interface BoardCrewGive {
  /** Where the give of `taskId` stands; `undefined` where none was pressed, or it was given. */
  readonly givingOf: (taskId: string) => BoardCrewGiving | undefined;
  readonly give: (
    taskId: string,
    to: BoardCrewTarget,
    start: Extract<CrewCommand, { readonly _tag: "start" }>,
  ) => void;
  /** Forgets what a give of `taskId` came to, as another write to it goes. */
  readonly forget: (taskId: string) => void;
}

export function useBoardCrewGive(appId: string | null): BoardCrewGive {
  const offers = useBoardOffers(appId);
  const { setting } = useAppTaskSource("hqAppTasks", appId).read;
  const writes = useBoardTaskWrites(appId);
  const gives = useBoardCrewGives((state) => state.gives);
  const setGiving = useBoardCrewGives((state) => state.set);
  const held = setting.state === "known" ? setting.held : null;
  return {
    givingOf: (taskId) => gives.get(taskId),
    give: (taskId, to, start) => {
      setGiving(taskId, { kind: "working" });
      void giveCrewTask(
        {
          crewId: to.crewId,
          tasks: crewGivableTasks(held, offers, to.mateProjectId),
          writes,
          mateProjectId: to.mateProjectId,
        },
        taskId,
        start,
      ).then((given) => {
        setGiving(taskId, given.given ? null : { kind: "refused", why: given.why });
      });
    },
    forget: (taskId) => {
      setGiving(taskId, null);
    },
  };
}
