import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";

import type { SettingsSearch } from "~/components/settingsNext/settingsNext.logic";

import type { EvidenceFixture, FlowEvidence } from "./mount";
import { showHarnessPlaces } from "./placeSitesFixtures";
import {
  matePlacement,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureOrg,
  stopServices,
  zeropsProject,
} from "./project-page.fixtures";

const appId = "wizzard";
const name = "Wizzard";
const production = "wizzard-production";
const amos = "wizzard-amos";
const liveAt = "2026-11-25T10:00:00.000Z";
const sha = "d1f460480b2566d9038b5aaf28bae96581f44567";
const host = "weather.example.test";
const roleGroups = [
  ["OWNER", ["Ada", "Karel"]],
  [
    "ADMIN",
    [
      "Eli",
      "Jana",
      "Jules",
      "Kai",
      "Lea",
      "Marek",
      "Nia",
      "Oskar",
      "Paula",
      "Ren",
      "Sam",
      "Tess",
      "Vera",
    ],
  ],
  ["BASIC_USER", ["Kim"]],
  ["NO_ACCESS", ["horejsi-prsi"]],
] as const;
const members = roleGroups.flatMap(([roleCode, names]) =>
  names.map((fullName) => {
    const userId = fullName.toLowerCase();
    return {
      id: userId === "ada" ? "studio-membership" : userId,
      userId,
      status: "ACTIVE",
      roleCode,
      user: { id: userId, fullName },
    };
  }),
);
const grant = { clientUserId: "horejsi-prsi", roleCode: "READ_ONLY" };
const roster: NonNullable<FlowEvidence["account"]>["commits"][number] = {
  kind: "baseline-commit",
  scope: `zerops:${projectFixtureOrg}:members:${projectFixtureOrg}`,
  generation: 0,
  via: "zerops-read",
  members: [projectFixtureOrg],
  rows: [
    {
      family: "organizationMembers",
      id: projectFixtureOrg,
      value: members,
      revision: { kind: "zerops", version: 1 },
    },
  ],
};
const version = {
  name: "v0.1.0",
  label: "v0.1.0",
  branch: "main",
  sha,
  commit: sha.slice(0, 7),
  taggedBy: undefined,
};
const live = stopServices(production, {
  state: "known",
  asOf: { ordinal: 1, atMs: Date.parse(liveAt) },
  coverage: "complete",
  freshness: { kind: "live" },
  value: { kind: "running", activatedAt: liveAt, version },
});
const detail = projectDetail(appId, [
  { kind: "repos", value: [{ name: "weather", mainHead: sha, updatedAt: liveAt, remote: null }] },
  { kind: "recipe", tier: "stage", value: { state: "absent" } },
  {
    kind: "recipe",
    tier: "production",
    value: {
      state: "present",
      mainHead: sha,
      importYaml: `services:
  - hostname: web
    type: nodejs@22
    buildFromGit: https://hq.example.test/git/${projectFixtureOrg}/${appId}/weather.git
`,
    },
  },
  { kind: "releases", value: [] },
]);

showHarnessPlaces(appId, name, [
  {
    kind: "production",
    name: "Production",
    projectId: production,
    version: version.label,
    addresses: [{ service: "web", url: `https://${host}` }],
  },
]);

function wizzard(
  search: SettingsSearch,
  reader = false,
): EvidenceFixture<{
  groupId: string;
  search: SettingsSearch;
}> {
  return {
    kind: "evidence",
    props: { groupId: appId, search },
    route: { path: "/group/$groupId/settings", entry: `/group/${appId}/settings` },
    evidence: projectEvidence({
      viewerId: reader ? "horejsi-prsi" : "ada",
      membershipId: reader ? grant.clientUserId : "studio-membership",
      roleCode: reader ? "NO_ACCESS" : "OWNER",
      organization: { build: "dev", viewer: { firstSignedInAt: null, founder: false } },
      apps: [
        projectApp(appId, name, {
          projectIds: [amos, production],
          environments: [
            {
              id: HqEnvironmentId.make(production),
              target: { kind: "zerops", projectId: ProjectId.make(production) },
              tier: "production",
              name: "Production",
              order: 1,
              sources: ["release"],
              keyHeld: true,
              keyInvalid: false,
              jobs: [],
              release: null,
              birth: null,
            },
          ],
          asks: { "c:weather:1": { kind: "accept", since: liveAt } },
        }),
      ],
      placements: [
        matePlacement(appId, amos, "Amos", {
          mine: !reader,
          entry: reader ? "watches" : "operates",
        }),
      ],
      projects: [
        {
          ...zeropsProject(amos, "Amos", ["mate"]),
          userRoles: [grant],
        },
        {
          ...zeropsProject(production, "Wizzard Production"),
          userRoles: [grant],
        },
      ],
      services: [
        {
          id: `${production}-web`,
          projectId: production,
          name: "web",
          status: "ACTIVE",
          base: "nodejs@22",
        },
      ],
      stopServices: { [production]: live },
      commits: [roster, detail],
    }),
  };
}

export const projectHomeFixtures = {
  "overview-wizzard": wizzard({}),
  "places-wizzard": wizzard({ tab: "places" }),
  "mates-wizzard": wizzard({ tab: "mates" }),
  "access-wizzard": wizzard({ tab: "access" }),
  "code-wizzard": wizzard({ tab: "code" }),
  "reader-wizzard": wizzard({}, true),
};
