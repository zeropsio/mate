/**
 * One write to one vault, at Zerops: a Shared value added, updated or removed
 * (`stack.updateProjectEnvs`), or a service's own (`stack.updateUserData`). The vault's own
 * variables show a write by comparison with what they held at the send. Without that evidence,
 * only the process that Zerops named for the write can confirm it. The variables are held
 * while it is open, whoever draws them: their showing it is the moment its end is read afresh,
 * since that end's push can come tens of seconds after it (measured 2026-12-19). A lost answer
 * is resolved from that same evidence, never by adopting a process: a variables write runs ~1.5 s
 * and anyone's (zcp's, another tab's) looks alike. A write's value is never put in a reason, a
 * receipt, a handle or a log.
 *
 * @module data/operations/vaultWrite
 */
import { platformWord, type ProcessStatus } from "../../zerops/platformStatus.ts";
import type { OperationReceipt } from "../model.ts";
import { vaultWriteRow } from "../projections/vault.ts";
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

/** Only a known absence gives an Add an empty baseline. */
function effectsOf(
  read: ProjectionReads,
  intent: Intent,
  phase: "baseline" | "adoption" | "reflection" = "reflection",
): ReadonlyArray<string> | null {
  const { write } = intent;
  const row = vaultWriteRow(read, intent);
  if (row === "unknown") return null;
  if (write.kind === "remove")
    return row === null || row === "owner-deleted" ? [`${EFFECT}gone:${write.id}`] : [];
  if (row === null || row === "owner-deleted") return [];
  const hidden = hidesValue(write);
  const shows = hidden ? row.sensitive : !row.sensitive && row.value === write.value;
  if (phase === "adoption" && (hidden || !shows)) return null;
  if (write.kind === "add") return phase === "baseline" || shows ? [`${EFFECT}${row.id}`] : [];
  // Its write time tells a write since the send from the value it held already.
  return shows ? [`${EFFECT}${row.id}@${row.lastUpdate ?? ""}`] : [];
}

/** Without a comparison only the write's own process can confirm it. */
function reflection(
  read: ProjectionReads,
  intent: Intent,
  receipt: OperationReceipt,
): boolean | null {
  const before = read.operation(receipt.requestId)?.before;
  if (intent.write.kind === "remove") {
    const row = vaultWriteRow(read, intent);
    if (row === "unknown") return null;
    return (
      row === "owner-deleted" ||
      (row === null && before != null && !before.includes(`${EFFECT}gone:${intent.write.id}`))
    );
  }
  if (before == null) return null;
  return effectsOf(read, intent)?.some((handle) => !before.includes(handle)) ?? null;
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
  return reflection(read, intent, receipt) === false ? null : { kind: "succeeded" };
}

export const vaultWrite: OperationKind<"vault-write"> = {
  kind: "vault-write",
  executor: "zerops",
  reflected: (read, intent, receipt) => reflection(read, intent, receipt) === true,
  settledBy: settled,
  followsProcess: true,
  observedIn: (intent, receipt) => historyHolding(intent.projectId, receipt),
  reflectedIn: (intent, receipt) =>
    historyHolding(intent.projectId, receipt) === null ? null : vaultDetail(intent),
  effectHandles: (read, intent, _since, before) =>
    effectsOf(read, intent, before === undefined ? "baseline" : "adoption"),
};
