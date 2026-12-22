import * as Schema from "effect/Schema";
import { create } from "zustand";

import { storedStore } from "./lib/storedState";

const DiffRenderMode = Schema.Literals(["stacked", "split"]);
type DiffRenderMode = typeof DiffRenderMode.Type;

interface DiffPanelStoreState {
  /** How the Git browser draws a diff: its old and new lines stacked, or side by side. */
  diffRenderMode: DiffRenderMode;
  setDiffRenderMode: (mode: DiffRenderMode) => void;
}

/** The person's way of reading a diff, kept for their account. */
export const useDiffPanelStore = create<DiffPanelStoreState>()(
  storedStore("t3code:diff-panel-state:v2", { diffRenderMode: DiffRenderMode }, (set) => ({
    diffRenderMode: "stacked",
    setDiffRenderMode: (diffRenderMode) => set({ diffRenderMode }),
  })),
);
