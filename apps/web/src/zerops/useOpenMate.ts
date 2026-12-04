/**
 * Opening a Mate: its conversation, wherever the ask came from — its row in the left menu, the
 * jump box and its toast's *Open*, a project's page, an ask handed to it.
 *
 * Every door enters the Mate's page. That page's one machine decides whether to hand over to an
 * existing conversation, offer sign-in, prepare the first conversation for an operator, or wait
 * for one as a watcher. The menu never guesses from the partial conversations it happens to hold.
 *
 * A Mate whose conversation cannot be opened yet opens its own view (`/mate/$projectId`), never the
 * projects screen (the owner, 2026-09-30: "all of the sudden when I now try to open Quinn or Wren it
 * just throws me at /zerops page"): its link not made in this tab yet, or being made again, its
 * environment's conversations not read yet, the listing not holding it yet. The view says what it
 * waits for and connects it, as the projects screen's Connect would, then hands over to its
 * conversation; one that cannot be opened — gone, replaced, refused — says why there.
 *
 * `then` is told which conversation opened — its thread, or the one a Mate with none starts — for
 * what the caller opens beside it (its menu's *Crew*, the Crew tab, an ask written in its
 * composer). Where the Mate's own view waits, the view tells it once it hands over (`mateOpening`).
 *
 * A Mate on its way off Zerops (`mateDeletionOf`: HQ's deletion of it runs, or Zerops deletes its
 * project) does not open, from any door, on any device: its row says *Deleting…*, and what it held
 * is going with it.
 *
 * A Mate still in its first minutes (`mateComing`) opens its own view, where it comes up and hands
 * over to its conversation once it is up (the owner, 2026-09-29).
 */
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";

import { mateDeletionOf, mateDeletionOfProject, mateGoing } from "@t3tools/client-runtime/data";
import { hqPlacementsAtom } from "../state/zerops";
import { awaitMateConversation } from "./mateOpening";
import { matePageDoor, type MatePageDoor } from "./matePageOpening";
import { newMateView } from "./newMate";
import type { WorkSearch } from "./mainViewSwitch";
import { useZeropsDetailCandidates } from "./useZeropsCandidates";

/** Opens a Mate — its row, or its project where the caller holds no row — as every door does. */
export type OpenMate = (
  mate: ZeropsCandidate | { readonly projectId: string },
  then?: (conversation: ScopedThreadRef) => void,
  search?: WorkSearch,
) => MatePageDoor["kind"];

export function useOpenMate(): OpenMate {
  const router = useRouter();
  const { listing } = useZeropsDetailCandidates();
  const placements = useAtomValue(hqPlacementsAtom);
  return useCallback<OpenMate>(
    (mate, then, search) => {
      const projectId = "key" in mate ? mate.project.id : mate.projectId;
      const candidate =
        "key" in mate
          ? mate
          : heldCandidates(listing).rows.find((row) => row.project.id === projectId);
      // What an earlier door asked of its view is this door's to replace, whatever opens.
      awaitMateConversation(projectId, undefined);
      // Who reads does not change whether it opens: no viewer is asked.
      const deletion =
        candidate === undefined
          ? mateDeletionOf({
              operation: placements?.get(projectId)?.operation,
              status: undefined,
            })
          : mateDeletionOfProject(candidate.project);
      const opening = matePageDoor({ going: mateGoing(deletion) });
      switch (opening.kind) {
        case "going":
          break;
        case "page": {
          // It waits there for its conversation, and tells `then` once it hands over.
          awaitMateConversation(projectId, then);
          const view = newMateView(projectId);
          if (
            router.buildLocation(view).pathname !== router.state.location.pathname ||
            search !== undefined
          )
            void router.navigate({ ...view, ...(search === undefined ? {} : { search }) });
          break;
        }
      }
      return opening.kind;
    },
    [listing, placements, router],
  );
}
