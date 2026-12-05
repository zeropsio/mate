import { useAtomValue } from "@effect/atom-react";
import {
  hqMateOverviewAtom,
  menuFaceOf,
  shownHqMateIdentitiesAtom,
} from "@t3tools/client-runtime/data";

import { useAccountOrgId } from "~/zerops/accountData";
import { mateActivityAtom } from "~/zerops/mateActivityAtoms";
import { useHqProjectPerson } from "~/zerops/useZeropsMateOwners";

export function useMateConfigurationReading(projectId: string) {
  const orgId = useAccountOrgId();
  const identity = useAtomValue(shownHqMateIdentitiesAtom, (identities) => identities[projectId]);
  const state = useAtomValue(mateActivityAtom(projectId), menuFaceOf);
  const person = useHqProjectPerson(projectId);
  const version = useAtomValue(
    hqMateOverviewAtom(projectId),
    (answer) => answer?.identity?.serverVersion,
  );
  const face = {
    tint: identity?.tint ?? "slate",
    shape: identity?.shape,
    state,
  } as const;
  const owner = identity?.automated
    ? "Automated"
    : person?.mine
      ? "Yours"
      : person?.owner
        ? person.owner.called + "’s"
        : undefined;
  return { orgId, identity, face, person, owner, version };
}
