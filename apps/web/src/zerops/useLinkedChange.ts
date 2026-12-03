import { Atom } from "effect/reactivity";
/**
 * A change the flow does not carry, read from HQ on its own.
 *
 * Every surface reads changes from `projectFlow`, which holds what HQ's stream carries of each
 * application: its open changes and its newest landed and closed ones. A change somebody links to
 * is usually among them; one older than that, or in an application the registry does not name
 * yet, would leave its page answering "This change is not open any more" — a worse destination
 * than the link itself (the owner, 2026-09-19).
 *
 * Its held metadata read follows the change's events and publishes each answer at once.
 * A change the flow already has never gets here.
 */
import { flowChange, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import { changeReadOwner, hqChangeMetadata } from "@t3tools/client-runtime/data";
import type { ChangeLink } from "@t3tools/shared/hqChanges";
import { useCallback, useMemo } from "react";
import { useOfficialHq } from "./accountHq";
import { useAppsChanges } from "./projectFlows";
import { useAccountDataOptional, useProjection, useDetailDemand } from "./ZeropsAccountData";

export type LinkedChangeState =
  | { readonly kind: "idle" }
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly pull: FlowPullRequest }
  | { readonly kind: "gone" }
  | { readonly kind: "refused" | "unavailable"; readonly reason: string };

/** The change in its application's flow, with the held read for older links. */
export function useChangeFromFlow(link: ChangeLink | null, withDescription = false) {
  const appId = link?.appId;
  const appIds = useMemo(() => (appId === undefined ? [] : [appId]), [appId]);
  // Only application detail carries the descriptions of open changes.
  useDetailDemand("hqAppDetail", undefined, withDescription ? (appId ?? null) : null);
  const { hqAddress, changes } = useAppsChanges(appIds);
  const flow = appId === undefined ? undefined : changes.get(appId);
  const named = (entry: FlowPullRequest) =>
    entry.repository === link?.repo && entry.number === link.number;
  const held = flow?.pullRequests.find(named) ?? flow?.merged.find(named);
  const linked = useLinkedChange(held === undefined ? link : null);
  return { hqAddress, pull: held ?? (linked.kind === "read" ? linked.pull : undefined), linked };
}

const READING = { kind: "reading" } as const;
const UNREAD = Atom.make<import("@t3tools/client-runtime/data").HqChangeMetadata>(READING);
export function useLinkedChange(
  link: ChangeLink | null,
): LinkedChangeState & { readonly readAgain?: () => void } {
  const account = useAccountDataOptional();
  const hq = useOfficialHq();
  const owner = link === null ? null : changeReadOwner({ link });
  const address = hq?.address ?? null;
  useDetailDemand("hqChangeMetadata", undefined, owner);
  const read = useProjection(
    hqChangeMetadata,
    owner === null || account?.orgId == null ? null : { orgId: account.orgId, owner },
    UNREAD,
  );
  const pull = useMemo(
    () =>
      read.kind === "read" && address !== null ? flowChange(read.detail.change, address) : null,
    [read, address],
  );
  const readAgain = useCallback(() => {
    if (owner !== null) account?.retryDetail({ family: "hqChangeMetadata", ownerId: owner });
  }, [account, owner]);
  if (owner === null || hq === null) return { kind: "idle" };
  // One opened before its branch was pushed is read too: its review says so, and closes it.
  if (read.kind === "read") return { kind: "read", pull: pull! };
  return { ...read, ...(read.kind === "gone" || read.kind === "unavailable" ? { readAgain } : {}) };
}
