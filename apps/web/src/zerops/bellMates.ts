/**
 * The Mates that ring the person (mate-hq `spec/bell.md`): their own, and a colleague's they set to.
 * The open organization's stand in its navigation, for a Mate's menu and the open app's own sound and
 * notes (`useMateBells`); Settings asks each organization's HQ for its list (`useBellMates`). A change
 * is shown once HQ has it.
 */
import { mateBells, type MateBell } from "@t3tools/client-runtime/data/projections/mate";
import { zeropsErrorMessage } from "@t3tools/client-runtime/zerops/errors";
import type { HqApi } from "@t3tools/client-runtime/zerops/hq";
import type { HqBellMate } from "@t3tools/shared/hqIntake";
import { Atom } from "effect/reactivity";
import { create } from "zustand";

import { useAccountOrgId, useProjection } from "./accountData";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";

const UNSAID = Atom.make<Readonly<Record<string, MateBell>> | null>(null);

/** How the person's bell stands to each Mate of the open organization; `null` until HQ said. */
export const useMateBells = () => useProjection(mateBells, useAccountOrgId(), UNSAID);

export interface BellMatesRead {
  /** `null` until HQ first answered. */
  readonly mates: ReadonlyArray<HqBellMate> | null;
  /** Why the last read failed; the Mates known before it stay. */
  readonly failed: string | null;
}

const UNREAD: BellMatesRead = { mates: null, failed: null };

const useStore = create<{ readonly byOrg: Readonly<Record<string, BellMatesRead>> }>(() => ({
  byOrg: {},
}));

const heldOf = (orgId: string) => useStore.getState().byOrg[orgId] ?? UNREAD;
const hold = (orgId: string, read: BellMatesRead) =>
  useStore.setState(({ byOrg }) => ({ byOrg: { ...byOrg, [orgId]: read } }));

/** How many of an organization's changes HQ has taken: a list read across one of them is stale. */
const changes = new Map<string, number>();

onAccountLifetimeClose(() => {
  changes.clear();
  useStore.setState({ byOrg: {} });
});

export const useBellMates = () => useStore((state) => state.byOrg);

export async function readBellMates(orgId: string, api: HqApi): Promise<void> {
  const open = captureAccountLifetime();
  const before = changes.get(orgId);
  try {
    const mates = await api.bellMates();
    if (!open()) return;
    if (changes.get(orgId) !== before) return await readBellMates(orgId, api);
    hold(orgId, { mates, failed: null });
  } catch (cause) {
    if (open()) hold(orgId, { ...heldOf(orgId), failed: zeropsErrorMessage(cause) });
  }
}

/** The person's word on one Mate, on every device of theirs. A Mate they silence stays in the list. */
export async function setBellMate(
  orgId: string,
  api: HqApi,
  projectId: string,
  rings: boolean,
): Promise<void> {
  const open = captureAccountLifetime();
  await api.setBellMate(projectId, rings);
  if (!open()) return;
  changes.set(orgId, (changes.get(orgId) ?? 0) + 1);
  const { mates } = heldOf(orgId);
  if (mates === null) return;
  if (!mates.some((mate) => mate.projectId === projectId)) {
    return readBellMates(orgId, api);
  }
  hold(orgId, {
    mates: mates.map((mate) => (mate.projectId === projectId ? { ...mate, rings } : mate)),
    failed: null,
  });
}
