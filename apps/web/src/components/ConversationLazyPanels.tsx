import { appLazy } from "../lib/appChunks";
import { designTailwind } from "./zerops/designs/panel/designTailwind";

export const AgentsPanel = appLazy(() =>
  import("./AgentsPanel").then((module) => ({ default: module.AgentsPanel })),
);
export const LazyComputerPanel = appLazy(() =>
  import("./zerops/ZeropsComputerPanel").then((module) => ({
    default: module.ZeropsComputerPanel,
  })),
);
export const LazyCodeChanges = appLazy(() =>
  import("./CodeChanges").then((module) => ({ default: module.CodeChanges })),
);
export const ZeropsDataPanel = appLazy(() =>
  import("./zerops/ZeropsDataPanel").then((module) => ({ default: module.ZeropsDataPanel })),
);
export const CrewPanel = appLazy(() =>
  import("./zerops/crew/CrewPanel").then((module) => ({ default: module.CrewPanel })),
);
export const ZeropsProjectsPage = appLazy(() =>
  import("./zerops/ZeropsProjectsPage").then((module) => ({
    default: module.ZeropsProjectsPage,
  })),
);
export const McpPanel = appLazy(() =>
  import("./mcp/McpPanel").then((module) => ({ default: module.McpPanel })),
);
export const ExpressPanel = appLazy(() =>
  import("./express/ExpressPanel").then((module) => ({ default: module.ExpressPanel })),
);
export const LazyReviewCanvas = appLazy(() =>
  import("./zerops/designs/review/ReviewCanvas").then((module) => ({
    default: module.ReviewCanvas,
  })),
);
// The script a design's pages are built with comes beside its panel's code: the canvas waits for
// both, never for one after the other.
export const LazyDesignPanel = appLazy(() =>
  Promise.all([import("./zerops/designs/panel/DesignPanel"), designTailwind()]).then(
    ([module]) => ({ default: module.DesignPanel }),
  ),
);
/** A design's tab while its Mate's stage stands: the design as the project saved it. */
export const LazyDesignStandIn = appLazy(() =>
  import("./zerops/designs/panel/DesignStandIn").then((module) => ({
    default: module.DesignStandIn,
  })),
);
export const MatePersonaPanel = appLazy(() =>
  import("./persona/PersonaPanel").then((module) => ({ default: module.PersonaPanel })),
);
export const LazyMateAccessSelect = appLazy(() =>
  import("./chat/accessChoices").then((module) => ({ default: module.MateAccessSelect })),
);
export const VaultPanelContainer = appLazy(() =>
  import("./zerops/vault/VaultPanelContainer").then((module) => ({
    default: module.VaultPanelContainer,
  })),
);
export const MateServicesTab = appLazy(() =>
  import("./settingsNext/mates/MateServices").then((module) => ({
    default: module.MateServicesPanel,
  })),
);
export const FilePreviewPanel = appLazy(() => import("./files/FilePreviewPanel"));
