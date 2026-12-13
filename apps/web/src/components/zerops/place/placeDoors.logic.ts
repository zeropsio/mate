/**
 * Which of a place's doors a line that names it offers (an overview card, the project page): its
 * Sites where it serves at an address, as its Vault is offered by `placeVaultOf`. A Git target, a
 * tier not added yet and a place nothing is deployed to have no Sites: a door to nothing is not
 * shown.
 *
 * Pure: no React.
 */
import type { PlaceLine } from "../projects/projectCard.logic";
import { firstAddress } from "@t3tools/client-runtime/zerops/addressFirst";

/** A place whose Sites a door opens: which of its project's places, by its Zerops project. */
export interface PlaceSitesDoor {
  readonly groupId: string;
  readonly kind: PlaceLine["kind"];
  readonly projectId: string;
}
/** A Mate whose Sites a door opens: its main's previews, by its Zerops project. */
export interface MateSitesDoor {
  readonly groupId: string;
  readonly mateProjectId: string;
}

/** A place line's Sites, where it has any. */
export function placeSitesOf(
  line: Pick<PlaceLine, "projectId" | "git" | "kind" | "addresses" | "nothingDeployed">,
  groupId: string,
): PlaceSitesDoor | undefined {
  return line.projectId === undefined ||
    line.git !== undefined ||
    firstAddress(line.addresses, { kind: "application" }) === undefined
    ? undefined
    : { groupId, kind: line.kind, projectId: line.projectId };
}
