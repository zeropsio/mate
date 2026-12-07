// @vitest-environment happy-dom

import { viewerOffers } from "@t3tools/client-runtime/zerops/teamRoles";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { repoState } from "~/components/zerops/gitMirror.logic";
import { stateElement } from "~/design/mount";
import {
  diverged,
  gitStageAccess,
  synced,
  syncing,
  tokenRefused,
  weather,
} from "~/design/project-code.fixtures";
import projectCode from "~/design/project-code.flow";
import { NOW } from "~/design/time.fixtures";

import { codePress, codeReaders, codeRepositories } from "./code.logic";

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | if (canConnect && state.fix === "connect") → if (state.fix === "connect")
it("PCO1: Code offers Connect or Reconnect only to Owners and Admins, with a GitHub link where the repository can be opened there.", () => {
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

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | if (groupRead === "unavailable" || detailFailed) return { kind: "unavailable" }; → if (groupRead === "unavailable") return { kind: "unavailable" };
it("PCO2: Code distinguishes a pending repository read from a failed first read and keeps the repositories HQ already listed.", () => {
  expect(codeRepositories("reading", undefined)).toEqual({ kind: "reading" });
  expect(codeRepositories("known", undefined)).toEqual({ kind: "reading" });
  expect(codeRepositories("unavailable", undefined)).toEqual({ kind: "unavailable" });
  expect(codeRepositories("known", undefined, true)).toEqual({ kind: "unavailable" });
  expect(codeRepositories("known", [])).toEqual({ kind: "rows", entries: [] });
  expect(codeRepositories("known", [{ ...weather, name: RECIPE_REPO }, weather], true)).toEqual({
    kind: "rows",
    entries: [weather],
  });
});

// witness: apps/web/src/components/settingsNext/code/CodeSection.tsx | externalHref={action.href} → externalHref="https://github.com/acme/harbor-api"
it("PCO+1: A connected Code row opens its recorded GitHub remote from the whole row and shows the age of its recorded push.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    await act(() => root.render(stateElement(projectCode, "three-states")));
    const links = container.querySelectorAll<HTMLAnchorElement>(
      '[data-zerops-surface="project-code"] li > a',
    );
    expect(links).toHaveLength(1);
    const link = links[0];
    expect(link?.getAttribute("href")).toBe("https://github.com/acme/harbor-web");
    expect(link?.target).toBe("_blank");
    expect(link?.textContent).toContain("4 minutes ago");
    expect(link?.querySelector("button")).toBeNull();
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | ? { kind: "public" } → ? { kind: "unlisted", reason: "internal" }
it("PCO3: Code pairs each Git Stage repository with HQ's reader list, public visibility, or reason the list is unavailable.", () => {
  const answers = codeReaders({
    stage: { state: "known", ...gitStageAccess },
    extra: {
      state: "known",
      repositories: [
        { repo: synced.name, access: "unavailable", readers: [] },
        { repo: "internal-repo", access: "internal", readers: [] },
        { repo: "unsupported-host", access: "unsupported", readers: [] },
        { repo: "many-readers", access: "too_many", readers: [] },
        { repo: "without-readers", access: "listed", readers: [] },
      ],
    },
    reading: { state: "reading" },
    withheld: { state: "withheld" },
  });
  expect(Object.fromEntries(answers)).toEqual({
    [synced.name]: { kind: "listed", readers: ["ada-git", "bo-git"] },
    [syncing.name]: { kind: "public" },
    [tokenRefused.name]: { kind: "unlisted", reason: "unavailable" },
    "internal-repo": { kind: "unlisted", reason: "internal" },
    "unsupported-host": { kind: "unlisted", reason: "unsupported" },
    "many-readers": { kind: "unlisted", reason: "too_many" },
    "without-readers": { kind: "listed", readers: [] },
  });
});
