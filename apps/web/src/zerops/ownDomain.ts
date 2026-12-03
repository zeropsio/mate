/**
 * Settings › Places (`ProjectPlaceSites`) and the release review use this read for their
 * "Put it on your domain" offer. Each reads the place's addresses while its surface is drawn
 * and waits for the routings before showing the offer. `addressTurnNotes` reads the same
 * addresses for what the Mate is told.
 */
import {
  addresses,
  lacksOwnDomain,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";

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

/** Whether the project is read and has no domain of its own; `false` outside an account. */
export function useLacksOwnDomain(projectId: string | undefined): boolean {
  return lacksOwnDomain(usePlaceAddresses(projectId));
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
