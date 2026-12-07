import type { VaultView } from "@t3tools/client-runtime/data";
import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";
import { vaultGroups } from "~/components/zerops/vault/vaultGroups.logic";

export type ValuesPanelKind = "edit" | "read" | "pending";

export function vaultCount(view: VaultView): string {
  const groups = vaultGroups(view, { kind: "everything" }, "");
  const count = groups.reduce((total, { entries }) => total + entries.length, 0);
  if (count === 0 && !view.complete)
    return view.status === "failed" ? "Couldn't read values" : "Reading values";
  return count === 0 ? "No values yet" : `${count} ${count === 1 ? "value" : "values"}`;
}

export function valuesPanelKind(view: VaultView): ValuesPanelKind {
  if (view.scopes.some((scope) => scope.editable)) return "edit";
  return view.complete || view.status === "failed" ? "read" : "pending";
}

/** Project Vault gives us editability. Its reveal transport carries no offer for this viewer. */
export function valuesPanel(input: VaultPanelBodyProps) {
  const { onReveal: _reveal, ...panel } = input;
  const { view, who, onRetry } = panel;
  if (valuesPanelKind(view) === "edit") return { kind: "edit", panel } as const;
  return { kind: "read", view, who, onRetry } as const;
}

export type ValuesPanel = ReturnType<typeof valuesPanel>;
