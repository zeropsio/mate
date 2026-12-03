import type { WorkHome } from "@t3tools/client-runtime/zerops";

import type { WorkTab } from "../rightPanelStore";

export const WORK_TAB_OF_HOME = {
  working: "draft",
  checked: "preview",
  merged: "stage",
  live: "production",
  ended: undefined,
} as const satisfies Record<WorkHome, WorkTab | undefined>;
