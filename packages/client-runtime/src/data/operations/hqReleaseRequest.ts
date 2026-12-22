/**
 * Asking for a release (mate-hq: `/api/apps/{app}/release/request` and `/not-now`). Who can't
 * release asks for the merged changes their card lists, or takes the request back; who can says not
 * now to the requests their card showed. HQ answers each write as done; the operation is over once
 * the release offer shows it, so the next press is drawn from the write.
 *
 * @module data/operations/hqReleaseRequest
 */
import { knownAppReleases } from "../families/hqNavigation.ts";
import { zeropsViewerId } from "../projections/zeropsPeople.ts";
import type { ProjectionReads } from "../store.ts";
import type { OperationKind } from "./kind.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "ask-release": {
      readonly orgId: string;
      readonly appId: string;
      /** The merged changes the card lists, by number. */
      readonly changes: ReadonlyArray<number>;
    };
    readonly "take-back-release-ask": { readonly orgId: string; readonly appId: string };
    readonly "decline-release-asks": {
      readonly orgId: string;
      readonly appId: string;
      /** The requests the card showed: a newer one stays open. */
      readonly requests: ReadonlyArray<{ readonly by: string; readonly at: string }>;
    };
  }
}

/** The requests nobody has answered yet; `undefined` while the offer is not read. */
function openRequests(read: ProjectionReads, appId: string) {
  const releases = knownAppReleases(read, appId);
  if (releases === undefined) return undefined;
  return (releases.releaseOffer?.requests ?? []).filter(({ declined }) => declined === undefined);
}

export const askRelease: OperationKind<"ask-release"> = {
  kind: "ask-release",
  executor: "hq",
  endsReflected: true,
  // The reader's own request stands, or there is nothing left to ask for (it was released).
  reflected: (read, { orgId, appId }) => {
    const open = openRequests(read, appId);
    if (open === undefined) return false;
    const viewer = zeropsViewerId(read, orgId);
    return (
      open.some(({ by }) => by === viewer) ||
      knownAppReleases(read, appId)?.releaseOffer?.mayRequest !== true
    );
  },
};

export const takeBackReleaseAsk: OperationKind<"take-back-release-ask"> = {
  kind: "take-back-release-ask",
  executor: "hq",
  endsReflected: true,
  reflected: (read, { orgId, appId }) => {
    const viewer = zeropsViewerId(read, orgId);
    return openRequests(read, appId)?.every(({ by }) => by !== viewer) ?? false;
  },
};

export const declineReleaseAsks: OperationKind<"decline-release-asks"> = {
  kind: "decline-release-asks",
  executor: "hq",
  endsReflected: true,
  reflected: (read, { appId, requests }) =>
    openRequests(read, appId)?.every(
      (open) => !requests.some(({ by, at }) => by === open.by && at === open.at),
    ) ?? false,
};
