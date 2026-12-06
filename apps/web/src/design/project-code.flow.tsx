import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import type { ComponentProps } from "react";

import { CodeSection } from "~/components/settingsNext/code/CodeSection";

import { defineFlow, type EvidenceFixture } from "./mount";
import { diverged, synced, syncing, tokenRefused, weather } from "./project-code.fixtures";
import states from "./project-code.states";
import { projectApp, projectDetail, projectEvidence } from "./project-page.fixtures";

type Props = ComponentProps<typeof CodeSection>;

function fixture(
  groupId: string,
  projectName: string,
  repos: ReadonlyArray<RepoListEntry> | undefined,
  role: "owner" | "developer" = "owner",
): EvidenceFixture<Props> {
  return {
    kind: "evidence",
    props: { groupId, projectName },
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

const owner = fixture("wizzard", "Wizzard", [weather]);

export default defineFlow(states, {
  frame: "page",
  view: CodeSection,
  states: {
    "owner-not-on-github": owner,
    developer: fixture("wizzard", "Wizzard", [weather], "developer"),
    "three-states": fixture("harbor", "Harbor shop", [
      synced,
      tokenRefused,
      { ...weather, name: "harbor-infra" },
    ]),
    "syncing-and-diverged": fixture("harbor", "Harbor shop", [syncing, diverged]),
    "github-return": {
      ...owner,
      props: { ...owner.props, connectReturned: { repo: weather.name } },
      route: {
        path: "/group/$groupId/settings",
        entry: `/group/${owner.props.groupId}/settings?tab=code&mirror=${owner.props.groupId}&repo=${weather.name}`,
      },
    },
    reading: fixture("wizzard", "Wizzard", undefined),
    empty: fixture("wizzard", "Wizzard", []),
  },
});
