/** Who else could reach a Mate's computers: read for the Your computers tab from the project's people. */
import type { EnvironmentId } from "@t3tools/contracts";

import { useZeropsMate } from "../../zerops/useZeropsMates";
import { useOthersAtWork } from "./projects/ProjectPeople";

/**
 * Who else can work in the project a Mate stands in, so can enter its server through Zerops, and
 * where the project's access is changed; no place until the Mate and its app are known.
 */
export function useOthersNearComputers(environmentId: EnvironmentId): {
  readonly names: ReadonlyArray<string> | "unreadable" | undefined;
  /** Somebody else is on the project without working in it. */
  readonly kept: boolean;
  readonly access: { readonly groupId: string } | undefined;
  /** The Mate's own project and the name of the one it belongs to, as HQ has them. */
  readonly projectId: string | undefined;
  readonly projectName: string | undefined;
} {
  const at = useZeropsMate(environmentId);
  const { groupId, projectId, project } = at.kind === "mate" ? at.mate : {};
  const others = useOthersAtWork(projectId);
  const read = typeof others === "object" ? others : undefined;
  return {
    names: read?.names ?? (others === "unreadable" ? others : undefined),
    kept: read?.kept === true,
    projectId,
    projectName: project,
    access: groupId === undefined || projectId === undefined ? undefined : { groupId },
  };
}
