import { expect, it } from "vite-plus/test";

import { workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

// witness: apps/web/src/components/chat/workspaceSnapshotRefresh.logic.ts | if (!input.menuOpen && !input.openSettled) return null; → if (false) return null;
it("CS-SCAN: A conversation's opening asks its Mate for no workspace scan: the composer asks once the opening has settled, or at once when its menu opens first, on a workspace whose commands and skills are not complete; breaks: every open holds the Mate in a scan while the conversation loads.", () => {
  const instanceId = "opencode";
  const workspace = { instanceId, cwd: "/var/www", snapshotComplete: false };
  const asked = { instanceId, cwd: "/var/www" };
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: false, openSettled: false })).toBeNull();
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: false, openSettled: true })).toEqual(asked);
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: true, openSettled: false })).toEqual(asked);
  expect(
    workspaceSnapshotAsk({
      ...workspace,
      menuOpen: true,
      openSettled: true,
      snapshotComplete: true,
    }),
  ).toBeNull();
});
