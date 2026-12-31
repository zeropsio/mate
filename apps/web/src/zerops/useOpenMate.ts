/**
 * Opening a Mate: its conversation, wherever the ask came from — its row in the left menu, the
 * jump box and its toast's *Open*, a project's page, an ask handed to it.
 *
 * Every door asks the Mate's page. That page's one machine (`advanceMatePageOpening`) decides
 * whether to hand over to an existing conversation, offer sign-in, prepare the first conversation
 * for an operator, or wait for one as a watcher. The door gives that machine what it holds
 * (`matePageDoor`): where the machine hands over at once — a return to a conversation this tab
 * holds, or one HQ names in a Mate with nothing in its way — the door opens that conversation
 * without the page's route between, as the page would a frame later, so the conversation on screen
 * and the ones kept beside it stay mounted; anything else enters the page. The menu never guesses
 * from the partial conversations it happens to hold.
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
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { heldCandidates } from "@t3tools/client-runtime/zerops/projections";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { RegistryContext } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import type { AtomRegistry } from "effect/reactivity";
import { useCallback, useContext, useLayoutEffect, useState } from "react";

import {
  heldProjectServicesAtom,
  mateBirthReadOf,
  mateConversationEnvironment,
  mateDeletionOf,
  mateDeletionOfProject,
  mateGoing,
  sharedBirthsAtom,
  shownHqMateDirectoryAtom,
  shownHqProjectPeopleAtom,
  shownMateVisibilityAtom,
} from "@t3tools/client-runtime/data";
import { isChief } from "@t3tools/client-runtime/zerops/chief";
import { UNKNOWN_MATE_SIGN_IN } from "@t3tools/client-runtime/zerops/mateSignIn";
import { readThreadShells } from "../state/entities";
import { environmentThreadHeldAtom } from "../state/threads";
import { hqMainChatsAtom, hqPlacementsAtom } from "../state/zerops";
import { buildThreadRouteParams } from "../threadRoutes";
import { readMateLink } from "./accountEnvironments";
import { creationsHeld } from "./creations";
import { zeropsMateAt } from "./mateIdentities";
import { awaitMateConversation } from "./mateOpening";
import {
  matePageDoor,
  matePrimaryThread,
  type MatePageDoor,
  type OpeningEvidence,
} from "./matePageOpening";
import { newMateView } from "./newMate";
import { openTiming } from "@t3tools/client-runtime/zerops/openTiming";
import { useZeropsDetailCandidates } from "./useZeropsCandidates";
import { zeropsMatesAtom } from "./useZeropsMates";
import { useZeropsSession } from "./ZeropsSessionProvider";

const candidateOf = (
  listing: ReturnType<typeof useZeropsDetailCandidates>["listing"],
  projectId: string,
) => heldCandidates(listing).rows.find((row) => row.project.id === projectId);

const deletionOf = (
  registry: AtomRegistry.AtomRegistry,
  candidate: ZeropsCandidate | undefined,
  projectId: string,
) =>
  candidate === undefined
    ? mateDeletionOf({
        operation: registry.get(hqPlacementsAtom)?.get(projectId)?.operation,
        status: undefined,
      })
    : mateDeletionOfProject(candidate.project);

/**
 * What the door holds for the page's machine, read at the press and demanding nothing: a
 * conversation's words only where this tab holds them now (the one on screen, or one left within
 * its grace, as the page's own first read of it would paint them), never a read started to find out. What the door cannot
 * read is left unproven: anything that may take the page (a deletion, a refusal HQ or Zerops holds,
 * a Chief to register, a birth or a creation of this tab) reads `blocked`, and its link is never
 * claimed, so only a conversation known already opens from here.
 */
function doorEvidence(
  registry: AtomRegistry.AtomRegistry,
  candidate: ZeropsCandidate | undefined,
  projectId: string,
  personId: string | undefined,
): OpeningEvidence | null {
  // The environment the page would open: its link (its machine) first, else its connected row's.
  const environmentId = mateConversationEnvironment(
    readMateLink(registry, { key: candidate?.key ?? projectId, project: { id: projectId } }),
    candidate,
  );
  const hqMain = registry.get(hqMainChatsAtom)[projectId]?.chat;
  const thread =
    matePrimaryThread(environmentId, readThreadShells(), hqMain) ??
    (environmentId === null && hqMain !== undefined
      ? scopeThreadRef(hqMain.environmentId, hqMain.threadId)
      : null);
  if (thread === null) return null;
  const births = personId === undefined ? null : registry.get(sharedBirthsAtom(personId));
  const fromBirth =
    births === null || mateBirthReadOf(births, projectId).kind !== "none" || creationsHeld();
  // A Chief may take the page to be registered (`chiefRegistrationOffered`), never the person's own
  // registered one: its press opened its conversation through the page, a second mount of the
  // pane and some 300 ms more than any other Mate's.
  const directory = registry.get(shownHqMateDirectoryAtom);
  const chief =
    (candidate !== undefined && isChief(candidate.project)) ||
    directory.chiefProjectIds.includes(projectId);
  const ownChief =
    directory.myChief.kind === "present" && directory.myChief.projectId === projectId;
  const blocked =
    deletionOf(registry, candidate, projectId).kind !== "none" ||
    (chief && !ownChief) ||
    registry.get(heldProjectServicesAtom(projectId)).unavailableReason !== undefined ||
    registry.get(shownHqProjectPeopleAtom)[projectId]?.keyRefused === true ||
    registry.get(shownHqProjectPeopleAtom)[projectId]?.elsewhereSince !== undefined ||
    registry.get(shownMateVisibilityAtom(projectId)) === "listed";
  return {
    route: blocked ? "blocked" : "loading",
    project: null,
    listed: false,
    thread,
    detailReady: false,
    held:
      !fromBirth && registry.get(environmentThreadHeldAtom(thread.environmentId, thread.threadId)),
    ahead: fromBirth || hqMain === undefined ? null : thread,
    emptyConversation: false,
    named: zeropsMateAt(registry.get(zeropsMatesAtom), thread.environmentId).kind === "mate",
    authSettled: false,
    write: undefined,
    signIn: UNKNOWN_MATE_SIGN_IN,
  };
}

/** Where a press on the Mate leads: its conversation where it is known now, else its page. */
function readDoor(
  registry: AtomRegistry.AtomRegistry,
  candidate: ZeropsCandidate | undefined,
  projectId: string,
  personId: string | undefined,
) {
  const going = mateGoing(deletionOf(registry, candidate, projectId));
  const evidence = going ? null : doorEvidence(registry, candidate, projectId, personId);
  return { opening: matePageDoor({ going, evidence }), held: evidence?.held === true };
}

/**
 * The conversation an address of a Mate's page opens in the page's place, as a press would: read
 * once, as the address is entered. `null` leaves it to the page. `then` is told the conversation
 * once, by the page where it has to come up first.
 */
export function useKnownMateConversation(
  projectId: string,
  then?: (conversation: ScopedThreadRef) => void,
): ScopedThreadRef | null {
  const registry = useContext(RegistryContext);
  const personId = useZeropsSession().user?.id;
  const { listing } = useZeropsDetailCandidates();
  const [known] = useState(() => {
    const { opening } = readDoor(registry, candidateOf(listing, projectId), projectId, personId);
    return opening.kind === "conversation" ? opening.thread : null;
  });
  // A layout effect: the page hands over in a plain one, and tells the conversation once.
  useLayoutEffect(() => {
    if (then === undefined) return;
    if (known === null) awaitMateConversation(projectId, then);
    else then(known);
  }, [known, projectId, then]);
  return known;
}

/** Opens a Mate — its row, or its project where the caller holds no row — as every door does. */
export type OpenMate = (
  mate: ZeropsCandidate | { readonly projectId: string },
  then?: (conversation: ScopedThreadRef) => void,
) => MatePageDoor["kind"];

export function useOpenMate(): OpenMate {
  const router = useRouter();
  const registry = useContext(RegistryContext);
  const personId = useZeropsSession().user?.id;
  const { listing } = useZeropsDetailCandidates();
  return useCallback<OpenMate>(
    (mate, then) => {
      const projectId = "key" in mate ? mate.project.id : mate.projectId;
      const candidate = "key" in mate ? mate : candidateOf(listing, projectId);
      // What an earlier door asked of its view is this door's to replace, whatever opens.
      awaitMateConversation(projectId, undefined);
      // Who reads does not change whether it opens: no viewer is asked.
      const { opening, held } = readDoor(registry, candidate, projectId, personId);
      switch (opening.kind) {
        case "going":
          break;
        case "conversation": {
          if (!held) openTiming.mark({ kind: "door", projectId });
          then?.(opening.thread);
          const view = {
            to: "/$environmentId/$threadId" as const,
            params: buildThreadRouteParams(opening.thread),
          };
          if (router.buildLocation(view).pathname !== router.state.location.pathname)
            void router.navigate(view);
          break;
        }
        case "page": {
          // It waits there for its conversation, and tells `then` once it hands over. Its open is
          // timed from this press; a Mate still being born is a birth, not an open.
          const view = newMateView(projectId);
          const onView = router.buildLocation(view).pathname === router.state.location.pathname;
          awaitMateConversation(projectId, then, onView);
          const births = personId === undefined ? null : registry.get(sharedBirthsAtom(personId));
          if (births === null || mateBirthReadOf(births, projectId).kind !== "open")
            openTiming.mark({ kind: "door", projectId });
          if (!onView) void router.navigate(view);
          break;
        }
      }
      return opening.kind;
    },
    [listing, personId, registry, router],
  );
}
