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
import { useAtomValue } from "@effect/atom-react";
import { flowChange, type FlowPullRequest } from "@t3tools/client-runtime/zerops";
import {
  changeReadOwner,
  hqChangeMetadata,
  shownHqAppChangesAtom,
} from "@t3tools/client-runtime/data";
import type { ChangeLink } from "@t3tools/shared/hqChanges";
import { useCallback, useMemo } from "react";
import { useOfficialHq } from "./accountHq";
import { asksOwnChangeRead } from "./linkedChange.logic";
import { useHqAppDetail } from "./useHqAppDetail";
import { useAccountDataOptional, useProjection, useDetailDemand } from "./ZeropsAccountData";

export type LinkedChangeState =
  | { readonly kind: "idle" }
  | { readonly kind: "reading" }
  | { readonly kind: "read"; readonly pull: FlowPullRequest }
  | { readonly kind: "gone" }
  | { readonly kind: "refused" | "unavailable"; readonly reason: string };

const READING = { kind: "reading" } as const;
const UNREAD = Atom.make<import("@t3tools/client-runtime/data").HqChangeMetadata>(READING);
function useOwnChangeRead(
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

/**
 * A named change, read from HQ on its own only when nothing else answers it: its application's
 * detail, held while HQ's open changes do not list it, answers every change of that application a
 * conversation names together; only one it answered without is asked by itself. `carried`: the
 * caller's flow already holds the change (the detail stays held, so it goes on holding it).
 */
export function useLinkedChange(
  link: ChangeLink | null,
  carried = false,
): LinkedChangeState & { readonly readAgain?: () => void } {
  const listedOpen = useAtomValue(
    shownHqAppChangesAtom,
    (apps) =>
      link !== null && (apps[link.appId]?.some((change) => change.number === link.number) ?? false),
  );
  const detail = useHqAppDetail(link === null || listedOpen ? null : link.appId);
  const asks = asksOwnChangeRead({
    carried,
    detail: detail.read,
    failed: detail.failure !== null,
  });
  return useOwnChangeRead(link !== null && asks ? link : null);
}
