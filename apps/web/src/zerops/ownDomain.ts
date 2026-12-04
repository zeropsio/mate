/**
 * Places, Work, Board and release review wait for Zerops' routing read before offering a domain.
 * `addressTurnNotes` reads the same addresses for what the Mate is told.
 */
import {
  addresses,
  lacksOwnDomain,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

import { domainOffer } from "@t3tools/client-runtime/zerops/work/domainOffer";
import { useProjectRoleOffers } from "./usePlatformCapabilities";
import { useAccountOrgId, useDetailDemand, useProjection } from "./ZeropsAccountData";

const NOT_READ = Atom.make<PlaceAddresses>({
  state: "reading",
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
});

/** The add door in Places and release review. */
export function useOwnDomainOffer(projectId: string | undefined): boolean {
  const place = usePlaceAddresses(projectId);
  const { manageAddresses } = useProjectRoleOffers(projectId);
  return (
    domainOffer({
      lacksOwnDomain: lacksOwnDomain(place),
      manageAddresses,
      runEnded: false,
      face: undefined,
    }) === "line"
  );
}

/** A place's addresses while it is drawn; reading nothing outside an account or without a project. */
export function usePlaceAddresses(projectId: string | undefined): PlaceAddresses {
  const orgId = useAccountOrgId();
  const place = useProjection(
    addresses,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NOT_READ,
  );
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    place.readsProject && projectId !== undefined ? projectId : null,
  );
  return place;
}
