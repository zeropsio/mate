import { McpPanelBody } from "~/components/mcp/McpPanel";

import { mcpFixtures, type McpFixtureProps } from "./mcp.fixtures";
import states from "./mcp.states";
import { defineFlow } from "./mount";

export default defineFlow<(typeof states.states)[number], McpFixtureProps>(states, {
  view: McpPanelBody,
  frame: "panel",
  panel: { visit: "tools", mate: mcpFixtures.default.mateName },
  states: mcpFixtures,
});
