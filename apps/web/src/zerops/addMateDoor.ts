/**
 * What the web draws for Add a Mate and New project. A person who works on a project sees why a
 * refused door is disabled. The Add a Mate offer and the organization's `create_app` decide who may act.
 */
import { hqOfferWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqOfferState } from "@t3tools/shared/hqOffers";
import type { ProjectReach } from "@t3tools/shared/zeropsRoles";
import { useCallback } from "react";

import { useAddMateOffer, useHqStructure, useOrgOffers } from "./useHqOffers";
import { usePlatformCapabilities } from "./usePlatformCapabilities";

export const ASK_TO_ADD_MATES = "Ask an Owner or Admin to let you add Mates.";

export type AddMateDoor =
  /** `refused`: why the last Mate asked for was not added, said beside the press. */
  | { readonly kind: "offered"; readonly refused?: string }
  /** Theirs to want, and refused: drawn disabled, with why. */
  | { readonly kind: "off"; readonly why: string }
  /** Never theirs: they only read here. Not drawn. */
  | { readonly kind: "none" }
  /** HQ has not said yet: each surface keeps what it draws meanwhile. */
  | { readonly kind: "unknown" };

export function addMateDoor(
  input: { readonly reach: ProjectReach } & (
    | { readonly offer: HqOfferState; readonly setUpOffered: boolean }
    | { readonly createProject: HqOfferState }
  ),
): AddMateDoor {
  let why: string;
  if ("createProject" in input) {
    // Not read yet, or unreadable, is no refusal: the page it opens says which.
    if (input.createProject.kind !== "refused") return { kind: "offered" };
    why = input.createProject.reason;
  } else {
    if (input.offer.kind === "unknown") return { kind: "unknown" };
    // Set up Mate stands in its place: an Add would make a second project beside it.
    if (input.setUpOffered === true) return { kind: "none" };
    if (input.offer.kind === "allowed")
      return {
        kind: "offered",
        ...(input.offer.refused === undefined ? {} : { refused: input.offer.refused }),
      };
    // HQ's own sentence: a setup under way is no missing right.
    why = input.offer.kind === "refused" ? input.offer.reason : hqOfferWords(input.offer);
  }
  if (input.reach === "work" || input.reach === "administer") {
    return { kind: "off", why };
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

/** The organization's New project door, from the `create_app` verdict its page reads. */
export function useNewProjectDoor(): AddMateDoor {
  const { reach } = usePlatformCapabilities(null);
  return addMateDoor({ createProject: useOrgOffers()("create_app"), reach });
}
