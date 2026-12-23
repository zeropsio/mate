/**
 * The column beside the canvas: the design's layers, its components and its variables, one page
 * at a time under one switch.
 */
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";

import { LayersPanel } from "../layers/LayersPanel";
import { useDesignSession, useDesignSessionStore, type ColumnPage } from "../designSession";
import { ComponentsPage } from "./ComponentsPage";
import { VariablesPage } from "./VariablesPage";

const PAGES: ReadonlyArray<{ readonly page: ColumnPage; readonly label: string }> = [
  { page: "layers", label: "Layers" },
  { page: "components", label: "Components" },
  { page: "variables", label: "Variables" },
];

export function SystemColumn() {
  const store = useDesignSessionStore();
  const page = useDesignSession((s) => s.columnPage);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0 border-b border-border p-2">
        <ToggleGroup
          aria-label="What the column shows"
          className="w-full"
          onValueChange={(values: ReadonlyArray<unknown>) => {
            const picked = PAGES.find((each) => each.page === values[0]);
            if (picked !== undefined) store.getState().setColumnPage(picked.page);
          }}
          value={[page]}
        >
          {PAGES.map((each) => (
            <ToggleGroupItem className="flex-1" key={each.page} value={each.page}>
              {each.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {page === "components" ? (
        <ComponentsPage />
      ) : page === "variables" ? (
        <VariablesPage />
      ) : (
        <LayersPanel />
      )}
    </div>
  );
}
