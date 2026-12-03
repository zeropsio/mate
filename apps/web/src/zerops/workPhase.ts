import type { PHASE_WORDS } from "@t3tools/client-runtime/zerops";

export function workPhase(state: string | undefined): keyof typeof PHASE_WORDS | undefined {
  switch (state) {
    case "notStarted":
    case "making":
      return "draft";
    case "checked":
      return "preview";
    case "merged":
      return "stage";
    case "live":
      return "production";
  }
}
