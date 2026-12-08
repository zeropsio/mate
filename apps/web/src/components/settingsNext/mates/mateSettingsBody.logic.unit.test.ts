import { McpServerName, ProviderDriverKind, type McpServerEntry } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { enabledMateToolNames } from "./mateSettingsBody.logic";

// witness: apps/web/src/components/settingsNext/mates/mateSettingsBody.logic.ts | !server.managed → server.managed
it("SNM25: The Tools summary names enabled tools the Mate's person added, excluding built-in, repository and disabled tools.", () => {
  const driver = ProviderDriverKind.make("codex");
  const tool: McpServerEntry = {
    name: McpServerName.make("github"),
    transport: { type: "http", url: "https://example.test/mcp" },
    managed: false,
    agents: [{ driver, state: "configured" }],
  };
  expect(
    enabledMateToolNames([
      { ...tool, name: McpServerName.make("zerops"), managed: true },
      tool,
      { ...tool, name: McpServerName.make("repo"), scope: "project" },
      {
        ...tool,
        name: McpServerName.make("off"),
        agents: [{ driver, state: "disabled" }],
      },
    ]),
  ).toEqual(["github"]);
});
