import { EnvironmentId } from "@t3tools/contracts";
import type { MateShapeId, MateTintId } from "@t3tools/shared/brand";
import { useParams } from "@tanstack/react-router";

import { useRecordedMateFaces } from "./mateFaces";
import { zeropsMateAt } from "./mateIdentities";
import { usePaintedOwnChief } from "./ownChief";
import { useZeropsMateDirectory } from "./useZeropsMates";

/** Who looks out of the game's bar: a Mate by its shape and colour, or the product's mark. */
export type DoomWearer = { readonly shape: MateShapeId; readonly tint: MateTintId } | null;

/** The Mate whose conversation is open; the mark where none is, and for the Chief, whose face it is. */
export function useDoomWearer(): DoomWearer {
  const { environmentId, projectId } = useParams({ strict: false });
  const directory = useZeropsMateDirectory();
  const faces = useRecordedMateFaces();
  const chief = usePaintedOwnChief();
  const at =
    environmentId === undefined ? null : zeropsMateAt(directory, EnvironmentId.make(environmentId));
  const mate =
    at?.kind === "mate" ? at.mate : projectId === undefined ? undefined : faces[projectId];
  if (mate === undefined || mate.projectId === chief) return null;
  return { shape: mate.shape, tint: mate.tint };
}
