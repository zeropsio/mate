import { expect, it } from "vite-plus/test";

import { workspaceMenuPendingNote, workspaceSnapshotAsk } from "./workspaceSnapshotRefresh.logic";

// witness: apps/web/src/components/chat/workspaceSnapshotRefresh.logic.ts | if (!input.menuOpen && !input.conversationIn) return null; → if (false) return null;
it("CS-SCAN: A conversation's opening asks its Mate for no workspace scan: the composer asks once the conversation is in, or at once when its menu opens first, on a workspace whose commands and skills are not complete, and the command menu says it is loading them until they are; breaks: every open holds the Mate in a scan while the conversation loads.", () => {
  const instanceId = "opencode";
  const workspace = { instanceId, cwd: "/var/www", snapshotComplete: false };
  const asked = { instanceId, cwd: "/var/www" };
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: false, conversationIn: false })).toBeNull();
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: false, conversationIn: true })).toEqual(
    asked,
  );
  expect(workspaceSnapshotAsk({ ...workspace, menuOpen: true, conversationIn: false })).toEqual(
    asked,
  );
  expect(
    workspaceSnapshotAsk({
      ...workspace,
      menuOpen: true,
      conversationIn: true,
      snapshotComplete: true,
    }),
  ).toBeNull();
  expect(workspaceMenuPendingNote({ ...workspace, triggerKind: "slash-command" })).toBeTruthy();
  expect(workspaceMenuPendingNote({ ...workspace, triggerKind: "skill" })).toBeTruthy();
  expect(workspaceMenuPendingNote({ ...workspace, triggerKind: "path" })).toBeUndefined();
  expect(
    workspaceMenuPendingNote({ ...workspace, triggerKind: "skill", snapshotComplete: true }),
  ).toBeUndefined();
});
