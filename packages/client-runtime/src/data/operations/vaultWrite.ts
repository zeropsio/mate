/**
 * One write to one vault, at Zerops: a Shared value added, updated or removed
 * (`stack.updateProjectEnvs`), or a service's own (`stack.updateUserData`). The vault's own
 * variables are its evidence: the write is reflected once they show it — an added key there, a
 * removed row gone, an update's value (or, sensitive, its row written since the send) — and done
 * once its process has finished and they show it, or failed as its process failed. They are held
 * while it is open, whoever draws them: their showing it is the moment its end is read afresh,
 * since that end's push can come tens of seconds after it (measured 2026-12-19). A lost answer
 * is resolved from that same evidence, never by adopting a process: a variables write runs ~1.5 s
 * and anyone's (zcp's, another tab's) looks alike. A write's value is never put in a reason, a
 * receipt, a handle or a log.
 *
 * @module data/operations/vaultWrite
 */
import { platformWord, type ProcessStatus } from "../../zerops/platformStatus.ts";
import { projectVariablesScope } from "../families/projectVariables.ts";
import { serviceVariablesScope } from "../families/serviceVariables.ts";
import type { OperationReceipt } from "../model.ts";
import type { VaultScopeRef, VaultWrite } from "../projections/vaultModel.ts";
import type { ProjectionReads } from "../store.ts";
import type { IntentOf, OperationKind, Settlement } from "./kind.ts";
import { historyHolding } from "./processEnd.ts";

declare module "../model.ts" {
  interface OperationIntents {
    readonly "vault-write": {
      /** The organization whose link observes the project. */
      readonly orgId: string;
      readonly projectId: string;
      readonly scope: VaultScopeRef;
      readonly write: VaultWrite;
    };
  }
}

type Intent = IntentOf<"vault-write">;

/**
 * Whether Zerops is told to hide the value. An empty one goes plain whatever was asked: there is
 * nothing to hide, and a hidden empty value reads as a given one.
 */
export const hidesValue = (write: { readonly value: string; readonly sensitive: boolean }) =>
  write.sensitive && write.value !== "";

/** An effect handle: what the vault's variables show of a write, never its value. */
const EFFECT = "vault:";

interface Held {
  readonly id: string;
  readonly key: string;
  readonly sensitive: boolean;
  readonly value: string | null;
  readonly lastUpdate: string | null;
}

/** The vault the write goes to, as observed now; `null` while it is not read. */
function heldIn(
  read: ProjectionReads,
  { orgId, projectId, scope }: Intent,
): ReadonlyArray<Held> | null {
  if (scope.kind === "shared") {
    if (read.coverage(projectVariablesScope(orgId, projectId)) === "unknown") return null;
    const fact = read.fact("projectVariables", projectId);
    // Only a read or a vault said gone is evidence; an unread or withheld one settles nothing.
    switch (fact.kind) {
      case "known":
        return fact.value.rows;
      case "deleted":
        return [];
      case "unknown":
      case "withheld":
        return null;
    }
  }
  const listing = serviceVariablesScope(orgId, projectId);
  if (read.coverage(listing) === "unknown") return null;
  return read.members(listing).ids.flatMap((id) => {
    const fact = read.fact("serviceVariable", id);
    return fact.kind === "known" && fact.value.serviceId === scope.serviceId
      ? [{ id, ...fact.value }]
      : [];
  });
}

/** Presence is enough for a baseline; only the owner or a complete readable listing proves removal. */
function removalEvidence(
  read: ProjectionReads,
  { orgId, projectId, scope }: Intent,
  id: string,
): "present" | "owner-deleted" | "absent" | null {
  if (scope.kind === "shared") {
    const fact = read.fact("projectVariables", projectId);
    if (fact.kind !== "known") return null;
    if (fact.value.rows.some((row) => row.id === id)) return "present";
    return fact.value.complete &&
      read.coverage(projectVariablesScope(orgId, projectId)) === "complete"
      ? "absent"
      : null;
  }
  const target = read.fact("serviceVariable", id);
  if (target.kind === "deleted") return "owner-deleted";
  if (target.kind === "withheld") return null;
  const listing = read.members(serviceVariablesScope(orgId, projectId));
  if (
    target.kind === "known" &&
    target.value.serviceId === scope.serviceId &&
    listing.ids.includes(id)
  )
    return "present";
  if (listing.coverage !== "complete" || listing.unverified.length > 0) return null;
  for (const member of listing.ids) {
    if (read.fact("serviceVariable", member).kind !== "known") return null;
  }
  return "absent";
}

/** What the vault shows of the write now, as handles: compared with what it showed at the send. */
function effectsOf(read: ProjectionReads, intent: Intent): ReadonlyArray<string> | null {
  const { write } = intent;
  if (write.kind === "remove") {
    const evidence = removalEvidence(read, intent, write.id);
    return evidence === null ? null : evidence === "present" ? [] : [`${EFFECT}gone:${write.id}`];
  }
  const held = heldIn(read, intent);
  if (held === null) return [];
  switch (write.kind) {
    case "add": {
      const key = write.key.toLowerCase();
      return held.filter((row) => row.key.toLowerCase() === key).map((row) => `${EFFECT}${row.id}`);
    }
    case "update": {
      const row = held.find((each) => each.id === write.id);
      if (row === undefined) return [];
      const shows = hidesValue(write) ? row.sensitive : !row.sensitive && row.value === write.value;
      // Its write time tells a write since the send from the value it held already.
      return shows ? [`${EFFECT}${row.id}@${row.lastUpdate ?? ""}`] : [];
    }
  }
}

/** Whether the vault shows the write: an effect it did not show at the send. */
function shown(read: ProjectionReads, intent: Intent, receipt: OperationReceipt): boolean {
  const before = read.operation(receipt.requestId)?.before;
  if (intent.write.kind === "remove") {
    const evidence = removalEvidence(read, intent, intent.write.id);
    return (
      evidence === "owner-deleted" ||
      (evidence === "absent" &&
        before != null &&
        !before.includes(`${EFFECT}gone:${intent.write.id}`))
    );
  }
  return effectsOf(read, intent)?.some((handle) => !(before ?? []).includes(handle)) ?? false;
}

/** Whether the vault, as read now, can show the write at all: read, and not withheld. */
function readable(read: ProjectionReads, intent: Intent): boolean {
  return intent.write.kind === "remove"
    ? removalEvidence(read, intent, intent.write.id) !== null
    : heldIn(read, intent) !== null;
}

/** The vault the write goes to, as its operation holds it: its project's Shared or app values. */
export const vaultDetail = ({ projectId, scope }: Intent) =>
  scope.kind === "shared"
    ? { family: "projectVariables" as const, ownerId: projectId }
    : { family: "serviceVariable" as const, ownerId: projectId };

const FAILED_STATUSES: ReadonlySet<ProcessStatus> = new Set(["FAILED", "CANCELED"]);

function settled(
  read: ProjectionReads,
  intent: Intent,
  receipt: OperationReceipt,
): Settlement | null {
  const handle = receipt.handles[0] ?? "";
  // Adopted after a lost answer: the vault showed it, which is its end.
  if (handle.startsWith(EFFECT)) return { kind: "succeeded" };
  const process = read.fact("process", handle);
  if (process.kind !== "known") return null;
  if (FAILED_STATUSES.has(process.value.status))
    return {
      kind: "failed",
      reason: `Saving ${intent.write.key} ended ${platformWord(process.value.status)}.`,
    };
  if (process.value.status !== "FINISHED") return null;
  // Done once the vault shows it — or, where the vault cannot be read, by its process.
  return shown(read, intent, receipt) || !readable(read, intent) ? { kind: "succeeded" } : null;
}

export const vaultWrite: OperationKind<"vault-write"> = {
  kind: "vault-write",
  executor: "zerops",
  reflected: shown,
  settledBy: settled,
  followsProcess: true,
  observedIn: (intent, receipt) => historyHolding(intent.projectId, receipt),
  reflectedIn: (intent, receipt) =>
    historyHolding(intent.projectId, receipt) === null ? null : vaultDetail(intent),
  effectHandles: effectsOf,
};
