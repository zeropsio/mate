/**
 * Asking for a release (mate-hq: `/api/apps/{app}/release/request` and `/not-now`). Who can't
 * release asks the people they picked for the merged changes their card lists, adds people to that
 * request, or takes it back whole; who was asked says not now, for themselves alone. HQ answers each write as done; the operation is over once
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
      /** Whom it goes to, by Zerops user id: at least one. */
      readonly people: ReadonlyArray<string>;
      /** When those of them who said not now before this ask said it: a later one answers this ask. */
      readonly after: ReadonlyArray<string>;
    };
    readonly "take-back-release-ask": {
      readonly orgId: string;
      readonly appId: string;
      /** When the ask the card shows was made: a newer one stays. */
      readonly at: string;
    };
    readonly "decline-release-asks": {
      readonly orgId: string;
      readonly appId: string;
      /** The requests the reader's row stands for, and when each asked the reader: a newer one stays open. */
      readonly requests: ReadonlyArray<{ readonly by: string; readonly at: string }>;
    };
  }
}

/** The requests people made; `undefined` while the offer is not read. */
function requestsOf(read: ProjectionReads, appId: string) {
  const releases = knownAppReleases(read, appId);
  return releases === undefined ? undefined : (releases.releaseOffer?.requests ?? []);
}

export const askRelease: OperationKind<"ask-release"> = {
  kind: "ask-release",
  executor: "hq",
  endsReflected: true,
  // Everyone picked is asked, or already answered this very ask (a page whose link was down sees only
  // the answer), or there is nothing left to ask for (it was released).
  reflected: (read, { orgId, appId, people, after }) => {
    const requests = requestsOf(read, appId);
    if (requests === undefined) return false;
    const viewer = zeropsViewerId(read, orgId);
    const own = requests.find(({ by }) => by === viewer);
    if (own === undefined) return knownAppReleases(read, appId)?.releaseOffer?.mayRequest !== true;
    return people.every((person) =>
      own.asked.some(
        ({ id, declinedAt }) =>
          id === person && (declinedAt === undefined || !after.includes(declinedAt)),
      ),
    );
  },
};

export const takeBackReleaseAsk: OperationKind<"take-back-release-ask"> = {
  kind: "take-back-release-ask",
  executor: "hq",
  endsReflected: true,
  reflected: (read, { orgId, appId, at }) => {
    const viewer = zeropsViewerId(read, orgId);
    return (
      requestsOf(read, appId)?.every((request) => request.by !== viewer || request.at !== at) ??
      false
    );
  },
};

export const declineReleaseAsks: OperationKind<"decline-release-asks"> = {
  kind: "decline-release-asks",
  executor: "hq",
  endsReflected: true,
  reflected: (read, { orgId, appId, requests }) => {
    const viewer = zeropsViewerId(read, orgId);
    return (
      requestsOf(read, appId)?.every(
        ({ by, asked }) =>
          !asked.some(
            ({ id, at, declinedAt }) =>
              id === viewer &&
              declinedAt === undefined &&
              requests.some((shown) => shown.by === by && shown.at === at),
          ),
      ) ?? false
    );
  },
};
