/**
 * The Board's Take into a crew: the crews of the reader's Mates a Take may open in, as the Crew
 * tab's cards read them, and the give itself, the Crew tab's own (`giveCrewTask`), named at the
 * press. Where each give stands is kept by task for the page, so the task's row and its panel say
 * the same while the brief, the start and HQ's take run, and what refused it after.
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
import { useAtomValue } from "@effect/atom-react";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";
import { create } from "zustand";

import { useServerConfigs } from "../../state/entities";
import { useAtomCommand } from "../../state/use-atom-command";
import { useBoardOffers, useMateMainConversationOf } from "../useBoardTasks";
import { useAppTaskSource, useBoardTaskWrites } from "../useTaskSourceSettings";
import { crewCommands, crewFilesAtom } from "./crewCommands";
import { useMateCrewsHeld, type MateCrewsHeld } from "./useCrew";
import { useCrewRequests } from "./useCrewCommand";
import { crewGivableTasks, giveCrewTask, type CrewGiveRefusal } from "./useCrewGive";

/** One crew of a Mate a Take may open in, as its card on the Crew tab reads it. */
export interface TakeCrew {
  readonly crewId: string;
  readonly name: string;
  /** Its card's line (`crewTabLine`): it can be given a task where that is `give` and not off. */
  readonly line: CrewTabLine;
  /**
   * Its feed answered for now and its home files are read: a give acts on what is shown and reads
   * those files at the press, as the card's press waits for both.
   */
  readonly current: boolean;
  /** Why a start would be refused now, in the Mate's words (`snapshot.landing`); `null` while none. */
  readonly held: string | null;
  /** Its logins as they bill (`crewMetered`), which its start's usage stop follows. */
  readonly meter: CrewMeter;
  /** It seats a lead, which lands each finished piece of its start (`crewDefaultLanding`). */
  readonly hasLead: boolean;
}

/** A Mate's made crews in their order, and the environment a give reaches them in. */
export interface TakeCrews {
  readonly environmentId: EnvironmentId;
  readonly crews: ReadonlyArray<TakeCrew>;
}

/** The crews of each Mate in `projectIds` that HQ says has one, by project. */
export function useBoardTakeCrews(
  projectIds: ReadonlyArray<string>,
): ReadonlyMap<string, TakeCrews> {
  const held = useMateCrewsHeld(projectIds);
  const configs = useServerConfigs();
  // A give reads the crew's home files at the press, and that read answers only a read kept live
  // (`readMateFeed`): the Board keeps each crew's, as its Crew tab does. A crew whose files are not
  // read (yet, or again after a failed read) is listed off as reading, never left out unsaid.
  const filesKey = JSON.stringify(
    [...held.values()].flatMap(({ environmentId, crews }) =>
      crews.map(({ crewId }) => [environmentId, crewId]),
    ),
  );
  const filesRead = useAtomValue(
    useMemo(() => {
      const pairs = JSON.parse(filesKey) as ReadonlyArray<readonly [EnvironmentId, string]>;
      return Atom.make(
        (get) =>
          new Set(
            pairs.flatMap(([environmentId, crewId]) => {
              const read = get(crewFilesAtom(environmentId)(crewId));
              return read.state === "known" && read.freshness.kind !== "stale"
                ? [`${environmentId}\n${crewId}`]
                : [];
            }),
          ),
      );
    }, [filesKey]),
  );
  return useMemo(
    () =>
      new Map(
        [...held].map(([projectId, { environmentId, crews }]) => [
          projectId,
          {
            environmentId,
            crews: crews.flatMap(({ crewId, crew }): ReadonlyArray<TakeCrew> => {
              const { snapshot } = crew;
              if (snapshot === null || snapshot.status !== "applied" || snapshot.crew === null)
                return [];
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
                    upNext:
                      snapshot.upNext === undefined ? undefined : (snapshot.upNext.task ?? null),
                    copies: crewCopies(snapshot.crewmates),
                    crewId,
                    needs: snapshot.attention,
                    crewmates: snapshot.crewmates,
                  }),
                  current: crew.current && filesRead.has(`${environmentId}\n${crewId}`),
                  held: snapshot.landing?.refusal ?? null,
                  meter,
                  hasLead: snapshot.crewmates.some((row) => row.kind === "lead"),
                },
              ];
            }),
          },
        ]),
      ),
    [configs, filesRead, held],
  );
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
  const held = useMateCrewsHeld(projectIds);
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
  const held = useMateCrewsHeld(projectIds);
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
  | { readonly kind: "refused"; readonly why: CrewGiveRefusal; readonly mateName: string };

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

/** The crew a Take gives a task to: its Mate, as HQ and the Mate's environment name it. */
interface BoardCrewTarget {
  readonly environmentId: EnvironmentId;
  readonly crewId: string;
  readonly mateProjectId: string;
  readonly mateName: string;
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
  const requestsOf = useCrewRequests();
  const configs = useServerConfigs();
  const mainOf = useMateMainConversationOf();
  const readRun = useAtomCommand(crewCommands.snapshot, "zerops crew snapshot");
  const gives = useBoardCrewGives((state) => state.gives);
  const setGiving = useBoardCrewGives((state) => state.set);
  const held = setting.state === "known" ? setting.held : null;
  return {
    givingOf: (taskId) => gives.get(taskId),
    give: (taskId, to, start) => {
      setGiving(taskId, { kind: "working" });
      void giveCrewTask(
        {
          environmentId: to.environmentId,
          crewId: to.crewId,
          requests: requestsOf(to.environmentId, to.crewId),
          tasks: crewGivableTasks(held, offers, to.mateProjectId),
          writes,
          mateProjectId: to.mateProjectId,
          mateTakesCrew:
            configs.get(to.environmentId)?.environment?.capabilities?.crewTake === true,
          main: mainOf(to.environmentId),
          readRun,
        },
        taskId,
        start,
      ).then((given) => {
        setGiving(
          taskId,
          given.given ? null : { kind: "refused", why: given.why, mateName: to.mateName },
        );
      });
    },
    forget: (taskId) => {
      setGiving(taskId, null);
    },
  };
}
