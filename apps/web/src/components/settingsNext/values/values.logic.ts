import type { VaultPanelBodyProps } from "~/components/zerops/vault/VaultPanel";

/** Project Vault gives us editability. Its reveal transport carries no offer for this viewer. */
export function valuesPanel(input: VaultPanelBodyProps) {
  const { onReveal: _reveal, ...panel } = input;
  const { view, who, onRetry } = panel;
  if (view.scopes.some((scope) => scope.editable)) return { kind: "edit", panel } as const;
  return { kind: "read", view, who, onRetry } as const;
}

export type ValuesPanel = ReturnType<typeof valuesPanel>;
