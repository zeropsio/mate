import { useMemo } from "react";

import { useDialogState } from "./useDialogState";

import { accountTroubleOf, type AccountTrouble } from "./inventoryTrouble.logic";
import {
  deriveZeropsCandidates,
  type ZeropsCandidate,
} from "@t3tools/client-runtime/zerops/candidates";
import type { ScopeAuthority } from "@t3tools/client-runtime/zerops/data";
import type { ConversationAccess } from "@t3tools/client-runtime/zerops/environments";
import { knownPresentation, type KnownSurface } from "@t3tools/client-runtime/zerops/knowledge";

import {
  accountReadsAtom,
  projectsContainersAtom,
  zeropsSilent,
} from "@t3tools/client-runtime/data";
import { sameValue } from "@t3tools/client-runtime/data/projections/equal";
import { inventoryReadAtom } from "../state/zerops";
import { useAccountDataOptional } from "./accountData";
import { Atom } from "effect/reactivity";
import { useAtomValue } from "@effect/atom-react";

export type { InventoryContents as Inventory } from "@t3tools/client-runtime/data";
export { findInventoryProjectRef, inventoryProjectRefKey } from "@t3tools/client-runtime/data";
import {
  findInventoryProjectRef,
  inventoryProjectRefKey,
  type InventoryContents as Inventory,
} from "@t3tools/client-runtime/data";

const PROJECT_SURFACE: KnownSurface<never> = {
  subject: "this project",
  entity: "project",
  source: "zerops",
  checking: null,
  negative: null,
};

const AUTHORIZED: ScopeAuthority = { kind: "authorized" };

/**
 * A project's source access at the read. Operations perform their own admission when pressed.
 */
export function projectAuthority(
  inventory: Pick<Inventory, "authority" | "projectRefs">,
  projectId: string,
): ScopeAuthority {
  const ref = findInventoryProjectRef(inventory, projectId);
  return (
    (ref === null ? undefined : inventory.authority.get(inventoryProjectRefKey(ref))) ?? AUTHORIZED
  );
}

/** The access the route's conversation of this project stands on (DESIGN §9 C1b). */
export function conversationAccess(inventory: Inventory, projectId: string): ConversationAccess {
  return inventory.lost.has(projectId) ? { kind: "lost" } : projectAuthority(inventory, projectId);
}

/**
 * What a project's region says while its source withholds content; null while it may be shown.
 */
export function withheldProjectNotice(
  inventory: Inventory,
  projectId: string,
  name = "This project",
  /**
   * `removal: false` where the project stands as a row of something else (the project page's
   * environments): a rename's realtime remove can prove a project deleted for a moment, and only
   * its own route names a removal.
   */
  options: { readonly removal: boolean } = { removal: true },
): string | null {
  if (inventory.deleted.includes(projectId)) return options.removal ? `${name} was removed.` : null;
  const authority = projectAuthority(inventory, projectId);
  if (authority.kind !== "withheld") return null;
  return (
    knownPresentation(
      { state: "withheld", reason: authority.reason, cause: authority.cause },
      PROJECT_SURFACE,
      { nowMs: Date.now() },
    ).message?.text ?? null
  );
}

/**
 * Why withheld projects are not shown: each source reason once, however many projects it affects.
 * A project proven deleted is not named: a rename's realtime remove can prove one deleted for a
 * moment (the owner's renamed project read "This project was removed."), and nothing ever clears a
 * proof, so a real removal's notice would hang there for good. Its own route still says it.
 * One `movedAway` says so at its own place.
 */
export function withheldProjectNotices(
  inventory: Inventory,
  movedAway: ReadonlySet<string>,
): ReadonlyArray<string> {
  const notices = new Set<string>();
  for (const { projectId } of inventory.projectRefs.values()) {
    if (inventory.deleted.includes(projectId) || movedAway.has(projectId)) continue;
    const notice = withheldProjectNotice(inventory, projectId);
    if (notice !== null) notices.add(notice);
  }
  return [...notices];
}

export function useInventoryRead(): Inventory | null {
  return useAtomValue(inventoryReadAtom);
}

/** Demand follows the project roster alone, without changes to its other inventory fields. */
const heldInventoryAtom = Atom.make((get) => {
  const inventory = get(inventoryReadAtom);
  return inventory === null ? null : { projects: inventory.projects };
}).pipe(Atom.withEquality(sameValue));

export function useHeldInventory(): Pick<Inventory, "projects"> | null {
  return useAtomValue(heldInventoryAtom);
}

const NO_CANDIDATES: ReadonlyArray<ZeropsCandidate> = [];

/**
 * Folds every inventory project against its Mate containers, as the account's listing names
 * them, into the flat candidate list every consumer needs to find or classify an
 * environment. Group membership is never known here, so it is always the account-wide fold (an
 * empty group map) — a caller that also needs group tags derives them from the same candidates
 * afterward.
 */
const inventoryCandidatesAtom = Atom.make((get) => {
  const inventory = get(heldInventoryAtom);
  if (inventory === null || inventory.projects.length === 0) return NO_CANDIDATES;
  const { projects } = inventory;
  const services = get(projectsContainersAtom(projects.map(({ id }) => id).join(",")));
  const groups = new Map();
  return projects.flatMap((project) =>
    deriveZeropsCandidates(project, services[project.id]?.services ?? null, groups),
  );
});

export function useInventoryCandidates(): ReadonlyArray<ZeropsCandidate> {
  return useAtomValue(inventoryCandidatesAtom);
}

export function useZeropsInventory(): Inventory {
  const inventory = useInventoryRead();
  if (inventory === null) throw new Error("Zerops inventory requires a verified account.");
  return inventory;
}

/**
 * A dialog's state that holds one project's content — what it captured when it opened — closed the
 * moment its source withholds it or proves it lost. A captured copy outlives a withheld read.
 * `undefined` where the dialog holds HQ's own word alone, which no source of the project withholds.
 */
export function useProjectDialog<T>(projectOf: (dialog: T) => string | undefined) {
  const inventory = useInventoryRead();
  const state = useDialogState<T>();
  const [dialog, setDialog, captureReply] = state;
  if (dialog === null) return [null, setDialog, captureReply] as const;
  const projectId = projectOf(dialog);
  if (
    projectId !== undefined &&
    inventory !== null &&
    (inventory.lost.has(projectId) || projectAuthority(inventory, projectId).kind === "withheld")
  ) {
    setDialog(null);
    return [null, setDialog, captureReply] as const;
  }
  return state;
}

const zeropsSilentAtom = Atom.make((get) => {
  const account = get(accountReadsAtom);
  return account === null || account.organization === null
    ? false
    : get(account.data.project(zeropsSilent, account.organization.organizationId));
});

export function useAccountTrouble(): AccountTrouble | null {
  const account = useAccountDataOptional();
  const silent = useAtomValue(zeropsSilentAtom);
  const name = account?.viewer?.name;
  const retry = account?.retry;
  return useMemo(
    () => (retry === undefined ? null : accountTroubleOf(silent, name, retry)),
    [silent, name, retry],
  );
}
