import { expect, it } from "vite-plus/test";

import type { ZeropsProject } from "./api/project.ts";
import { deriveCanonicalGroups, projectNameInApp, renamedProjectName } from "./groups.ts";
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

// witness: packages/client-runtime/src/zerops/groups.ts | return appProjectName(label, own); → return appProjectName(label, own) === project.name.trim() ? undefined : appProjectName(label, own);
it("ZV-RENAMEDINZEROPS: A Mate renamed in Zerops behind HQ's back is renamed again from its page whenever the typed name differs from the name shown, and only the name shown is no change; breaks: its Rename closes with nothing sent, the page keeping HQ's old name for good", () => {
  const hq = placementsOf({
    apps: [
      {
        id: "app",
        name: "Big Shock",
        projects: [{ projectId: "p1", name: "Big Shock - Dick Shock", kind: "mate", mate: {} }],
      },
    ],
    ungrouped: [],
  }).get("p1");
  const project = { id: "p1", name: "Big Shock - Bob Shock", status: "ACTIVE", hq };
  expect([
    projectNameInApp(project),
    renamedProjectName(project, "Bob Shock"),
    renamedProjectName(project, "Dick Shock"),
  ]).toEqual(["Dick Shock", "Big Shock - Bob Shock", undefined]);
});
