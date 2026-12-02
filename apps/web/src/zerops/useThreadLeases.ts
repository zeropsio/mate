/**
 * The leases a thread is bound to, with starting versions from the Mate's copy feed
 * (`threadLeasesOf`). A thread bound to no lease, or asked with no environment, reads no
 * copy feed. One value while the leases stay the same, so a Zerops call that changes nothing of
 * them reads no checkout again.
 */
import type { CheckoutLease } from "@t3tools/client-runtime/zerops";
import { threadLeasesOf } from "@t3tools/client-runtime/zerops/serviceMap";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo } from "react";

import { useZeropsMateCopies } from "./useZeropsFeeds";

export function useThreadLeases(
  environmentId: EnvironmentId | null,
  leases: ReadonlyArray<CheckoutLease> | undefined,
): ReadonlyArray<CheckoutLease> {
  const lifecycle = useZeropsMateCopies(leases?.length ? environmentId : null);
  const key = JSON.stringify(threadLeasesOf(leases, lifecycle));
  return useMemo(() => JSON.parse(key) as ReadonlyArray<CheckoutLease>, [key]);
}
