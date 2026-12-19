import { expect, it } from "vite-plus/test";

import { mateDoors, OWN_MATE_REACH } from "@t3tools/client-runtime/zerops/mateAccess";
import { launcherActions, resolveRightPanelAvailability } from "~/rightPanelKinds";
import type { RightPanelSurface, ThreadRightPanelState } from "~/rightPanelStore";
import { conversationPanel, panelAvailability, panelLaunches } from "./panelDoors.logic.ts";

const READ_ONLY = mateDoors("watches", "READ_ONLY");
const BASIC_USER = mateDoors("watches", "BASIC_USER");

const state = (
  surfaces: ReadonlyArray<RightPanelSurface>,
  activeSurfaceId: string | null,
  isOpen = true,
): ThreadRightPanelState => ({ isOpen, activeSurfaceId, surfaces: [...surfaces] });

const CHANGE: RightPanelSurface = {
  id: "change:app:7",
  kind: "change",
  groupId: "app",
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
const CREW: RightPanelSurface = { id: "crew", kind: "crew" };

/**
 * The pages a conversation in a Zerops project with an open workspace that has had a helper offers,
 * by the person's reach.
 */
const offered = (reach: typeof READ_ONLY) =>
  launcherActions(
    panelAvailability(
      resolveRightPanelAvailability({
        projectOpen: true,
        gitRepo: true,
        serverThread: true,
        hasHelpers: true,
        zeropsProject: "available",
        crewStatus: "applied",
      }),
      reach,
    ),
  ).map(({ kind }) => kind);

// witness: apps/web/src/components/zerops/panelDoors.logic.ts |   files: "work", →   files: "read",
it("MN515: The panel offers a colleague every page their project role opens and no other, by the panel's + and the app bar's side panel press alike; breaks: a Basic-user colleague's bar ends at the project, or a Read-only colleague is offered Files", () => {
  expect(panelLaunches(READ_ONLY)).toBe(true);
  expect(panelLaunches(BASIC_USER)).toBe(true);
  expect(offered(READ_ONLY)).toEqual([
    "browser",
    "vault",
    "services",
    "mcp",
    "persona",
    "agents",
    "crew",
  ]);
  expect(offered(BASIC_USER)).toEqual([
    "browser",
    "git",
    "files",
    "data",
    "vault",
    "services",
    "terminal",
    "mcp",
    "persona",
    "agents",
    "crew",
  ]);
  expect(offered(OWN_MATE_REACH)).toContain("mac");
});

// witness: apps/web/src/components/zerops/panelDoors.logic.ts | surfaces[0] ?? null → null
it("MN516: Tabs a colleague's role does not open stay stored and undrawn: the panel shows the first tab their role opens, and a Basic-user colleague is shown the terminal; breaks: a Read-only colleague's panel opens on the container's terminal, or closing it loses the Mate's person's tabs", () => {
  const stored = state([TERMINAL, FILE, CREW, CHANGE], TERMINAL.id);
  expect(conversationPanel(stored, BASIC_USER).panel).toEqual(
    state([TERMINAL, FILE, CREW, CHANGE], TERMINAL.id),
  );
  expect(conversationPanel(stored, READ_ONLY).panel).toEqual(state([CREW, CHANGE], CREW.id));
  expect(stored.surfaces).toEqual([TERMINAL, FILE, CREW, CHANGE]);
});
