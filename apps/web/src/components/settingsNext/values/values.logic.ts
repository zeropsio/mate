import type { VaultView } from "@t3tools/client-runtime/data";
import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";

export function valuesPanelKind(view: VaultView) {
  return view.scopes.some((scope) => scope.editable) ? "edit" : "read";
}

/** Project Vault gives us editability. Its reveal transport carries no offer for this viewer. */
export function valuesPanel(input: VaultPanelBodyProps) {
  const { onReveal: _reveal, ...panel } = input;
  const { view, who, onRetry } = panel;
  if (valuesPanelKind(view) === "edit") return { kind: "edit", panel } as const;
  return { kind: "read", view, who, onRetry } as const;
}

export type ValuesPanel = ReturnType<typeof valuesPanel>;
