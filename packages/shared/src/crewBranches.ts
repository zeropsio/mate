/**
 * The branches a crew keeps in its Mate's container, by their prefix: a crewmate's lane, and the
 * tree zcp leases for that crewmate's writer. The crew makes them and they stay local to the
 * container; they are never a Draft's branch.
 */
export const CREW_LANE_BRANCH_PREFIX = "crew/";
export const CREW_LEASE_BRANCH_PREFIX = "crewtree/";
