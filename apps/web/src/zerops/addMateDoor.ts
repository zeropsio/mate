/**
 * What the web draws for Add a Mate and New project. A person who works on a project sees why a
 * refused door is disabled. The Add a Mate offer and the New project capability decide who may act.
 */
import { roleOffers } from "@t3tools/client-runtime/data";
import type { HqOfferState } from "@t3tools/shared/hqOffers";
import type { ProjectReach } from "@t3tools/shared/zeropsRoles";
import { useCallback } from "react";

import { useAddMateOffer, useHqStructure } from "./useHqOffers";
import { usePlatformCapabilities } from "./usePlatformCapabilities";

export const ASK_TO_ADD_MATES = "Ask an Owner or Admin to let you add Mates.";
export const ASK_TO_CREATE_PROJECTS = "Ask an Owner or Admin to let you create projects.";

export type AddMateDoor =
  | { readonly kind: "offered" }
  /** Theirs to want, and refused: drawn disabled, with why. */
  | { readonly kind: "off"; readonly why: string }
  /** Never theirs: they only read here. Not drawn. */
  | { readonly kind: "none" }
  /** HQ has not said yet: each surface keeps what it draws meanwhile. */
  | { readonly kind: "unknown" };

export function addMateDoor(
  input: { readonly reach: ProjectReach } & (
    | { readonly offer: HqOfferState; readonly setUpOffered: boolean }
    | { readonly createProject: boolean }
  ),
): AddMateDoor {
  const creatingProject = "createProject" in input;
  if (creatingProject) {
    if (input.createProject) return { kind: "offered" };
  } else {
    if (input.offer.kind === "unknown") return { kind: "unknown" };
    // Set up Mate stands in its place: an Add would make a second project beside it.
    if (input.setUpOffered === true) return { kind: "none" };
    if (input.offer.kind === "allowed") return { kind: "offered" };
  }
  if (input.reach === "work" || input.reach === "administer") {
    return { kind: "off", why: creatingProject ? ASK_TO_CREATE_PROJECTS : ASK_TO_ADD_MATES };
  }
  return { kind: "none" };
}

/** A project's {@link AddMateDoor}, by its application's id. */
export function useAddMateDoor(): (groupId: string) => AddMateDoor {
  const offer = useAddMateOffer();
  const structure = useHqStructure();
  const { reach } = usePlatformCapabilities(null);
  return useCallback(
    (groupId) =>
      addMateDoor({
        offer: offer(groupId),
        reach,
        setUpOffered: structure?.apps.find((app) => app.id === groupId)?.setUpOffered === true,
      }),
    [offer, structure, reach],
  );
}

/** The organization's New project door, from the same capabilities its press reads. */
export function useNewProjectDoor(): AddMateDoor {
  const capabilities = usePlatformCapabilities(null);
  return addMateDoor({
    createProject: roleOffers(capabilities).newProject,
    reach: capabilities.reach,
  });
}
