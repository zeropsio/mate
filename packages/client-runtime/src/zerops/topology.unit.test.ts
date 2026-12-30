import { expect, it } from "vite-plus/test";

import type { ZeropsProject } from "./api/project.ts";
import type { ZeropsService } from "./api/service.ts";
import { grantedNothing, projectTopology } from "./topology.ts";

const project: ZeropsProject = { id: "p1", name: "weather", status: "ACTIVE" };

const service = (
  name: string,
  type: string,
  category: string,
  sent: Partial<ZeropsService> = {},
): ZeropsService => ({
  id: name,
  name,
  status: "ACTIVE",
  serviceStackTypeInfo: { serviceStackTypeCategory: category },
  base: type,
  ...sent,
});

// witness: packages/client-runtime/src/zerops/topology.ts | if (isZcpServiceType(typeVersion) || isPoolOrSandboxServiceType(typeVersion)) { → if (isZcpServiceType(typeVersion)) {
it("ZV129: System services are left out of a project's topology but zcp never is; pools and Box count as infrastructure", () => {
  const view = projectTopology(
    project,
    [
      service("core", "core@2", "SYSTEM", { isSystem: true }),
      service("zcp", "zcp@1", "USER"),
      service("apppool", "swarm@1", "USER"),
      service("box", "ubuntu/zbox@1", "STANDARD"),
      service("app", "nodejs@22", "USER"),
      service("db", "postgresql@16", "STANDARD"),
    ],
    [],
  );
  expect(view.services.map((row) => [row.hostname, row.group])).toEqual([
    ["zcp", "infrastructure"],
    ["apppool", "infrastructure"],
    ["box", "infrastructure"],
    ["app", "runtimes"],
    ["db", "data"],
  ]);
});

// witness: packages/client-runtime/src/zerops/topology.ts |   usage.cores.limit === 0 && usage.memoryGb.limit === 0; →   usage.diskGb.limit === 0;
it("TOPO-GRANT: A service whose containers were granted no CPU and no memory runs nothing, whatever its status says, and one granted some that uses none does run; breaks: a production that answers 502 stands in its list as 0 CPU, as if it were idle", () => {
  const usage = (cores: number, memory: number) => ({
    containers: 1,
    cores: { used: 0, limit: cores },
    memoryGb: { used: 0, limit: memory },
    diskGb: { used: 0.006, limit: 1 },
  });
  expect([grantedNothing(usage(0, 0)), grantedNothing(usage(1, 0.5))]).toEqual([true, false]);
});
