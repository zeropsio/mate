import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";

import { defineFlow, type EvidenceFixture } from "./mount";
import {
  archived,
  diverged,
  emptyRepository,
  gone,
  mainRefused,
  gitStageAccess,
  nearlyFull,
  sized,
  synced,
  syncing,
  tokenRefused,
  weather,
} from "./project-code.fixtures";
import states from "./project-code.states";
import {
  knownProjectFixture,
  projectApp,
  projectDetail,
  projectEvidence,
  projectFixtureBaseline,
  projectFixtureEnvironment,
  projectFixtureOrg,
  projectFixtureWeb,
  stopServices,
  zeropsProject,
} from "./project-page.fixtures";

const settingsRoute = "/group/$groupId/settings";
const wizzard = "wizzard";
const wizzardName = "Wizzard";
const harbor = "harbor";
const harborName = "Harbor shop";

type Props = ComponentProps<typeof SettingsNext>;

function CodeTabFrame(props: Props) {
  return (
    <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[435px_minmax(0,1fr)] max-md:grid-cols-1">
      <div aria-hidden="true" className="bg-sidebar max-md:hidden" />
      <SettingsNext {...props} />
    </div>
  );
}

function fixture(
  groupId: string,
  projectName: string,
  repos: ReadonlyArray<RepoListEntry> | undefined,
  {
    developer = false,
    gitStage = false,
  }: { readonly developer?: boolean; readonly gitStage?: boolean } = {},
): EvidenceFixture<Props> {
  const stageId = `${groupId}-stage`;
  const gitStageId = `${groupId}-git-stage`;
  const stageName = `${projectName} Stage`;
  const stageCommit = "8f9db12";
  const membershipId = "studio-membership";
  const stage = {
    ...zeropsProject(stageId, stageName),
    ...(developer ? { userRoles: [{ clientUserId: membershipId, roleCode: "BASIC_USER" }] } : {}),
  };
  const app = projectApp(groupId, projectName, {
    projectIds: [stageId],
    environments: [
      projectFixtureEnvironment(stageId, "stage", "Stage"),
      ...(gitStage
        ? [
            {
              ...projectFixtureEnvironment(gitStageId, "stage", "Git Stage", 2),
              target: { kind: "git", branch: "main", delivery: "direct" } as const,
              jobs: [],
            },
          ]
        : []),
    ],
  });
  const accessId = JSON.stringify([projectFixtureOrg, groupId, gitStageId]);
  return {
    kind: "evidence",
    props: { groupId, search: { tab: "code" } },
    route: { path: settingsRoute, entry: `/group/${groupId}/settings?tab=code` },
    evidence: projectEvidence({
      apps: [app],
      organization: { build: "fixture", viewer: { firstSignedInAt: null, founder: false } },
      projects: [stage],
      placements: [
        {
          appId: groupId,
          projectId: stageId,
          name: stageName,
          kind: "devstage",
          person: { mine: false, entry: "operates" },
        },
      ],
      services: [
        {
          ...projectFixtureWeb(stageId),
          activeAppVersion: { id: `${stageId}-build`, name: stageCommit, source: "GIT" },
        },
      ],
      stopServices: {
        [stageId]: stopServices(
          stageId,
          knownProjectFixture({
            kind: "running",
            activatedAt: weather.updatedAt,
            version: {
              name: undefined,
              commit: stageCommit,
              sha: stageCommit,
              taggedBy: undefined,
              label: stageCommit,
            },
          }),
        ),
      },
      commits: [
        ...(repos === undefined ? [] : [projectDetail(groupId, [{ kind: "repos", value: repos }])]),
        ...(gitStage
          ? [
              projectFixtureBaseline(`hq:${projectFixtureOrg}:git-stage-access:${accessId}`, [
                {
                  family: "hqGitStageAccess",
                  id: accessId,
                  revision: { kind: "hq", incarnation: "fixture", revision: 1 },
                  value: gitStageAccess,
                },
              ]),
            ]
          : []),
      ],
      membershipId,
      roleCode: developer ? "NO_ACCESS" : "OWNER",
      canCreateProjects: true,
    }),
  };
}

const owner = fixture(wizzard, wizzardName, [weather]);

export default defineFlow(states, {
  frame: "page",
  view: CodeTabFrame,
  states: {
    "owner-not-on-github": owner,
    developer: fixture(wizzard, wizzardName, [weather, synced], { developer: true }),
    "nebius-code": fixture(harbor, harborName, [
      synced,
      tokenRefused,
      { ...weather, name: "harbor-infra" },
    ]),
    "syncing-and-diverged": fixture(harbor, harborName, [syncing, diverged]),
    "github-lost": fixture(harbor, harborName, [archived, gone, mainRefused, synced]),
    "github-return": {
      ...owner,
      props: { groupId: wizzard, search: { tab: "code", mirror: wizzard, repo: weather.name } },
      route: {
        path: settingsRoute,
        entry: `/group/${wizzard}/settings?tab=code&mirror=${wizzard}&repo=${weather.name}`,
      },
    },
    reading: fixture(wizzard, wizzardName, undefined),
    unavailable: { ...owner, evidence: projectEvidence({ apps: [], projects: [] }) },
    "git-stage-readers": fixture(harbor, harborName, [synced, syncing, tokenRefused, weather], {
      gitStage: true,
    }),
    empty: fixture(wizzard, wizzardName, []),
    "p2empty-code": fixture(wizzard, wizzardName, []),
    "almost-full": fixture(harbor, harborName, [sized, emptyRepository, nearlyFull]),
  },
});
