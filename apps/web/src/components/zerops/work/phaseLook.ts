import type { WorkTab } from "~/rightPanelStore";

import type { WorkPhase } from "./work.logic";

export type WorkTabPhase = Pick<WorkPhase, "count" | "waits" | "activity">;

/** Reading keeps the word. The compact layout can fold any other closed tab's word. */
export function workPhaseHead(
  tab: WorkTab,
  phase: WorkTabPhase,
  reading: boolean,
  active: boolean,
) {
  if (reading) return { mark: null, count: null, waits: 0, foldWord: false } as const;
  return {
    mark: phase.activity?.tone ?? (phase.count === 0 ? "empty" : "holds"),
    count: tab === "production" || phase.count === 0 ? null : phase.count,
    waits: tab === "draft" || tab === "preview" ? phase.waits : 0,
    foldWord: !active,
  } as const;
}

export const PLACE_COLOR = {
  production: "var(--color-status-ok)",
  stage: "var(--color-status-busy)",
  preview: "var(--zerops-mate-tint-violet)",
  draft: "var(--color-status-attention)",
} as const;
