import { useCallback } from "react";
import { useBoardWaits } from "./useTaskSourceSettings";

/** A release failure explicitly addressed to this reader can ask for their attention. */
export function useReleaseOnViewer(): (appId: string) => boolean {
  const { items } = useBoardWaits();
  return useCallback(
    (appId) => items.some((ask) => ask.appId === appId && ask.kind === "release-failed"),
    [items],
  );
}
