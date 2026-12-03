import { expect, it } from "vite-plus/test";

import type { RightPanelSurface, ThreadRightPanelState } from "~/rightPanelStore";
import { watcherDraws, watcherPanel } from "./watcherPanel.logic.ts";

const WORK: RightPanelSurface = {
  id: "work:app",
  kind: "work",
  groupId: "app",
  tab: "draft",
  work: { repository: "site", number: 7 },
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
const DRAWN: ReadonlyArray<RightPanelSurface> = [
  WORK,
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
  { id: "mcp", kind: "mcp" },
  { id: "persona", kind: "persona" },
  { id: "express", kind: "express" },
  { id: "vault", kind: "vault" },
  { id: "overview", kind: "overview" },
];

const state = (
  surfaces: ReadonlyArray<RightPanelSurface>,
  activeSurfaceId: string | null,
  isOpen = true,
): ThreadRightPanelState => ({ isOpen, activeSurfaceId, surfaces: [...surfaces] });

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts | return surface.url !== undefined; → return true;
it("MN259: A watcher's panel draws Work and public sites while withholding surfaces that read the Mate's container.", () => {
  expect(DRAWN.filter((surface) => !watcherDraws(surface))).toEqual([]);
  expect(UNDRAWN.filter((surface) => watcherDraws(surface))).toEqual([]);
});

// witness: apps/web/src/components/zerops/watcherPanel.logic.ts | surfaces[0] ?? null → null
it("MN260: Tabs a watcher cannot be shown stay stored and undrawn: the panel shows the first tab they can be shown, and stays closed without one; breaks: a panel opens on a tab a watcher may not see, or closing it loses the Mate's person's tabs.", () => {
  const stored = state([TERMINAL, FILE, WORK], TERMINAL.id);
  expect(watcherPanel(stored, false).panel).toBe(stored);
  expect(watcherPanel(stored, true).panel).toEqual(state([WORK], WORK.id));
  expect(stored.surfaces).toEqual([TERMINAL, FILE, WORK]);
  expect(watcherPanel(state([TERMINAL], TERMINAL.id), true)).toMatchObject({
    panel: state([], null, false),
    toggle: false,
  });
  expect(watcherPanel(state([WORK], WORK.id, false), true)).toMatchObject({
    panel: state([WORK], WORK.id, false),
    toggle: true,
  });
});
