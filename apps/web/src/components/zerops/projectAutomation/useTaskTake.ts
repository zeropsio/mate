/**
 * A Board task's **Take**, the one wherever the task stands (`TakePress`): the reader's Mates the
 * task's offer may go into (`takeInto`) and the crews of each (`takeMenu`), a take into a Mate
 * (`useBoardTaskWrites`), a give to one of its crews, the Crew tab's own (`useBoardCrewGive`), and
 * where the reader's last write to the task stands, the record every place it stands reads.
 */
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { matesStopped } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountOrgId, useProjection } from "~/zerops/accountData";

import { useBoardCrewGive, useBoardTakeCrews } from "~/zerops/crew/useBoardCrewGive";
import { useBoardOffers, useMateFaces, useMatesWorking } from "~/zerops/useBoardTasks";
import { useAppTaskStops, useBoardTaskWrites } from "~/zerops/useTaskSourceSettings";

import { takeMenu, takeWriteOf, type TakeMenu } from "./takeMenu.logic";

const NONE_STOPPED = Atom.make<Readonly<Record<string, true>>>({});

export interface TaskTake {
  /** What the task's Take offers (`takeMenu`). */
  readonly takeMenuOf: (taskId: string) => TakeMenu;
  readonly onTake: (taskId: string, mateProjectId: string) => void;
  /** Gives the task to one of the Mate's crews, as the Crew tab's *Give it a task* does. */
  readonly onGive: (taskId: string, mateProjectId: string, crewId: string) => void;
  /** Where the reader's last write to the task stands, a give to a crew said as a take is. */
  readonly writeOf: (taskId: string) => TaskWriteAction | undefined;
  /** The reader's Mates a Take of any of the application's tasks may go into. */
  readonly takeable: ReadonlyArray<string>;
  /** Whether a Mate is at work now: a Mate a Take offers, or one holding a task of `held`. */
  readonly working: (projectId: string) => boolean;
}

export function useTaskTake(
  appId: string | null,
  shown: {
    /** The tasks whose writes it follows (`writeOf`). */
    readonly taskIds: ReadonlyArray<string>;
    /** The Board's tasks, whose holders' work it reads too; none: only the Mates a Take offers. */
    readonly held?: Parameters<typeof useMatesWorking>[0];
  },
): TaskTake {
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const { stops } = useAppTaskStops(appId, shown.taskIds);
  const faces = useMateFaces();
  // The reader's Mates a Take may open in, whose crews it offers: only those are held open.
  const takeable = useMemo(
    () =>
      [...new Set(Object.values(offers?.tasks ?? {}).flatMap((offer) => offer.takeInto))].sort(),
    [offers],
  );
  const takeCrews = useBoardTakeCrews(takeable);
  // Whether each Mate a Take offers is at work now: a task taken into it waits up next.
  const working = useMatesWorking(shown.held, faces, takeable);
  const crewGive = useBoardCrewGive(appId);
  const stopped = useProjection(matesStopped, useAccountOrgId(), NONE_STOPPED);
  const mateName = (projectId: string) => faces.get(projectId)?.name ?? "Your Mate";
  const takeMenuOf = (taskId: string) =>
    takeMenu({
      takeInto: offers?.tasks?.[taskId]?.takeInto ?? [],
      mateName,
      faceOf: (projectId) => faces.get(projectId),
      working,
      stopped: (projectId) => stopped[projectId] === true,
      crewsOf: (projectId) => takeCrews.get(projectId)?.crews,
    });
  return {
    takeMenuOf,
    onTake: (taskId, mateProjectId) => {
      crewGive.forget(taskId);
      void writes?.take(taskId, mateProjectId);
    },
    onGive: (taskId, mateProjectId, crewId) => {
      const menu = takeMenuOf(taskId);
      const crew =
        menu.kind === "menu"
          ? menu.mates
              .find((mate) => mate.projectId === mateProjectId)
              ?.crews.find((each) => each.crewId === crewId)
          : undefined;
      const environmentId = takeCrews.get(mateProjectId)?.environmentId;
      if (crew === undefined || environmentId === undefined) return;
      crewGive.give(
        taskId,
        { environmentId, crewId, mateProjectId, mateName: mateName(mateProjectId) },
        crew.start,
      );
    },
    writeOf: (taskId) => takeWriteOf(crewGive.givingOf(taskId), stops[taskId]),
    takeable,
    working,
  };
}
