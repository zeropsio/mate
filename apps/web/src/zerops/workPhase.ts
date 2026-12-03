import type { WorkTab } from "../rightPanelStore";

export function workTab(state: string | undefined): WorkTab | undefined {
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
