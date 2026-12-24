/**
 * What keeps the reads a pressed Create or Add waits on from coming, in the words the menu says it
 * with: HQ's outage for the Mates' names and the recipe, Zerops' silence for the person's rights
 * and the places. A source the press does not wait on never ends it.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqListNavigationAtom } from "@t3tools/client-runtime/data";
import { useMemo } from "react";

import { useClientSettings } from "../hooks/useSettings";
import { useHqOutage, type HqOutage } from "./hqNavigation";
import { useAccountTrouble } from "./inventoryContext";
import { UNANSWERED } from "./inventoryTrouble.logic";

export interface CreationReadsTrouble {
  readonly line: string;
  /** No answer is coming for now: the press is let go. Otherwise it waits on, and this says why. */
  readonly ends: boolean;
}

/** What a press still waits on, by who answers it. */
export interface CreationReadsAwaited {
  readonly hq: boolean;
  readonly zerops: boolean;
}

export function creationReadsTrouble(
  awaited: CreationReadsAwaited,
  outage: HqOutage | null,
  zeropsSilent: boolean,
): CreationReadsTrouble | undefined {
  // Reconnecting is over in a moment: the press's own spinner says it.
  const hq = awaited.hq && outage !== null && outage.kind !== "syncing" ? outage : undefined;
  if (hq !== undefined && hq.kind !== "slow") return { line: hq.line, ends: true };
  if (awaited.zerops && zeropsSilent) return { line: UNANSWERED, ends: true };
  return hq === undefined ? undefined : { line: hq.line, ends: false };
}

export function useCreationReadsTrouble({
  hq,
  zerops,
}: CreationReadsAwaited): CreationReadsTrouble | undefined {
  const outage = useHqOutage(
    useAtomValue(shownHqListNavigationAtom),
    useClientSettings((settings) => settings.timestampFormat),
  );
  const silent = useAccountTrouble()?.unanswered ?? false;
  const trouble = creationReadsTrouble({ hq, zerops }, outage, silent);
  const line = trouble?.line;
  const ends = trouble?.ends ?? false;
  return useMemo(() => (line === undefined ? undefined : { line, ends }), [line, ends]);
}
