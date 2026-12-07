/**
 * A Mate's crew values as the person picks them on the crew's values row (`crewValues`), held for
 * that Mate until the page goes, over its last run's. The Crew tab and the Mate's proposal card read
 * the same picks, so a value changed in one shows in the other.
 */
import { crewValuesOf, type CrewValues } from "@t3tools/client-runtime/zerops/crew/crewValues";
import type { CrewRun, EnvironmentId } from "@t3tools/contracts";
import { useCallback } from "react";
import { create } from "zustand";

interface CrewValuesState {
  readonly picked: ReadonlyMap<EnvironmentId, Partial<CrewValues>>;
  readonly pick: (environmentId: EnvironmentId, values: Partial<CrewValues>) => void;
}

const useCrewValuesStore = create<CrewValuesState>()((set) => ({
  picked: new Map(),
  pick: (environmentId, values) =>
    set((state) => {
      const next = new Map(state.picked);
      next.set(environmentId, { ...next.get(environmentId), ...values });
      return { picked: next };
    }),
}));

/** One Mate's crew values: what was picked here over its last run's. */
export function useCrewValues(
  environmentId: EnvironmentId,
  lastRun: CrewRun | null,
): readonly [CrewValues, (values: Partial<CrewValues>) => void] {
  const picked = useCrewValuesStore((state) => state.picked.get(environmentId));
  const pick = useCrewValuesStore((state) => state.pick);
  return [{ ...crewValuesOf(lastRun), ...picked }, (values) => pick(environmentId, values)];
}

/** Any Mate's crew values, as `useCrewValues` reads them for one: where a surface lists many crews. */
export function useCrewValuesOf(): (
  environmentId: EnvironmentId,
  lastRun: CrewRun | null,
) => CrewValues {
  const picked = useCrewValuesStore((state) => state.picked);
  return useCallback(
    (environmentId, lastRun) => ({ ...crewValuesOf(lastRun), ...picked.get(environmentId) }),
    [picked],
  );
}
