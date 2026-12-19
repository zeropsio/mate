/**
 * When a Mate's ZCP is authorized to observe without being asked, and to whom its missing
 * authorization is said with the press that gives it. Observation uses the Zerops permissions of the person HQ records; a Mate made before
 * observation existed has nobody recorded until someone authorizes it.
 *
 * @module data/projections/observeAuthorization
 */
import type { ObserveCredentialRead } from "./observeCredential.ts";

type Metadata = ObserveCredentialRead["metadata"];

/**
 * Only the Mate's own person (HQ's `mine`), on a current read that says not authorized, once a
 * session: a last known state or a colleague's Mate never records anybody by itself. Observe HQ
 * stopped (an owner change) is started again only by a press, so the person learns it stopped.
 */
export function authorizesObserveByItself(input: {
  readonly mine: boolean | undefined;
  readonly metadata: Metadata;
  /** This session asked for this Mate already, whatever HQ answered. */
  readonly asked: boolean;
}): boolean {
  const { metadata } = input;
  return (
    input.mine === true &&
    !input.asked &&
    metadata.state === "known" &&
    !metadata.value.authorized &&
    metadata.value.stopped === undefined &&
    !metadata.stale
  );
}

/**
 * What a Mate's page says of its access to Stage and Production, with the press that authorizes
 * it: nothing while it has it, while HQ has not answered, or to a viewer who does not operate the
 * Mate (its `observe_mate` offer); else that it has none, and whether HQ ended it when the Mate
 * changed owner.
 */
export function observeMissing(input: {
  readonly operates: boolean;
  readonly metadata: Metadata;
}): { readonly ownerChanged: boolean } | undefined {
  const { metadata } = input;
  if (!input.operates || metadata.state !== "known" || metadata.value.authorized) return undefined;
  return { ownerChanged: metadata.value.stopped === "owner_changed" };
}

/** The one request a session makes by itself for a Mate: a second open finds it held. */
export const automaticObserveRequestId = (orgId: string, projectId: string) =>
  `observe-authorization:${orgId}:${projectId}`;
