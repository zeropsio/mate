import { expect, it } from "vite-plus/test";

import { pooledDraftRead } from "@t3tools/client-runtime/zerops/__fixtures__/addressFacts";
import { mateParts } from "@t3tools/client-runtime/zerops/mateParts";
import type { RightPanelSurface, ThreadRightPanelState } from "~/rightPanelStore";
import { draftOpening, draftSite } from "~/zerops/draftOpening";
import { panelLaunches, watcherDraws, watcherPanel } from "./watcherPanel.logic.ts";

const CHANGE: RightPanelSurface = {
  id: "change:app/site/7",
  kind: "change",
  groupId: "app",
  repository: "site",
  number: 7,
};
const TERMINAL: RightPanelSurface = {
  id: "terminal:t1",
  kind: "terminal",
  resourceId: "t1",
  terminalIds: ["t1"],
  activeTerminalId: "t1",
};
const FILE: RightPanelSurface = {
  id: "file:src/a.ts",
  kind: "file",
  relativePath: "src/a.ts",
  revealLine: null,
  revealRequestId: 0,
};
const TOOLS: RightPanelSurface = { id: "mcp", kind: "mcp" };
const DRAWN: ReadonlyArray<RightPanelSurface> = [
  CHANGE,
  { id: "service:app", kind: "browser", service: "app", url: "https://app.example" },
];
const UNDRAWN: ReadonlyArray<RightPanelSurface> = [
  TERMINAL,
  FILE,
  { id: "browser", kind: "browser" },
  { id: "data", kind: "data" },
  { id: "data:db", kind: "data", service: "db" },
  { id: "files", kind: "files" },
  { id: "agents", kind: "agents" },
  { id: "zerops", kind: "zerops" },
  { id: "mac", kind: "mac" },
  { id: "git", kind: "git" },
  { id: "crew", kind: "crew" },
  TOOLS,
  { id: "persona", kind: "persona" },
  { id: "express", kind: "express" },
  { id: "vault", kind: "vault" },
  { id: "overview", kind: "overview" },
  { id: "draft:app/site/7", kind: "draft", groupId: "app", repository: "site", number: 7 },
];

const { value: lease } = pooledDraftRead;
const server = lease.devServers![0]!;
const parkedUrl = "https://parked.sprig.example";
const PARTS = mateParts({
  services: [{ hostname: lease.pool }],
  routes: [],
  pools: [lease.pool],
  leases: [
    lease,
    {
      ...lease,
      alias: `${lease.pool}-13`,
      state: "parked",
      devServers: [{ ...server, url: parkedUrl }],
    },
  ],
}).parts;

const state = (
  surfaces: ReadonlyArray<RightPanelSurface>,
  activeSurfaceId: string | null,
  isOpen = true,
): ThreadRightPanelState => ({ isOpen, activeSurfaceId, surfaces: [...surfaces] });

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts | return surface.url !== undefined; → return true;
it("MN259: A watcher's panel draws a draft's address, a change and a site and no surface that reads the Mate's container; breaks: a watcher's press opens nothing, or a watcher is shown the container's files or terminal.", () => {
  expect(DRAWN.filter((surface) => !watcherDraws(surface))).toEqual([]);
  expect(UNDRAWN.filter((surface) => watcherDraws(surface))).toEqual([]);
  const change = { groupId: "app", repository: "site", number: 7 };
  const page = `${server.url}/menu?x=1`;
  const site = draftSite(PARTS, { url: page });
  expect(draftOpening(watcherDraws, change, site)).toEqual({
    kind: "site",
    site: { service: lease.alias, url: page },
  });
  expect(draftSite(PARTS, { service: lease.alias })?.url).toBe(server.url);
  const parked = draftSite(PARTS, { url: `${parkedUrl}/` });
  expect(draftOpening(watcherDraws, change, parked)).toBeUndefined();
  expect(draftOpening(() => true, change, site)).toEqual({ kind: "draft", change });
});

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts | surfaces[0] ?? null → null
it("MN260: Tabs a watcher cannot be shown stay stored and undrawn: the panel shows the first tab they can be shown, and stays closed without one; breaks: a panel opens on a tab a watcher may not see, or closing it loses the Mate's person's tabs.", () => {
  const stored = state([TERMINAL, FILE, CHANGE], TERMINAL.id);
  expect(watcherPanel(stored, false).panel).toBe(stored);
  expect(watcherPanel(stored, true).panel).toEqual(state([CHANGE], CHANGE.id));
  expect(stored.surfaces).toEqual([TERMINAL, FILE, CHANGE]);
  expect(watcherPanel(state([TERMINAL], TERMINAL.id), true)).toMatchObject({
    panel: state([], null, false),
    toggle: false,
  });
  expect(watcherPanel(state([CHANGE], CHANGE.id, false), true)).toMatchObject({
    panel: state([CHANGE], CHANGE.id, false),
    toggle: true,
  });
});

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts | surface.kind !== "mcp" → true
it("MN512: Only the Chief draws Tools as a panel tab; breaks: an old Tools tab still opens beside a Mate conversation.", () => {
  const stored = state([TOOLS, FILE], TOOLS.id);
  expect(watcherPanel(stored, false).panel).toEqual(state([FILE], FILE.id));
  expect(watcherPanel(stored, false, true).panel).toBe(stored);
});

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts |   return !watching; →   return true;
it("MN482: A watcher is offered no page of the panel to open, neither by the panel's own + nor by the app bar's side panel press; breaks: a watcher's bar lists a dozen pages and none of them opens", () => {
  const empty: ThreadRightPanelState = { isOpen: false, activeSurfaceId: null, surfaces: [] };
  expect(panelLaunches(true)).toBe(false);
  expect(watcherPanel(empty, true).launcher).toBe(false);
  expect(panelLaunches(false)).toBe(true);
  expect(watcherPanel(empty, false).launcher).toBe(true);
});
