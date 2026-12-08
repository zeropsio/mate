/**
 * A project's current Mate (`currentMate`, navigation invariant I2) as every surface outside its
 * conversation reads it: the Board, the project page, a place's and a change's page. The one place
 * its inputs are gathered from what the client already holds.
 */
import { projectMates, type ProjectMate } from "@t3tools/client-runtime/data/projections/mate";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "~/zerops/accountData";
import { useAtomValue } from "@effect/atom-react";
import { currentMate, shownHqPersonFactsAtom } from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { viewerMates } from "./SidebarProjectRow.logic";
import { useUiStateStore } from "../../uiStateStore";
import type { ZeropsMateIdentity } from "../../zerops/mateIdentities";
import { useZeropsMateDirectory } from "../../zerops/useZeropsMates";
import { useZeropsMateOwners } from "../../zerops/useZeropsMateOwners";

const NO_PROJECT_MATES = Atom.make<ReadonlyArray<ProjectMate> | undefined>(undefined);

export interface CurrentMate {
  readonly environmentId: EnvironmentId;
  readonly mate: ZeropsMateIdentity;
}

/**
 * The project's current Mate where the directory names it; undefined where there is none (I6) or
 * its name and face are not known yet, so a surface never wears a guessed face.
 *
 * @param route the Mate a Mate page names, by its project or its menu key (Mate settings'
 *   `mate`); undefined on every other page
 */
export function useCurrentMate(
  groupId: string,
  route: string | undefined,
): CurrentMate | undefined {
  const orgId = useAccountOrgId();
  const mates = useProjection(
    projectMates,
    orgId === null ? null : { orgId, groupId },
    NO_PROJECT_MATES,
  );
  const directory = useZeropsMateDirectory();
  const ownerOf = useZeropsMateOwners();
  const personFacts = useAtomValue(shownHqPersonFactsAtom);
  const visits = useUiStateStore((state) => state.threadLastVisitedAtById);
  return useMemo(() => {
    const members = mates ?? [];
    const known = new Map<string, CurrentMate>();
    for (const [environmentId, mate] of directory) {
      if (mate?.projectId !== undefined && !known.has(mate.projectId)) {
        known.set(mate.projectId, { environmentId, mate });
      }
    }
    const listed = members.flatMap((member) =>
      member.placement === null || member.projectId === null ? [] : [member.projectId],
    );
    const coming = members.flatMap((member) =>
      member.placement === null ? [{ projectId: member.projectId ?? member.key }] : [],
    );
    const named =
      route === undefined
        ? undefined
        : (members.find((member) => member.key === route || member.projectId === route)
            ?.projectId ?? undefined);
    const projectId = currentMate(
      listed.map((each) => ({ projectId: each, environmentId: known.get(each)?.environmentId })),
      named !== undefined && listed.includes(named) ? named : undefined,
      visits,
      viewerMates(
        listed.map((each) => ({ projectId: each, owner: ownerOf({ project: { id: each } }) })),
        personFacts,
        coming,
      ),
    );
    return projectId === undefined ? undefined : known.get(projectId);
  }, [mates, route, directory, ownerOf, personFacts, visits]);
}
