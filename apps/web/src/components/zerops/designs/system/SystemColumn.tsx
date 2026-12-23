/**
 * What the card under the canvas's left bar shows: the design's layers, its components or its
 * variables, each opened by its own press on that bar. Its history is a card of its own in the
 * same place (`history/HistoryCard.tsx`).
 */
import { LayersPanel } from "../layers/LayersPanel";
import { useDesignSession } from "../designSession";
import { ComponentsPage } from "./ComponentsPage";
import { VariablesPage } from "./VariablesPage";

export function SystemColumn({
  onWidth,
}: {
  /** A page says how wide the column must be for what it holds (three themes' values). */
  readonly onWidth?: (width: number) => void;
}) {
  const page = useDesignSession((s) => s.columnPage);
  return (
    <div className="flex min-h-0 flex-1 flex-col pt-1.5">
      {page === "components" ? (
        <ComponentsPage />
      ) : page === "variables" ? (
        <VariablesPage {...(onWidth === undefined ? {} : { onWidth })} />
      ) : (
        <LayersPanel />
      )}
    </div>
  );
}
