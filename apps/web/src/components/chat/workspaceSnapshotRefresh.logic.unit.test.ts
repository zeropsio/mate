import { expect, it } from "vite-plus/test";

import {
  conversationIsIn,
  workspaceMenuPendingNote,
  workspaceSnapshotAsk,
} from "./workspaceSnapshotRefresh.logic";

// witness: apps/web/src/components/chat/workspaceSnapshotRefresh.logic.ts | return !input.serverThread || input.status === "live" || input.status === "deleted"; → return !input.serverThread || input.status !== "empty";
it("CS-SCAN: A conversation's opening asks its Mate for no workspace scan: the composer asks once the thread is live, or at once when its menu opens first, on a workspace whose commands and skills are not complete, and the command menu says it is loading them while the scan is out and that it shows the machine's own once the scan came back pending; breaks: every open holds the Mate in a scan while the conversation loads.", () => {
  expect(conversationIsIn({ serverThread: true, status: "cached" })).toBe(false);
  expect(conversationIsIn({ serverThread: true, status: "synchronizing" })).toBe(false);
  expect(conversationIsIn({ serverThread: true, status: "live" })).toBe(true);
  expect(conversationIsIn({ serverThread: false, status: "empty" })).toBe(true);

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

  const slash = { ...workspace, triggerKind: "slash-command" };
  expect(workspaceMenuPendingNote({ ...slash, scanOut: true })).toMatch(/^Loading/);
  expect(workspaceMenuPendingNote({ ...slash, scanOut: false })).toMatch(/next session/);
  expect(
    workspaceMenuPendingNote({ ...slash, triggerKind: "path", scanOut: true }),
  ).toBeUndefined();
  expect(
    workspaceMenuPendingNote({ ...slash, snapshotComplete: true, scanOut: true }),
  ).toBeUndefined();
});
