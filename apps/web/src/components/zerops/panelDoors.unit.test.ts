import { expect, it } from "vite-plus/test";

import { mateDoors, OWN_MATE_REACH } from "@t3tools/client-runtime/zerops/mateAccess";
import { MATE_PLACES, PANEL_VISITS } from "../sidePanel/sidePanel.logic";
import { panelDraws, panelLaunches } from "./panelDoors.logic.ts";

const READ_ONLY = mateDoors("watches", "READ_ONLY");
const BASIC_USER = mateDoors("watches", "BASIC_USER");

/** Every page of a Mate's panel the person's reach opens, places first. */
const opened = (reach: typeof READ_ONLY) =>
  [...MATE_PLACES, ...PANEL_VISITS].filter((kind) => panelDraws({ kind }, reach));

// witness: apps/web/src/components/zerops/panelDoors.logic.ts |   files: "work", →   files: "read",
it("MN515: The panel draws for a colleague every page their project role opens and no other; breaks: a Basic-user colleague's panel ends at the app, or a Read-only colleague opens the Mate's files", () => {
  expect(panelLaunches(READ_ONLY)).toBe(true);
  expect(panelLaunches(BASIC_USER)).toBe(true);
  expect(opened(READ_ONLY)).toEqual([
    "app",
    "changes",
    "vault",
    "tools",
    "persona",
    "crew",
    "services",
    "subagents",
  ]);
  expect(opened(BASIC_USER)).toEqual([
    "app",
    "changes",
    "files",
    "data",
    "terminal",
    "vault",
    "tools",
    "persona",
    "crew",
    "services",
    "subagents",
  ]);
  expect(opened(OWN_MATE_REACH)).toContain("mac");
});
