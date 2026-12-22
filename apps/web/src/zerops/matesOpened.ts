/**
 * The Mates this viewer last opened here, newest first, by project: the jump box lists them in
 * this order. Kept in this browser, under the signed-in account's key, and never sent anywhere.
 * When a conversation was last read (`threadLastVisitedAtById`) is not when it was opened: it holds
 * the time of the turn that was read.
 */
import { useAtomValue } from "@effect/atom-react";
import { ForwardCompatibleArray } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { storedValue } from "../lib/storedState";
import { useOpenMate } from "../threadRoutes";
import { zeropsMateAt } from "./mateIdentities";
import { zeropsMatesAtom } from "./useZeropsMates";

const matesOpenedPreference = storedValue(
  "mate:zerops:mates-opened",
  ForwardCompatibleArray(Schema.String),
  [],
);

/** More than the box ever lists, so a Mate gone from the menu costs it no row. */
const KEPT = 20;

export function withMateOpened(
  opened: ReadonlyArray<string>,
  projectId: string,
): ReadonlyArray<string> {
  return [projectId, ...opened.filter((entry) => entry !== projectId)].slice(0, KEPT);
}

export function useMatesOpened(): ReadonlyArray<string> {
  return matesOpenedPreference.useValue()[0];
}

/**
 * Keeps the Mate the page shows as the last opened. Its own page names its project; its
 * conversation names only its environment, which the directory resolves once it is read.
 */
export function useRecordMateOpened(): void {
  const { environmentId, projectId: ownPage } = useOpenMate();
  const mates = useAtomValue(zeropsMatesAtom);
  const at = environmentId === null ? null : zeropsMateAt(mates, environmentId);
  const projectId = ownPage ?? (at?.kind === "mate" ? at.mate.projectId : undefined);
  const [, setOpened] = matesOpenedPreference.useValue();
  useEffect(() => {
    if (projectId !== undefined) setOpened((opened) => withMateOpened(opened, projectId));
  }, [projectId, setOpened]);
}
