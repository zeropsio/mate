import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { applicationOffers, organizationOffers } from "@t3tools/shared/zeropsOffers";
import type { PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { projectPageHeader, projectTabMarks, settingsSearch } from "./settingsNext.logic";

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | if (groupId !== undefined && raw.mirror !== groupId) return tabSearch; → if (groupId !== undefined && raw.mirror === groupId) return tabSearch;
it("SNP1: The project address defaults to Overview, keeps detail keys on their tab, and routes a matching GitHub return to Code.", () => {
  const cases = [
    [{}, {}],
    [{ tab: "overview" }, {}],
    [{ tab: "places" }, { tab: "places" }],
    [{ tab: "mates" }, { tab: "mates" }],
    [{ tab: "access" }, { tab: "access" }],
    [{ tab: "code" }, { tab: "code" }],
    [{ tab: "unknown" }, {}],
    [
      { tab: "places", place: "stage", domain: "x" },
      { tab: "places", place: "stage", domain: "x" },
    ],
    [{ tab: "code", place: "stage", domain: "x" }, { tab: "code" }],
    [{ tab: "places", domain: "x" }, { tab: "places" }],
    [
      { tab: "mates", mate: "theo" },
      { tab: "mates", mate: "theo" },
    ],
    [
      { tab: "places", place: "stage", mate: "theo" },
      { tab: "places", place: "stage" },
    ],
    [{ tab: "mates", mate: "" }, { tab: "mates" }],
    [{ ["setup"]: "mates", member: "theo", invite: true }, {}],
  ] as const;
  for (const [address, result] of cases) expect(settingsSearch(address)).toEqual(result);
  const returned = { mirror: "g1", repo: "web", "connect-seen": "10", github: "waiting" };
  expect(settingsSearch(returned, "g1")).toEqual({ tab: "code", ...returned });
  expect(settingsSearch(returned, "g2")).toEqual({});
  expect(settingsSearch({ ...returned, tab: "places", place: "stage" }, "g2")).toEqual({
    tab: "places",
    place: "stage",
  });
});

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | allSites: places.some(({ dot }) => dot === "running"), → allSites: places.length > 0,
it("SNP2: The project header draws the viewer’s actions and live sites, and the tab marks reflect failing places, open access requests and stopped repository sync.", () => {
  const roles = [
    ["OWNER", false, ["rename", "delete"]],
    ["ADMIN", false, ["rename", "delete"]],
    ["BASIC_USER", false, []],
    ["READ_ONLY", true, []],
  ] as const;
  for (const [roleCode, readOnlyTag, menu] of roles) {
    const permissions: PermissionFacts = {
      member: { roleCode, status: "ACTIVE", canCreateProjects: false },
      project: (id) => (id === "stage" ? {} : undefined),
    };
    const viewer = {
      app: applicationOffers(permissions, {
        projectIds: ["stage"],
        placements: [],
        production: null,
      }),
      org: organizationOffers(permissions),
    };
    expect(projectPageHeader(viewer, [{ dot: "running" }])).toEqual({
      allSites: true,
      menu,
      readOnlyTag,
    });
    expect(projectPageHeader(viewer, [])).toEqual({
      allSites: false,
      menu,
      readOnlyTag,
    });
    expect(projectPageHeader(viewer, [{ dot: "none" }]).allSites).toBe(false);
  }
  expect(projectPageHeader({}, [])).toEqual({ allSites: false, menu: [], readOnlyTag: false });

  const since = "2026-11-25T10:00:00.000Z";
  const calm = { places: [{ trouble: false }], openAccess: 0, now: Date.parse(since) };
  expect(projectTabMarks(calm)).toEqual({});
  expect(projectTabMarks({ ...calm, places: [{ trouble: true }] })).toEqual({ places: "danger" });
  expect(projectTabMarks({ ...calm, openAccess: 2 })).toEqual({ access: 2 });
  const remote = {
    url: "https://github.com/example/site.git",
    repositoryId: "1",
    keptAt: since,
    keptBy: "developer",
    expiresAt: null,
    invalidSince: since,
    via: "token",
    githubAppId: null,
  } as const;
  const repo = { name: "site", mainHead: null, updatedAt: since, remote } satisfies RepoListEntry;
  expect(projectTabMarks({ ...calm, repos: [repo] })).toEqual({ code: "danger" });
  expect(
    projectTabMarks({ ...calm, repos: [{ ...repo, remote: { ...remote, invalidSince: null } }] }),
  ).toEqual({});
});
