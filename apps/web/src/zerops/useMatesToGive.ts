/**
 * The Mates files shared to the app can go to (`sharedFiles.ts`): every Mate of the account but one
 * being deleted, the viewer's own first, whatever the menu shows of them now (`Mine`, a phone's
 * closed menu, the settings' own). `candidate` is what Zerops holds of one, absent until it has
 * said.
 */
import { useAtomValue } from "@effect/atom-react";
import {
  isListedMateProject,
  shownHqMateDirectoryAtom,
  shownHqMateIdentitiesAtom,
} from "@t3tools/client-runtime/data";
import { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useMateRows } from "./useMateRows";
import { useMatesActivity } from "./useZeropsAgentActivity";
import { useHeldZeropsCandidates } from "./useZeropsCandidates";
import { useZeropsMateOwners } from "./useZeropsMateOwners";

export function useMatesToGive() {
  const identities = useAtomValue(shownHqMateIdentitiesAtom);
  const directory = useAtomValue(shownHqMateDirectoryAtom);
  const candidates = useHeldZeropsCandidates();
  const rows = useMateRows();
  const activities = useMatesActivity();
  const ownerOf = useZeropsMateOwners();
  return useMemo(() => {
    const mates = Object.values(identities)
      .filter(
        ({ projectId }) =>
          isListedMateProject(directory, { id: projectId }) && rows[projectId]?.deleting !== true,
      )
      .map(({ projectId, environmentId, name, tint, shape, project }) => ({
        projectId,
        environmentId,
        name,
        tint,
        shape,
        projectName: project,
        candidate: candidates.find((row) => row.project.id === projectId),
        activity:
          environmentId === undefined
            ? undefined
            : activities.ofEnvironment(EnvironmentId.make(environmentId)),
        owner: ownerOf({ project: { id: projectId } }),
        connected: rows[projectId]?.up === true,
      }));
    const own = mates.filter((mate) => mate.owner?.isViewer === true);
    const others = mates.filter((mate) => mate.owner?.isViewer !== true);
    return [...own, ...others];
  }, [activities, candidates, directory, identities, ownerOf, rows]);
}
