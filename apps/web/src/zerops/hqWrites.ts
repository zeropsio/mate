/**
 * The writes each organization's official HQ executes, as the account's operations reach them:
 * held for as long as the organization's HQ is observed (`ZeropsHqNavigation`), so a write goes to
 * the HQ the account reads, and to none once that HQ is no longer named.
 */
import type { HqWrites } from "@t3tools/client-runtime/data";

// oxlint-disable-next-line t3code/account-memory-owner -- a registry its holder releases on unmount (holdHqWrites), not a memory of a reply
const held = new Map<string, { readonly writes: HqWrites }>();

/** Holds an organization's HQ writes; answers their release. */
export function holdHqWrites(orgId: string, writes: HqWrites): () => void {
  const owner = { writes };
  held.set(orgId, owner);
  return () => {
    if (held.get(orgId) === owner) held.delete(orgId);
  };
}

/** The organization's HQ writes, while its HQ is observed; `null` otherwise. */
export function hqWritesOf(orgId: string): HqWrites | null {
  return held.get(orgId)?.writes ?? null;
}
