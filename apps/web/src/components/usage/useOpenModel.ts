import { useCallback, useState } from "react";
import type { ModelTotals } from "@t3tools/shared/usageMerge";

/** The model whose dialog is open, as the report shown now counts it: one gone from it closes. */
export function useOpenModel(models: readonly ModelTotals[]) {
  const [selected, select] = useState<Pick<ModelTotals, "provider" | "model"> | null>(null);
  const shown =
    selected === null
      ? null
      : (models.find((row) => row.provider === selected.provider && row.model === selected.model) ??
        null);
  if (selected !== null && shown === null) select(null);
  const open = useCallback((model: ModelTotals | null) => select(model), []);
  return [shown, open] as const;
}
