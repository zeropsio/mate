/**
 * A Mate's open Drafts as HQ's navigation lists them now; `null` until HQ has said them, and while
 * its link is down, so a Draft is never called closed from an old list. Reads nothing on its own.
 */
import { useAtomValue } from "@effect/atom-react";
import { shownHqAppChangesAtom, shownHqNavigationAtom } from "@t3tools/client-runtime/data";
import { mateOpenDrafts, type MateOpenDraft } from "@t3tools/client-runtime/zerops/projectFlow";
import { useMemo } from "react";

import type { ZeropsMateIdentity } from "./mateIdentities";

export function useMateOpenDrafts(
  mate: Pick<ZeropsMateIdentity, "projectId" | "groupId"> | undefined,
): ReadonlyArray<MateOpenDraft> | null {
  const { projectId, groupId } = mate ?? {};
  const live = useAtomValue(shownHqNavigationAtom, (read) => read.link.kind === "live");
  const changes = useAtomValue(shownHqAppChangesAtom, (every) =>
    groupId === undefined ? undefined : every[groupId],
  );
  return useMemo(
    () =>
      !live || changes === undefined || projectId === undefined
        ? null
        : mateOpenDrafts(changes, projectId),
    [changes, live, projectId],
  );
}
