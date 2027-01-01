/**
 * What the next release's offer says while one is on its way or not: the offer, its refusal and its
 * note stand only while nothing is in flight, so no surface offers a second release, or says what
 * one would take, while one runs (`useReleaseOffer`).
 */
export interface OfferSays {
  readonly offered: boolean;
  readonly refused: boolean;
  readonly says: string | null;
  /** It waits for Production's deploy key alone (`projectRelease.keyless`). */
  readonly keyless?: true | undefined;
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

/**
 * `puttingLive`: the application's first Put live runs (HQ's `put_live` operation going), so
 * its first release is on its way before HQ tags it: a Release then would be a second one.
 */
export function offerWhileInFlight(
  release: OfferSays,
  inFlight: string | undefined,
  puttingLive = false,
): {
  readonly offered: boolean;
  readonly reason: string | undefined;
  readonly note: string | undefined;
  readonly keyless?: true | undefined;
} {
  if (inFlight !== undefined || puttingLive)
    return { offered: false, reason: undefined, note: undefined };
  return {
    offered: release.offered,
    reason: release.refused ? (release.says ?? undefined) : undefined,
    note: release.refused ? undefined : (release.says ?? undefined),
    ...(release.keyless === true ? { keyless: true as const } : {}),
  };
}
