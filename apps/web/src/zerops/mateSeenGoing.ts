/**
 * The deletion this tab watched of the Mate whose conversation is open. HQ shows a deletion on the
 * project only until it releases the Mate's records, and Zerops drops the project from the listing
 * on the way: from then on nothing read names either, and only what was seen before tells a
 * deleted Mate from one the person lost access to. It says nothing of a deletion never seen here.
 */
import { mateDeletionOf, mateGoing, type MateRecovery } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { useState } from "react";

import { hqPlacementsAtom } from "../state/zerops";

export interface MateSeenGoing {
  /** The environment whose conversation is open. */
  readonly environmentId: string;
  /** Its project, kept once the listing that named it lets go. */
  readonly projectId: string | undefined;
  /** Its name while something still named it; undefined where nothing did. */
  readonly name: string | undefined;
  /** Being deleted now, or deleted: the records that said so are released. */
  readonly state: "deleting" | "deleted";
}

export function mateSeenGoing(
  held: MateSeenGoing | null,
  now: {
    readonly environmentId: string | null;
    readonly projectId: string | undefined;
    readonly name: string | undefined;
    readonly going: boolean;
    /** Whether HQ still places its project; null while HQ's placements are not read. */
    readonly placed: boolean | null;
  },
): MateSeenGoing | null {
  const { environmentId, projectId } = now;
  if (environmentId === null) return null;
  const seen = held?.environmentId === environmentId ? held : null;
  if (now.going) {
    const name = now.name ?? seen?.name;
    return seen?.state === "deleting" && seen.name === name && seen.projectId === projectId
      ? seen
      : { environmentId, projectId, name, state: "deleting" };
  }
  // A deletion that stopped leaves the Mate placed: it is not going any more.
  if (now.placed === true) return null;
  if (seen === null || now.placed === null || seen.state === "deleted") return seen;
  return { ...seen, state: "deleted" };
}

export function useMateSeenGoing(input: {
  readonly environmentId: string | null;
  readonly projectId: string | undefined;
  readonly name: string | undefined;
  readonly standing: MateRecovery["standing"];
}): MateSeenGoing | null {
  const { environmentId, name, standing } = input;
  const [held, setHeld] = useState<MateSeenGoing | null>(null);
  const projectId =
    input.projectId ?? (held?.environmentId === environmentId ? held.projectId : undefined);
  const placements = useAtomValue(hqPlacementsAtom);
  const placement = projectId === undefined ? undefined : placements?.get(projectId);
  const seen = mateSeenGoing(held, {
    environmentId,
    projectId,
    name,
    going: mateGoing(
      mateDeletionOf({
        operation: placement?.operation,
        status: standing.kind === "listed" ? standing.project.status : undefined,
      }),
    ),
    placed: placements === null ? null : placement !== undefined,
  });
  if (seen !== held) setHeld(seen);
  return seen;
}
