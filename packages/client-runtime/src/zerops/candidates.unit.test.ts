import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ZeropsProject } from "./api/project.ts";
import type { ZeropsService } from "./api/service.ts";
import { deriveZeropsCandidates } from "./candidates.ts";
import { projectStatusOf, serviceStatusOf } from "./platformStatus.ts";

const project: ZeropsProject = {
  id: "project-1",
  name: "kanban",
  status: "ACTIVE",
  clientId: "org-1",
  publicZone: "fte8c51d7.prg1-zerops.zone",
  zeropsSubdomainHost: "2e1c",
};

const service = (id: string, name: string, type: string): ZeropsService => ({
  id,
  name,
  status: "ACTIVE",
  subdomainAccess: true,
  ports: [{ port: 8080, httpSupport: true }],
  base: type,
});

// witness: packages/client-runtime/src/zerops/candidates.ts | const containers = services.filter(isMateContainer); → const containers = services.filter((service) => "name" in service && service.name === "zcp");
it("ZV118: zcp is found by its service type, never by its name, and every zcp container is offered", () => {
  const candidates = deriveZeropsCandidates(
    project,
    [
      service("s1", "workspace", "zcp@1"),
      service("s2", "agent", "zcp@1"),
      service("s3", "zcp", "nodejs@22"),
    ],
    new Map<string, EnvironmentId>(),
  );
  expect(candidates.map((candidate) => candidate.service?.id)).toEqual(["s1", "s2"]);
});

// witness: packages/client-runtime/src/zerops/candidates.ts | status === "ACTIVE" || projectBeingMade(status) || projectStopsOrStarts(status); → status === "ACTIVE" || projectBeingMade(status);
it("ZV177: A project Zerops is stopping, holds stopped or is starting again keeps each Mate container the row it was while running, its own key and its container, and one with no Mate container stays the project's one row; breaks: a stopped Mate becomes a project row with no computer, so its page offers Go to projects instead of Start", () => {
  const services = [
    { ...service("s1", "workspace", "zcp@1"), status: "STOPPED" as const },
    { ...service("s2", "db", "postgresql@16"), status: "STOPPED" as const },
  ];
  for (const status of ["STOPPING", "STOPPED", "STARTING"] as const) {
    const stopped = { ...project, status };
    const [mate, ...rest] = deriveZeropsCandidates(stopped, services, new Map());
    expect(rest).toEqual([]);
    expect([mate?.key, mate?.service?.id, mate?.group]).toEqual([
      "project-1:s1",
      "s1",
      "unavailable",
    ]);
    const [plain, ...more] = deriveZeropsCandidates(stopped, services.slice(1), new Map());
    expect(more).toEqual([]);
    expect([plain?.key, plain?.service, plain?.missingContainer]).toEqual([
      "project-1",
      undefined,
      undefined,
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/candidates.ts | reason: `container is ${platformWord(service.status)}`, → reason: `container is ${String(service.status)}`,
it("ZV-UNKNOWNREASON: A Mate container or a project in a status this build does not know, the container with no address of its own to ask, is unavailable for Zerops' own word, as Zerops sent it; breaks: the row's reason reads container is [object Object]", () => {
  const told = { ...service("s1", "workspace", "zcp@1"), status: serviceStatusOf("PAUSED") };
  const container = { ...told, subdomainAccess: false };
  const [row] = deriveZeropsCandidates(project, [container], new Map<string, EnvironmentId>());
  expect(row?.reason).toBe("container is PAUSED");
  const [held] = deriveZeropsCandidates(
    { ...project, status: projectStatusOf("ARCHIVED") },
    [container],
    new Map<string, EnvironmentId>(),
  );
  expect(held?.reason).toBe("project is ARCHIVED");
});
