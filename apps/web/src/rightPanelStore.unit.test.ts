import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { browserView, tabCopy } from "./components/zerops/mateBrowser/mateBrowser.logic";
import { createMemoryStorage } from "./lib/storage";
import { useRightPanelStore } from "./rightPanelStore";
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

const panel = () => useRightPanelStore.getState().byThreadKey[threadKey];

// witness: apps/web/src/zerops/openInMatePanel.tsx | useRightPanelStore.getState().openSite(conversation, url); → useRightPanelStore.getState().openPlace(conversation, "app");
it("RP11: Opening a site shows it in the panel's App at that address, the version it serves heading the panel, and opening another site shows that one in its place.", () => {
  const draft = "https://draft-copy.example/";
  const stage = "https://stage.example/";
  openWithPanel({ isOpen: false });

  openSiteInPanel(ref, draft);
  expect(panel()).toEqual({
    isOpen: true,
    place: "app",
    subject: { kind: "site" },
    site: { url: draft },
  });

  useRightPanelStore.getState().openPlace(ref, "changes");
  openSiteInPanel(ref, stage);
  expect(panel()).toEqual({
    isOpen: true,
    place: "app",
    subject: { kind: "site" },
    site: { url: stage },
  });
});

// witness: apps/web/src/rightPanelStore.ts | keeps(panel) ? { ...panel, site: { url, copy } } : panel, → panel,
it("RP-OPENERCOPY: The App an opener opened on a Draft's Preview without naming its copy, a tile pressed on the Draft's sheet outside the conversation, keeps the copy its address served, so once the change merged and its Preview ended the App follows the Draft to its Mate's main preview; breaks: the App reads Nothing runs at the Preview's host once the Draft merged", () => {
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
  openWithPanel({ isOpen: false });
  openSiteInPanel(ref, url);
  // What the App's browser does with the page it shows (`PanelBrowser`).
  const shown = () => panel()?.site ?? {};
  const copy = tabCopy(shown(), [preview, main]);
  if (copy !== undefined) useRightPanelStore.getState().keepCopy(url, copy);
  const merged = { kind: "runs", url: main.url } as const;
  const application = { kind: "application" } as const;
  expect(
    browserView([main], preview.host, "ready", application, tabCopy(shown(), [main]), merged),
  ).toEqual({ kind: "target", target: main, followed: true });
});

// witness: apps/web/src/rightPanelStore.ts | const ThreadPanels = ForwardCompatibleRecord(ThreadPanel); → const ThreadPanels = ForwardCompatibleRecord(ThreadPanel.check(Schema.makeFilter((panel) => panel.place !== undefined)));
it("RP1: A panel a browser saved while the panel had tabs opens as it was left, open or shut, on the panel's first place; breaks: everyone's panel shuts, or opens on nothing, after the update", () => {
  expect(
    openWithPanel({
      isOpen: true,
      activeSurfaceId: "git",
      surfaces: [{ id: "git", kind: "git" }],
    }),
  ).toEqual({ isOpen: true });
});

// witness: apps/web/src/rightPanelStore.ts | file.revealRequestId !== revealRequestId → file.revealRequestId === -1
it("RP-REVEALSETTLED: Showing a file rendered drops the line it was opened at in place, never a newer reveal of the same file; breaks: a Markdown file opened at a line shows its source again after a thread switch", () => {
  useRightPanelStore.getState().openFile(ref, "notes.md", 4);
  const fileTab = () => panel()?.file;
  const opened = fileTab();
  if (opened === undefined) throw new Error("The file did not open.");
  useRightPanelStore.getState().openFile(ref, "notes.md", 9);
  useRightPanelStore.getState().settleFileReveal(ref, "notes.md", opened.revealRequestId);
  expect(fileTab()).toMatchObject({ revealLine: 9 });
  const newer = fileTab();
  if (newer === undefined) throw new Error("The file closed.");
  useRightPanelStore.getState().settleFileReveal(ref, "notes.md", newer.revealRequestId);
  expect(fileTab()).toMatchObject({ revealLine: null, revealRequestId: newer.revealRequestId });
});
