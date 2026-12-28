import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { RightPanelPage } from "./components/RightPanelPage";
import { browserView, tabCopy } from "./components/zerops/mateBrowser/mateBrowser.logic";
import { createMemoryStorage } from "./lib/storage";
import { useRightPanelStore, type RightPanelSurface } from "./rightPanelStore";
import { openSiteInPanel } from "./zerops/openInMatePanel";
import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./zerops/accountLifetime";

const owner = "right-panel";
const ref = scopeThreadRef(EnvironmentId.make("mate-a"), ThreadId.make("conversation"));
const threadKey = scopedThreadKey(ref);
const storageKey = accountStorageKeyOf(owner, "t3code:right-panel-state:v3");
const git = { id: "git", kind: "git" } as const;
const work = { id: "work:g", kind: "work", groupId: "g" };
const zerops = { id: "zerops", kind: "zerops" };
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let storage: ReturnType<typeof createMemoryStorage>;

beforeEach(() => {
  storage = createMemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: storage },
  });
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

function openWithPanel(panel: unknown) {
  storage.setItem(storageKey, JSON.stringify({ state: { byThreadKey: { [threadKey]: panel } } }));
  openAccountLifetime(owner);
  return useRightPanelStore.getState().byThreadKey[threadKey];
}

// witness: apps/web/src/rightPanelStore.ts | kind: "browser", copy } → kind: "browser" }
it("RP-BROWSERON: Opened on a change with no address yet, the conversation's one browser tab stands on that change and not on the page it showed before; breaks: an older page is taken for the version just asked for", () => {
  const before = { id: "browser", kind: "browser", url: "https://old.example/" };
  openWithPanel({ isOpen: false, activeSurfaceId: null, surfaces: [git, before] });
  useRightPanelStore.getState().openBrowserOn(ref, { number: 7 });
  expect(useRightPanelStore.getState().byThreadKey[threadKey]).toEqual({
    isOpen: true,
    activeSurfaceId: "browser",
    surfaces: [git, { id: "browser", kind: "browser", copy: { number: 7 } }],
  });
});

// witness: apps/web/src/zerops/openInMatePanel.tsx | useRightPanelStore.getState().openSite(conversation, url); → useRightPanelStore.getState().open(conversation, "browser");
it("RP11: Opening a site focuses the conversation's one browser tab at that address, and opening another site shows it in the same tab.", () => {
  const draft = "https://draft-copy.example/";
  const stage = "https://stage.example/";
  openWithPanel({ isOpen: true, activeSurfaceId: git.id, surfaces: [git] });

  openSiteInPanel(ref, draft);
  expect(useRightPanelStore.getState().byThreadKey[threadKey]).toEqual({
    isOpen: true,
    activeSurfaceId: "browser",
    surfaces: [git, { id: "browser", kind: "browser", url: draft }],
  });

  useRightPanelStore.getState().open(ref, "git");
  openSiteInPanel(ref, stage);
  expect(useRightPanelStore.getState().byThreadKey[threadKey]).toEqual({
    isOpen: true,
    activeSurfaceId: "browser",
    surfaces: [git, { id: "browser", kind: "browser", url: stage }],
  });
});

// witness: apps/web/src/rightPanelStore.ts | keeps(entry) ? { ...entry, copy } : entry, → entry,
it("RP-OPENERCOPY: A browser tab an opener opened on a Draft's Preview without naming its copy, a tile pressed on the Draft's sheet outside the conversation, keeps the copy its address served, so once the change merged and its Preview ended the tab follows the Draft to its Mate's main preview; breaks: the tab reads Nothing runs at the Preview's host once the Draft merged", () => {
  const main: AppAddress = {
    key: "appstage.sprig.example",
    host: "appstage.sprig.example",
    url: "https://appstage.sprig.example",
    kind: "main",
    place: "main",
    state: "live",
    answers: "serves",
    open: true,
    listed: true,
    tab: "Main preview",
    line: ["Main preview"],
    versionKey: undefined,
  };
  const preview: AppAddress = {
    ...main,
    key: "appc8.sprig.example",
    host: "appc8.sprig.example",
    url: "https://appc8.sprig.example",
    kind: "preview",
    place: "preview",
    change: { number: 8, part: "appstage" },
    tab: "In review #8",
    line: ["In review", "#8"],
  };
  const url = `${preview.url}/referrals`;
  openWithPanel({ isOpen: false, activeSurfaceId: null, surfaces: [] });
  openSiteInPanel(ref, url);
  // What the panel's browser does with the tab it shows (`PanelBrowser`).
  const shown = () => {
    const tab = useRightPanelStore.getState().byThreadKey[threadKey]?.surfaces[0];
    return tab?.kind === "browser" ? tab : {};
  };
  const copy = tabCopy(shown(), [preview, main]);
  if (copy !== undefined) useRightPanelStore.getState().keepCopy(url, copy);
  const merged = { kind: "runs", url: main.url } as const;
  const application = { kind: "application" } as const;
  expect(
    browserView([main], preview.url, "ready", application, tabCopy(shown(), [main]), merged),
  ).toEqual({ kind: "target", target: main, followed: true });
});

// witness: apps/web/src/rightPanelStore.ts | const isOpen = panel.isOpen && surfaces.length > 0; → const isOpen = panel.isOpen;
it("RP1: A retired saved tab is discarded and its empty conversation panel stays closed", () => {
  expect(openWithPanel({ surfaces: [zerops], activeSurfaceId: zerops.id, isOpen: true })).toEqual({
    surfaces: [],
    activeSurfaceId: null,
    isOpen: false,
  });
});

// witness: apps/web/src/rightPanelStore.ts | const fallbackId = isOpen ? surfaces[0]?.id : undefined; → const fallbackId = isOpen ? surfaces[1]?.id : undefined;
it("RP-LOSTTAB: An open saved panel selects the first surviving tab when its active tab is unreadable", () => {
  const legacyKey = accountStorageKeyOf(owner, "t3code:right-panel-state:v2");
  const legacyBytes = `{
  "state": { "byThreadKey": { "${threadKey}": { "surfaces": [{"id":"git","kind":"git"}], "activeSurfaceId": "git", "isOpen": true } } },
  "version": 28
}
`;
  storage.setItem(legacyKey, legacyBytes);

  expect(openWithPanel({ surfaces: [work, git], activeSurfaceId: work.id, isOpen: true })).toEqual({
    surfaces: [git],
    activeSurfaceId: "git",
    isOpen: true,
  });

  useRightPanelStore.getState().open(ref, "files");
  expect(JSON.parse(storage.getItem(storageKey) ?? "null")).toEqual({
    state: {
      byThreadKey: {
        [threadKey]: {
          surfaces: [git, { id: "files", kind: "files" }],
          activeSurfaceId: "files",
          isOpen: true,
        },
      },
    },
  });
  expect(storage.getItem(legacyKey)).toBe(legacyBytes);
});

// witness: apps/web/src/rightPanelStore.ts | id === `data:${service}` → id.startsWith("data:")
it("RP-READABLE: Unknown and malformed saved tabs are discarded while every readable tab can render its page; a saved change tab of before is dropped, a change being its sheet's", () => {
  const surfaces = [
    { id: "files", kind: "files" },
    { id: "agents", kind: "agents" },
    {
      id: "browser",
      kind: "browser",
      url: "https://app.example/admin?view=orders#today",
      copy: { number: 2, acquiredAt: "2026-12-17T10:00:00Z" },
    },
    { id: "computer", kind: "computer" },
    { id: "data", kind: "data" },
    { id: "data:db", kind: "data", service: "db" },
    git,
    { id: "crew", kind: "crew" },
    { id: "mcp", kind: "mcp" },
    { id: "persona", kind: "persona" },
    { id: "express", kind: "express" },
    { id: "vault", kind: "vault" },
    { id: "overview", kind: "overview" },
    {
      id: "terminal:shell",
      kind: "terminal",
      resourceId: "shell",
      terminalIds: ["shell", "logs"],
      activeTerminalId: "logs",
      splitDirection: "vertical",
    },
    {
      id: "file:README.md",
      kind: "file",
      relativePath: "README.md",
      revealLine: 3,
      revealRequestId: 1,
    },
  ] satisfies RightPanelSurface[];
  const panel = openWithPanel({
    surfaces: [
      { id: "future", kind: "future" },
      zerops,
      { id: "service:app", kind: "browser", service: "app", url: "https://app.example" },
      { id: "data:other", kind: "data", service: "db" },
      { id: "change:g:4", kind: "change", groupId: "g", number: 4 },
      { id: "draft:g:2", kind: "draft", groupId: "g", number: 2 },
      ...surfaces,
    ],
    activeSurfaceId: "git",
    isOpen: true,
  });

  expect(panel).toEqual({ surfaces, activeSurfaceId: "git", isOpen: true });
  for (const { id, kind } of panel!.surfaces) {
    const markup = renderToStaticMarkup(
      createElement(RightPanelPage, {
        kind,
        children: createElement("output", null, id),
      }),
    );
    expect(markup).toContain(`<output>${id}</output>`);
  }
});

// witness: apps/web/src/rightPanelStore.ts | existing.revealRequestId !== revealRequestId → existing.revealRequestId === -1
it("RP-REVEALSETTLED: Showing a file tab rendered drops the line it was opened at in place, never a newer reveal of the same file; breaks: a Markdown tab opened at a line shows its source again after a thread switch", () => {
  useRightPanelStore.getState().openFile(ref, "notes.md", 4);
  const fileTab = () =>
    useRightPanelStore
      .getState()
      .byThreadKey[threadKey]?.surfaces.find((surface) => surface.id === "file:notes.md");
  const opened = fileTab();
  if (opened?.kind !== "file") throw new Error("The file tab did not open.");
  useRightPanelStore.getState().openFile(ref, "notes.md", 9);
  useRightPanelStore.getState().settleFileReveal(ref, "notes.md", opened.revealRequestId);
  expect(fileTab()).toMatchObject({ revealLine: 9 });
  const newer = fileTab();
  if (newer?.kind !== "file") throw new Error("The file tab closed.");
  useRightPanelStore.getState().settleFileReveal(ref, "notes.md", newer.revealRequestId);
  expect(fileTab()).toMatchObject({ revealLine: null, revealRequestId: newer.revealRequestId });
});

// witness: apps/web/src/rightPanelStore.ts | upsertSurface(current, singletonSurface("design")), → current,
it("RP-DESIGNADD: Design added by the tabs' plus opens the list in a tab beside the designs open there, and the one picked takes the list's place; breaks: with one design open there is no way to a second beside it", () => {
  const invite = { id: "design:design/invite", kind: "design", path: "design/invite" };
  openWithPanel({ isOpen: true, activeSurfaceId: invite.id, surfaces: [invite, git] });
  const ids = () =>
    useRightPanelStore.getState().byThreadKey[threadKey]?.surfaces.map((surface) => surface.id);

  useRightPanelStore.getState().addDesign(ref);
  expect(ids()).toEqual([invite.id, git.id, "design"]);
  expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe("design");

  useRightPanelStore.getState().openDesign(ref, "design/menu");
  expect(ids()).toEqual([invite.id, git.id, "design:design/menu"]);
});

// witness: apps/web/src/rightPanelStore.ts | : { ...current, isOpen: true, activeSurfaceId: had.id }; → : upsertSurface(current, singletonSurface(kind));
it("RP-DESIGNHAD: The Mate's Design press shows the design this window had open in the conversation, and the list when it had none; breaks: the person lands on the list, or on somebody else's design, instead of the one they were drawing", () => {
  const drawing = { id: "design:design/invite", kind: "design", path: "design/invite" };
  openWithPanel({ isOpen: false, activeSurfaceId: git.id, surfaces: [git, drawing] });

  useRightPanelStore.getState().open(ref, "design");
  const back = useRightPanelStore.getState().byThreadKey[threadKey];
  expect(back?.activeSurfaceId).toBe(drawing.id);
  expect(back?.surfaces.map((surface) => surface.id)).toEqual([git.id, drawing.id]);
  expect(back?.isOpen).toBe(true);

  useRightPanelStore.getState().designBack(ref, drawing.path);
  useRightPanelStore.getState().open(ref, "git");
  useRightPanelStore.getState().open(ref, "design");
  expect(useRightPanelStore.getState().byThreadKey[threadKey]?.activeSurfaceId).toBe("design");
});
