/**
 * A project's addresses while the surface showing them is drawn, as the place's door answers them
 * (`placePage`): no read of its own. Where the organization's routings
 * are refused to the viewer, the surface holds that project's own listing while it is drawn.
 */
import {
  NOT_READ_ADDRESSES,
  PROJECT_ROUTINGS_LISTING,
  type PlaceAddresses,
} from "@t3tools/client-runtime/data";
import { placePage } from "@t3tools/client-runtime/data/projections/place";
import { Atom } from "effect/reactivity";

import { useAccountDataOptional, useDetailDemand, useProjection } from "./ZeropsAccountData";

export interface PlaceAddressesView extends PlaceAddresses {
  /** Read from an account's store; outside one (a test, the hand-over page) nothing is read. */
  readonly bound: boolean;
  /** The person's try now, for what the account observes. */
  readonly again: () => void;
}

const NOT_READ = Atom.make<PlaceAddresses>(NOT_READ_ADDRESSES);

const NOTHING_TO_TRY = () => {};

/** The project's addresses; unbound, reading nothing, outside an account or without a project. */
export function usePlaceAddresses(projectId: string | undefined): PlaceAddressesView {
  const account = useAccountDataOptional();
  const orgId = account?.orgId ?? null;
  const place = useProjection(
    placePage,
    orgId === null || projectId === undefined ? null : { orgId, projectId },
    NOT_READ,
  );
  useDetailDemand(
    "publicRouting",
    PROJECT_ROUTINGS_LISTING,
    place.readsProject && projectId !== undefined ? projectId : null,
  );
  const bound = account !== null && orgId !== null && projectId !== undefined;
  return { ...place, bound, again: account?.retry ?? NOTHING_TO_TRY };
}
