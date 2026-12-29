import type { ZeropsLease } from "@t3tools/contracts";

type LeaseWord = Pick<ZeropsLease, "state" | "unverified">;

/** What the browser is told of a copy, from zcp's word in its file and what was known before. */
export const leaseStateOf = (told: string | undefined, last: LeaseWord | undefined): LeaseWord => {
  switch (told) {
    case "parked":
      return { state: "parked" };
    // The word is of the copy's servers: the copy itself is there.
    case "starting":
    case "running":
    case "stopped":
    case "failed":
      return { state: "held" };
  }
  if (last !== undefined) {
    return {
      state: last.state,
      ...(last.unverified === undefined ? {} : { unverified: last.unverified }),
    };
  }
  return told === undefined ? { state: "held" } : { state: "held", unverified: true };
};
