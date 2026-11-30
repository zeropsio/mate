/**
 * *Set up a crew*'s draft, kept for the signed-in account per Mate until the
 * crew starts or the person drops it: the goal as written, across a closed
 * tab, a closed page and a reload. Who is on the crew needs no keeping here —
 * each pick is written to the Mate's crew home as it is made.
 *
 * Storage can hold anything at all: what doesn't read as a draft is none.
 */
import { CrewRunDraftKey, CrewRunFrom, type EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useCallback, useState } from "react";

import { readCrewSetupDraft, writeCrewSetupDraft } from "../draftStorage";

const CrewSetupSource = Schema.Struct({
  key: Schema.String,
  from: CrewRunFrom,
  /** The open Draft the card's first run works in. */
  draft: Schema.optionalKey(CrewRunDraftKey),
});
type CrewSetupSource = typeof CrewSetupSource.Type;

/** The goal as written and the conversation that asked for it, when opened from a card. */
const CrewSetupDraft = Schema.Struct({
  goal: Schema.String,
  source: Schema.optionalKey(CrewSetupSource),
});
type CrewSetupDraft = typeof CrewSetupDraft.Type;

const decodeDraft = Schema.decodeUnknownOption(CrewSetupDraft);

/** A stored draft, or `null` for anything that isn't one. */
export function crewSetupDraftOf(stored: unknown): CrewSetupDraft | null {
  const draft = decodeDraft(stored);
  return draft._tag === "Some" ? draft.value : null;
}

const readDraft = (environmentId: EnvironmentId): CrewSetupDraft | null =>
  crewSetupDraftOf(readCrewSetupDraft(environmentId));

/** A setup draft is kept for this Mate: its Crew tab opens on the setup. */
export const hasCrewSetupDraft = (environmentId: EnvironmentId): boolean =>
  readDraft(environmentId) !== null;

interface CrewSetupDraftState {
  /** The goal as written here; `null` while nothing was written in this draft. */
  readonly goal: string | null;
  readonly source: CrewSetupSource | undefined;
  readonly setGoal: (goal: string, source?: CrewSetupSource) => void;
  /** The crew started, or the person dropped the draft: nothing is kept any more. */
  readonly clear: () => void;
}

/** The Mate's setup draft for the signed-in account, kept as it changes; another Mate's is its own. */
export function useCrewSetupDraft(environmentId: EnvironmentId): CrewSetupDraftState {
  const [shown, setShown] = useState(() => ({
    environmentId,
    draft: readDraft(environmentId),
  }));
  if (shown.environmentId !== environmentId) {
    setShown({ environmentId, draft: readDraft(environmentId) });
  }
  const draft = shown.environmentId === environmentId ? shown.draft : null;
  const source = draft?.source;
  const setGoal = useCallback(
    (goal: string, proposed?: CrewSetupSource) => {
      const origin = proposed ?? source;
      const next: CrewSetupDraft = { goal, ...(origin === undefined ? {} : { source: origin }) };
      setShown({ environmentId, draft: next });
      writeCrewSetupDraft(environmentId, next);
    },
    [environmentId, source],
  );
  const clear = useCallback(() => {
    setShown({ environmentId, draft: null });
    writeCrewSetupDraft(environmentId, null);
  }, [environmentId]);
  return { goal: draft?.goal ?? null, source, setGoal, clear };
}
