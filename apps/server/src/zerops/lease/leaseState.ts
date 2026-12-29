import type { ZeropsCopyStatus, ZeropsLease } from "@t3tools/contracts";

type LeaseWord = Pick<ZeropsLease, "state" | "unverified" | "unverifiedAt">;
type FileWord = Pick<NonNullable<ZeropsCopyStatus["leases"]>[number], "state" | "stateAt">;

/** A stamp that is missing or cannot be read is before every other. */
export const stampMs = (at: string | undefined): number => {
  const parsed = at === undefined ? Number.NaN : Date.parse(at);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
};

const unverifiedSince = (
  at: string | undefined,
): Pick<LeaseWord, "unverified" | "unverifiedAt"> => ({
  unverified: true,
  ...(at === undefined ? {} : { unverifiedAt: at }),
});

/** Whether the pool confirmed the copy, as a tool's answer read at `at` says. */
export const answeredAt = (answer: Pick<ZeropsLease, "unverified">, at: string) =>
  answer.unverified === true ? unverifiedSince(at) : {};

/** What the browser is told of a copy, from zcp's word in its file and what was known before. */
export const leaseStateOf = (
  told: FileWord | undefined,
  last: LeaseWord | undefined,
): LeaseWord => {
  // A rewrite of the file repeats old words, so only one after the answer that doubted the copy
  // clears the doubt.
  const doubt =
    last?.unverified === true &&
    (last.unverifiedAt === undefined || stampMs(told?.stateAt) <= stampMs(last.unverifiedAt))
      ? unverifiedSince(last.unverifiedAt)
      : {};
  switch (told?.state) {
    case "parked":
      return { state: "parked", ...doubt };
    // The word is of the copy's servers: the copy itself is there.
    case "starting":
    case "running":
    case "stopped":
    case "failed":
      return { state: "held", ...doubt };
  }
  if (last !== undefined) {
    return {
      state: last.state,
      ...(last.unverified === true ? unverifiedSince(last.unverifiedAt) : {}),
    };
  }
  return { state: "held", ...(told?.state === undefined ? {} : unverifiedSince(told.stateAt)) };
};
