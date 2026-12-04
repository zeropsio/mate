import { appLazy } from "../lib/appChunks";

export const McpPanel = appLazy(() =>
  import("./mcp/McpPanel").then((module) => ({ default: module.McpPanel })),
);

export const PersonaPanel = appLazy(() =>
  import("./persona/PersonaPanel").then((module) => ({ default: module.PersonaPanel })),
);
