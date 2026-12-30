import { mateSigners } from "@t3tools/client-runtime/data/projections/mate";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useAccountOrgId, useProjection } from "../../zerops/accountData";
import type { ZeropsMateAt } from "../../zerops/mateIdentities";
import { useZeropsSessionOptional } from "../../zerops/sessionContext";
import { useMateConversationOffers, useMateReadOnly } from "../../zerops/useMateReadOnly";
import { useEnvironmentProjectRef } from "../../zerops/useZeropsFeeds";
import { useHqProjectPerson } from "../../zerops/useZeropsMateOwners";

const NO_SIGNERS = Atom.make<ReturnType<typeof mateSigners.derive>>(undefined);

export function useConversationAccess(environmentId: EnvironmentId, mate: ZeropsMateAt) {
  const project = useEnvironmentProjectRef(environmentId);
  const person = useHqProjectPerson(project?.projectId ?? "");
  const orgId = useAccountOrgId();
  const hqSigners = useProjection(
    mateSigners,
    orgId === null || project === null ? null : { orgId, projectId: project.projectId },
    NO_SIGNERS,
  );
  const conversation = useMateConversationOffers(environmentId, person?.entry);
  const watching = conversation.read && !conversation.write;
  const readOnly = useMateReadOnly(environmentId);
  const viewerSubject = useZeropsSessionOptional()?.user?.id;
  const access = {
    environmentId,
    viewerSubject,
    conversation,
    hqSigners,
    operate: watching || readOnly ? false : undefined,
    mateName: mate.kind === "mate" ? mate.mate.name : "This Mate",
    owner:
      mate.kind === "nobody" || person?.owned === false
        ? null
        : person?.mine === undefined
          ? undefined
          : { mine: person.mine },
  };
  return { access, person, watching, readOnly };
}
