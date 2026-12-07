import type { ProjectTopologySnapshot } from "@t3tools/client-runtime/data";
import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import type { ZeropsTopologyService } from "@t3tools/client-runtime/zerops/topology";
import { McpServerName, ProviderDriverKind, type McpServerEntry } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { enabledMateToolNames, mateServices } from "./mateSettingsBody.logic";

// witness: apps/web/src/components/settingsNext/mates/mateSettingsBody.logic.ts | topology.servicesFailure !== undefined → topology.error !== undefined
it("SNM+1: The Workspace keeps the last named services when their list read fails, with a retry instead of healthy service links, while a usage failure alone leaves the list available.", () => {
  const api: ZeropsTopologyService = {
    serviceId: "runtime-api",
    hostname: "api",
    type: "nodejs@22",
    typeName: "Node.js",
    status: "ACTIVE",
    group: "runtimes",
    transient: false,
    routes: [],
    ports: [],
  };
  const reading: ProjectTopologySnapshot = {
    view: {
      project: { id: "garden", name: "Garden" },
      services: [{ ...api, serviceId: "computer", hostname: "zcp" }, api],
      warnings: [],
      usageRead: false,
    },
    liveness: "live",
    lastReadAt: undefined,
    error: "Usage is unavailable",
  };
  const offers = { connected: true, computerServiceId: "computer", platformLinks: true };
  const row = { id: "runtime-api", name: "api", type: "Node.js 22" };
  expect(mateServices(reading, offers)).toEqual({
    kind: "ready",
    rows: [{ ...row, href: serviceDashboardUrl("runtime-api") }],
  });
  expect(mateServices({ ...reading, servicesFailure: "Services are unavailable" }, offers)).toEqual(
    {
      kind: "failed",
      rows: [row],
    },
  );
  expect(mateServices(reading, { ...offers, connected: false })).toEqual({
    kind: "unavailable",
    names: ["api"],
  });
  expect(mateServices(reading, { ...offers, platformLinks: false })).toEqual({
    kind: "ready",
    rows: [row],
  });
});

// witness: apps/web/src/components/settingsNext/mates/mateSettingsBody.logic.ts | !server.managed → server.managed
it("SNM+2: The Tools summary names enabled tools the Mate's person added, excluding built-in, repository and disabled tools.", () => {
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
