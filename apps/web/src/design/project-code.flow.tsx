import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { SettingsNext } from "~/components/settingsNext/SettingsNext";

import { defineFlow, type EvidenceFixture } from "./mount";
import { diverged, synced, syncing, tokenRefused, weather } from "./project-code.fixtures";
import states from "./project-code.states";
import { projectApp, projectDetail, projectEvidence } from "./project-page.fixtures";

const settingsRoute = "/group/$groupId/settings";
const wizzard = "wizzard";
const wizzardName = "Wizzard";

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
  role: "owner" | "developer" = "owner",
): EvidenceFixture<Props> {
  return {
    kind: "evidence",
    props: { groupId, search: { tab: "code" } },
    route: { path: settingsRoute, entry: `/group/${groupId}/settings?tab=code` },
    evidence: projectEvidence({
      apps: [projectApp(groupId, projectName)],
      projects: [],
      commits:
        repos === undefined ? [] : [projectDetail(groupId, [{ kind: "repos", value: repos }])],
      roleCode: role === "owner" ? "OWNER" : "NO_ACCESS",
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
    developer: fixture(wizzard, wizzardName, [weather], "developer"),
    "three-states": fixture("harbor", "Harbor shop", [
      synced,
      tokenRefused,
      { ...weather, name: "harbor-infra" },
    ]),
    "syncing-and-diverged": fixture("harbor", "Harbor shop", [syncing, diverged]),
    "github-return": {
      ...owner,
      props: { groupId: wizzard, search: { tab: "code", mirror: wizzard, repo: weather.name } },
      route: {
        path: settingsRoute,
        entry: `/group/${wizzard}/settings?tab=code&mirror=${wizzard}&repo=${weather.name}`,
      },
    },
    reading: fixture(wizzard, wizzardName, undefined),
    empty: fixture(wizzard, wizzardName, []),
  },
});
