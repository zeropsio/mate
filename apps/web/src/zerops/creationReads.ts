/**
 * What keeps the reads a pressed Create or Add waits on from coming, in the words the menu says it
 * with: HQ's outage for the names, Zerops' silence for the person's rights and the places.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqListNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { useClientSettings } from "../hooks/useSettings";
import { useHqOutage } from "./hqNavigation";
import { useAccountTrouble } from "./inventoryContext";
import { UNANSWERED } from "./inventoryTrouble.logic";

export interface CreationReadsTrouble {
  readonly line: string;
  /** No answer is coming for now: the press is let go. Otherwise it waits on, and this says why. */
  readonly ends: boolean;
}

export function useCreationReadsTrouble(): CreationReadsTrouble | undefined {
  const outage = useHqOutage(
    useAtomValue(shownHqListNavigationAtom),
    useClientSettings((settings) => settings.timestampFormat),
  );
  const silent = useAccountTrouble()?.unanswered ?? false;
  // Reconnecting is over in a moment: the press's own spinner says it.
  const line =
    (outage?.kind === "syncing" ? undefined : outage?.line) ?? (silent ? UNANSWERED : undefined);
  const ends = outage?.kind !== "slow";
  return useMemo(() => (line === undefined ? undefined : { line, ends }), [line, ends]);
}
