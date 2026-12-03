import { expect, it } from "vite-plus/test";

import type { ZeropsProject } from "./api/project.ts";
import { deriveCanonicalGroups, projectNameInApp } from "./groups.ts";
import { placementsOf } from "./hq/placement.ts";

// witness: packages/client-runtime/src/zerops/groups.ts | if (groupId === undefined) { → if (groupId === undefined && !project.tagList?.length) {
it("ZV122: A project joins an application only where HQ places it, whatever its tags", () => {
  const planted: ZeropsProject = {
    id: "planted",
    name: "planted",
    status: "ACTIVE",
    tagList: ["mate:g:aaa", "mate:role:dev", "mate:name:Acme"],
  };
  const placed: ZeropsProject = {
    id: "placed",
    name: "Shop - production",
    status: "ACTIVE",
    tagList: ["mate:g:aaa", "mate:role:dev"],
    hq: { appId: "bbb", appName: "Shop", kind: "production", mate: null },
  };
  const tree = deriveCanonicalGroups([planted, placed], { order: "name" });
  expect(
    tree.groups.map((group) => [
      group.groupId,
      group.environments.map((entry) => [entry.project?.id, entry.role]),
    ]),
  ).toEqual([["bbb", [["placed", "prod"]]]]);
  expect(tree.ungrouped.map((project) => project.id)).toEqual(["planted"]);
});

// witness: packages/client-runtime/src/zerops/groups.ts | project.hq?.mateName?.trim() || project.name → project.name
it("ZV504: A Mate keeps its own name while HQ and Zerops show different application names", () => {
  const project = { id: "p1", name: "Workshop - Robin - East", status: "ACTIVE" };
  const placement = (appName: string) =>
    placementsOf({
      apps: [
        {
          id: "app",
          name: appName,
          projects: [
            { projectId: "p1", name: `${appName} - Robin - East`, kind: "mate", mate: {} },
          ],
        },
      ],
      ungrouped: [],
    }).get(project.id);

  const before = placement("Workshop");
  const after = placement("Studio");
  const renamed = { ...project, name: "Studio - Robin - East" };
  expect([
    projectNameInApp({ ...project, hq: before }),
    projectNameInApp({ ...project, hq: after }),
    projectNameInApp({ ...renamed, hq: before }),
    projectNameInApp({ ...renamed, hq: after }),
  ]).toEqual(["Robin - East", "Robin - East", "Robin - East", "Robin - East"]);
});
