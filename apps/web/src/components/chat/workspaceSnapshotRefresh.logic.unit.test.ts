import { expect, it } from "vite-plus/test";

import { workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

// witness: apps/web/src/components/chat/workspaceSnapshotRefresh.logic.ts | if (!input.menuOpen || → if (
it("CS-SCAN: Opening a conversation asks its Mate for no workspace scan, and the composer asks once its menu opens on a workspace whose commands and skills are not complete; breaks: every open holds the Mate in a scan before anyone types.", () => {
  const instanceId = "opencode";
  const workspace = { instanceId, cwd: "/var/www", snapshotComplete: false };
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: false })).toBeNull();
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: true })).toEqual({
    instanceId,
    cwd: "/var/www",
  });
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: true, snapshotComplete: true })).toBeNull();
});
