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

import { codePress, codeReaders, codeRepositories, codeRowOpens } from "./code.logic";

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | if (!canConnect) return null; → if (canConnect === undefined) return null;
it("PCO1: Code offers Connect or Reconnect only to Owners and Admins, Reconnect only where the repository is on GitHub.", () => {
  const states = [weather, syncing, synced, diverged, tokenRefused].map((repo) =>
    repoState(repo, { apps: null, orgName: undefined, now: NOW }),
  );
  const writePresses = [{ kind: "connect" }, null, null, null, { kind: "reconnect" }];
  const readPresses = [null, null, null, null, null];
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

// witness: apps/web/src/components/zerops/gitMirror.logic.ts | const pushed = age === undefined ? undefined : `pushed ${age}`; → const pushed = undefined;
it("PCO4: A connected Code row shows the age of its recorded push.", async () => {
  const container = await renderCode();
  try {
    const rows = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')];
    expect(rows.find((row) => row.textContent?.includes("harbor-web"))?.textContent).toContain(
      "4 minutes ago",
    );
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/settingsNext/code/code.logic.ts | query: { view: "changes" }, → query: {},
it("PCO+1: Every Code row leads to its repository in our Git, on Changes while the Mates' changes are open there, and its line counts them by standing.", async () => {
  expect(codeRowOpens(undefined)).toEqual({ query: {}, changes: undefined });
  expect(codeRowOpens({ open: 1, words: "Waiting for review" })).toEqual({
    query: { view: "changes" },
    changes: "1 open change · Waiting for review",
  });
  expect(codeRowOpens({ open: 3, words: "2 Waiting for review, 1 Failed" })).toEqual({
    query: { view: "changes" },
    changes: "3 open changes · 2 Waiting for review, 1 Failed",
  });
  const container = await renderCode();
  try {
    const links = [
      ...container.querySelectorAll<HTMLAnchorElement>('[data-zerops-surface="project-code"] li a'),
    ];
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const url = new URL(link.href, "http://localhost");
      expect(url.searchParams.get("tab")).toBe("code");
      expect(link.textContent?.startsWith(url.searchParams.get("repo") ?? "∅")).toBe(true);
      expect(link.target).not.toBe("_blank");
    }
  } finally {
    await unmountCode(container);
  }
});

// witness: apps/web/src/components/settingsNext/code/CodeSection.tsx | render={<RepositoryPageLink groupId={groupId} query={opens.query} repo={entry.name} />} → control={connect} render={<RepositoryPageLink groupId={groupId} query={opens.query} repo={entry.name} />}
it("PCO+2: A Code row's Connect or Reconnect stands beside the row's way to its repository, never inside it.", async () => {
  const container = await renderCode();
  try {
    const rows = [...container.querySelectorAll('[data-zerops-surface="project-code"] li')];
    const presses = rows.flatMap((row) => [...row.querySelectorAll("button")]);
    expect(presses.map((press) => press.textContent)).toEqual(["Reconnect…", "Connect to GitHub…"]);
    for (const press of presses) expect(press.closest("a")).toBeNull();
  } finally {
    await unmountCode(container);
  }
});

const roots = new WeakMap<
  HTMLElement,
  { unmount: () => void; flag: PropertyDescriptor | undefined }
>();

async function renderCode() {
  const flag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  roots.set(container, { unmount: () => root.unmount(), flag });
  await act(() => root.render(stateElement(projectCode, "three-states")));
  return container;
}

async function unmountCode(container: HTMLElement) {
  const held = roots.get(container);
  await act(() => held?.unmount());
  container.remove();
  if (held?.flag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", held.flag);
  else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
}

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
