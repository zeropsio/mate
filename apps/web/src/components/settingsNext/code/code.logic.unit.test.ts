import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { expect, it } from "vite-plus/test";

import { repoState } from "~/components/zerops/gitMirror.logic";
import { diverged, synced, syncing, tokenRefused, weather } from "~/design/project-code.fixtures";
import { NOW } from "~/design/time.fixtures";

import { codePress } from "./code.logic";

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | if (canConnect && state.fix === "connect") → if (state.fix === "connect")
it("PCO+1: Code offers Connect or Reconnect only to Owners and Admins, with a GitHub link where the repository can be opened there.", () => {
  const states = [weather, syncing, synced, diverged, tokenRefused].map((repo) =>
    repoState(repo, { apps: null, orgName: undefined, now: NOW }),
  );
  const writePresses = [
    { kind: "connect" },
    { kind: "open", href: "https://github.com/acme/harbor-docs" },
    { kind: "open", href: "https://github.com/acme/harbor-web" },
    { kind: "open", href: "https://github.com/acme/harbor-web" },
    { kind: "reconnect" },
  ];
  const readPresses = [
    null,
    { kind: "open", href: "https://github.com/acme/harbor-docs" },
    { kind: "open", href: "https://github.com/acme/harbor-web" },
    { kind: "open", href: "https://github.com/acme/harbor-web" },
    { kind: "open", href: "https://github.com/acme/harbor-api" },
  ];
  const cases = [
    { name: "Owner", roleCode: "OWNER", canCreateProjects: true, presses: writePresses },
    { name: "Admin", roleCode: "ADMIN", canCreateProjects: true, presses: writePresses },
    { name: "Developer", roleCode: "NO_ACCESS", canCreateProjects: true, presses: readPresses },
    { name: "Read-only", roleCode: "READ_ONLY", canCreateProjects: false, presses: readPresses },
  ];
  for (const { name, roleCode, canCreateProjects, presses } of cases) {
    const viewer = viewerOffers({ activeOrganization: { roleCode, canCreateProjects } });
    expect(
      states.map((state) => codePress(state, viewer.connectGithub)),
      name,
    ).toEqual(presses);
  }
});
