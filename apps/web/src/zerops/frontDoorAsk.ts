import type {
  PlaceRowAction,
  PlaceRowRead,
  PlaceRowsRead,
} from "@t3tools/client-runtime/data/projections/place";
import { useCallback, useMemo } from "react";

import { useFixMates } from "./fixMates";
import { useAskMate } from "./useAskMate";

/** A place whose parts answer with none named the one people open, and the ask that names it. */
export const FRONT_DOOR_ASK_WORDS = {
  ask: (mate: string) => `Ask ${mate} to pick the front door`,
  /** Where the reader has no Mate in the project: who names it, as HQ's findings say it. */
  noMate: "A Mate of this project picks the front door",
  /** What the ask leaves in its Mate's composer. */
  prompt: (place: string, parts: ReadonlyArray<string>) =>
    `${place} answers at several parts (${parts.join(", ")}) and none is named the one people open. Ask me which part people open, then name it as the front door.`,
} as const;

/**
 * A place row whose parts answer with none named the one people open (`unnamedDoor`), as the
 * reader can act on it: the ask that has their own Mate in the project pick the front door, or,
 * with none of theirs there, who picks it. Every other row as it is.
 */
export function withFrontDoorAsk(
  row: PlaceRowRead,
  mate: { readonly mateProjectId: string; readonly name: string } | undefined,
): PlaceRowRead {
  const unnamed = row.unnamedDoor;
  if (unnamed === undefined || row.action !== undefined) return row;
  if (mate === undefined)
    return {
      ...row,
      unnamedDoor: { ...unnamed, said: `${unnamed.said}. ${FRONT_DOOR_ASK_WORDS.noMate}` },
    };
  return {
    ...row,
    action: {
      kind: "askFrontDoor",
      label: FRONT_DOOR_ASK_WORDS.ask(mate.name),
      offered: true,
      ask: {
        mateProjectId: mate.mateProjectId,
        prompt: FRONT_DOOR_ASK_WORDS.prompt(row.name, unnamed.parts),
      },
    },
  };
}

/**
 * One application's place rows with the ask that picks a front door where several parts answer
 * (`withFrontDoorAsk`), asking the person's own Mate in the project they last talked to, as a
 * failing place asks it (`useFixMates`); and the press, which writes that Mate's composer.
 */
export function useFrontDoorAsk(groupId: string): {
  readonly rows: (read: PlaceRowsRead) => PlaceRowsRead;
  readonly ask: (action: PlaceRowAction) => void;
} {
  const fixer = useFixMates({ projectId: groupId, groupId })[0];
  const askMate = useAskMate();
  const rows = useCallback(
    (read: PlaceRowsRead): PlaceRowsRead =>
      read.read === "known"
        ? { ...read, rows: read.rows.map((row) => withFrontDoorAsk(row, fixer)) }
        : read,
    [fixer],
  );
  const ask = useCallback(
    (action: PlaceRowAction) => {
      if (action.ask !== undefined)
        askMate(action.ask.mateProjectId, action.ask.prompt, { send: false });
    },
    [askMate],
  );
  return useMemo(() => ({ rows, ask }), [rows, ask]);
}
