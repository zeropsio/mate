/**
 * What the next release's offer says while one is on its way or not: the offer, its refusal and its
 * note stand only while nothing is in flight, so no surface offers a second release, or says what
 * one would take, while one runs (`useReleaseOffer`).
 */
export interface OfferSays {
  readonly offered: boolean;
  readonly refused: boolean;
  readonly says: string | null;
}

/**
 * The release on its way as the Merged gate reads it (`mergedGateOf`): the offer's own, else the one
 * its Production stands in, else the application's Work answer's.
 */
export function releaseInFlightOf(
  ...sources: ReadonlyArray<string | null | undefined>
): string | undefined {
  return sources.find((tag): tag is string => tag != null);
}

export function offerWhileInFlight(
  release: OfferSays,
  inFlight: string | undefined,
): {
  readonly offered: boolean;
  readonly reason: string | undefined;
  readonly note: string | undefined;
} {
  if (inFlight !== undefined) return { offered: false, reason: undefined, note: undefined };
  return {
    offered: release.offered,
    reason: release.refused ? (release.says ?? undefined) : undefined,
    note: release.refused ? undefined : (release.says ?? undefined),
  };
}
