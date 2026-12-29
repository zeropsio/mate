// @vitest-environment happy-dom

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vite-plus/test";

import { archiveOne, archiveReading } from "../../design/archive.fixtures";
import { archivedLeftWords } from "../../zerops/mateArchives";
import { findJumpPages } from "../zerops/jumpPages";
import { ArchiveView, type ArchiveViewProps } from "./ArchiveSettings";

/** The archive at `at`, drawn in a router. */
async function openArchive(props: ArchiveViewProps, at: string) {
  const root = createRootRoute();
  const archive = createRoute({
    getParentRoute: () => root,
    path: "/settings/archived",
    component: () => createElement(ArchiveView, props),
  });
  const router = createRouter({
    routeTree: root.addChildren([archive]),
    history: createMemoryHistory({ initialEntries: [at] }),
  });
  const host = document.body.appendChild(document.createElement("div"));
  const view = createRoot(host);
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  await act(() => view.render(createElement(RouterProvider, { router })));
  return {
    router,
    host,
    close: async () => {
      await act(() => view.unmount());
      host.remove();
      if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
      else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    },
  };
}

// witness: apps/web/src/components/settings/ArchiveSettings.tsx | searchableSetting("archive").id → searchableSetting("archive").title
it("TI-ARCHIVE-JUMP: Jump focuses Archived chats and clears the hash whether Archive opens or is already open.", async () => {
  const [page] = findJumpPages("Archived chats", { withOrganization: true, administers: false });
  const { to, hash } = page ?? {};
  if (!to || !hash) throw new Error("Jump has no destination for Archived chats");
  const { router, close } = await openArchive(archiveReading, `${to}#${hash}`);
  try {
    expect(document.activeElement?.id).toBe(hash);
    expect(router.state.location.hash).toBe("");

    document.getElementById(hash)?.blur();
    await act(() => router.navigate({ to, hash, hashScrollIntoView: false }));
    expect(document.activeElement?.id).toBe(hash);
    expect(router.state.location.hash).toBe("");
  } finally {
    await close();
  }
});

const lease = { alias: "webpool-3", pool: "webpool", branch: "menu" };
const nothing = { files: 0, commits: 0, sessions: 0 };

// witness: apps/web/src/components/settings/ArchiveSettings.tsx | refused === null ? chat.left : → refused === null ? undefined :
it("TI-ARCHIVELEFT: An archived chat whose copy holds work says how much and how to save it, one in use or not checked says that, and a refused Bring back says its reason instead; breaks: files left in an archived chat's copy are found by nobody", async () => {
  const rowOf = async (kept: typeof nothing & { unread?: boolean }) => {
    const left = archivedLeftWords([lease, { ...lease, alias: "webpool-4", kept }]);
    const { host, close } = await openArchive(
      {
        ...archiveOne,
        chats: archiveOne.chats.map((chat) => ({ ...chat, left })),
        onBringBack: async () => "The Mate refused.",
      },
      "/settings/archived",
    );
    try {
      const before = host.textContent;
      await act(async () => host.querySelector("button")!.click());
      return { before, refused: host.textContent };
    } finally {
      await close();
    }
  };
  const HELD = "3 changed files and 1 commit are still in its copy. Bring it back to save them.";
  const held = await rowOf({ files: 3, commits: 1, sessions: 2 });
  expect(held.before).toContain(HELD);
  expect(held.refused).toContain("The Mate refused.");
  expect(held.refused).not.toContain(HELD);
  expect((await rowOf({ ...nothing, files: 1 })).before).toContain(
    "1 changed file is still in its copy. Bring it back to save it.",
  );
  expect((await rowOf({ ...nothing, files: 20, commits: 2 })).before).toContain(
    "20 or more changed files and 2 commits are still in its copy.",
  );
  expect((await rowOf({ ...nothing, sessions: 1 })).before).toContain("Its copy is still in use.");
  expect((await rowOf({ ...nothing, unread: true })).before).toContain(
    "Its copy could not be checked.",
  );
  expect(
    archivedLeftWords([
      { ...lease, kept: { ...nothing, files: 2 } },
      { ...lease, alias: "webpool-4", kept: { ...nothing, commits: 1 } },
      { ...lease, alias: "webpool-5", kept: { ...nothing, unread: true } },
    ]),
  ).toBe(
    "2 changed files and 1 commit are still in 2 copies. Bring it back to save them. 1 copy could not be checked.",
  );
  expect(
    archivedLeftWords([
      { ...lease, kept: { ...nothing, sessions: 2 } },
      { ...lease, alias: "webpool-4", kept: { ...nothing, unread: true } },
    ]),
  ).toBe("1 copy is still in use. 1 copy could not be checked.");
});

// witness: apps/web/src/zerops/mateArchives.ts | return kept.length === 0 → return kept.length < 0
it("TI-ARCHIVELEFTGONE: An archived chat whose copy went, or was not asked for yet, says nothing of it", () => {
  expect([undefined, [], [lease]].map(archivedLeftWords)).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
});
