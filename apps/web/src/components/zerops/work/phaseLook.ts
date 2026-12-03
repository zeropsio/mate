import type { WorkTab } from "~/rightPanelStore";

export const showsWorkPhaseCount = (tab: WorkTab) => tab !== "production";

export const PLACE_COLOR = {
  production: "var(--color-status-ok)",
  stage: "var(--color-status-busy)",
  preview: "var(--zerops-mate-tint-violet)",
  draft: "var(--color-status-attention)",
} as const;
