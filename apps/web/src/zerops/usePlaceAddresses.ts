/**
 * A project's addresses while the surface showing them is drawn, as the place's door answers them
 * (`placePage`): no read of its own. Where the organization's routings
 * are refused to the viewer, the surface holds that project's own listing while it is drawn.
 */
import { PROJECT_ROUTINGS_LISTING } from "@t3tools/client-runtime/data";
import { placePage, type PlaceAddresses } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useAccountDataOptional, useDetailDemand, useProjection } from "./ZeropsAccountData";

export interface PlaceAddressesView extends PlaceAddresses {
  /** Read from an account's store; outside one (a test, the hand-over page) nothing is read. */
  readonly bound: boolean;
  /** The person's try now, for what the account observes. */
  readonly again: () => void;
}

/** A project's addresses outside an account or without a project: reading, nothing listed. */
const NOT_READ = Atom.make<PlaceAddresses>({
  state: "reading",
  addresses: [],
  domains: [],
  zerops: [],
  ips: { zoneHasSharedV4: false },
  portsState: "reading",
  ports: [],
  webTargets: [],
  portTargets: [],
  readsProject: false,
  nothingDeployed: false,
  open: [],
  lacksOwnDomain: false,
});

const NOTHING_TO_TRY = () => {};

/**
 * One project's addresses as `placePage` answers them, holding the project's own routings listing
 * while it is drawn where the organization's are refused to the viewer; reading without a key.
 */
export function usePlacePage(
  key: { readonly orgId: string; readonly projectId: string } | null,
): PlaceAddresses {
  const place = useProjection(placePage, key, NOT_READ);
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    key !== null && place.readsProject ? key.projectId : null,
  );
  return place;
}

/** The project's addresses; unbound, reading nothing, outside an account or without a project. */
export function usePlaceAddresses(projectId: string | undefined): PlaceAddressesView {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const key = useMemo(
    () => (orgId === null || projectId === undefined ? null : { orgId, projectId }),
    [orgId, projectId],
  );
  const place = usePlacePage(key);
  const bound = key !== null && account !== null;
  return { ...place, bound, again: account?.retry ?? NOTHING_TO_TRY };
}
