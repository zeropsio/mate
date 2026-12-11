import { expect, it } from "vite-plus/test";

import {
  conversationIsIn,
  workspaceMenuNote,
  workspaceMenuScan,
  workspaceSnapshotAsk,
} from "./workspaceSnapshotRefresh.logic";

// witness: apps/web/src/components/chat/workspaceSnapshotRefresh.logic.ts | return !input.serverThread || input.status === "live" || input.status === "deleted"; → return !input.serverThread || input.status !== "empty";
it("CS-SCAN: A conversation's opening asks its Mate for no workspace scan: the composer asks once the thread is live, or at once when its menu opens first, on a folder whose commands and skills are not complete, and the command menu says what the Mate states: loading while it holds no snapshot of the folder, and the machine's own commands while it marks the folder pending; breaks: every open holds the Mate in a scan while the conversation loads.", () => {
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

  const slash = { instanceId, cwd: "/var/www", triggerKind: "slash-command" };
  expect(workspaceMenuScan({ ...slash, snapshot: "absent" })).toBe("absent");
  expect(workspaceMenuScan({ ...slash, triggerKind: "skill", snapshot: "pending" })).toBe(
    "pending",
  );
  expect(workspaceMenuScan({ ...slash, triggerKind: "path", snapshot: "absent" })).toBeUndefined();
  expect(workspaceMenuScan({ ...slash, snapshot: "complete" })).toBeUndefined();
  expect(workspaceMenuNote("absent")).toMatch(/^Loading/);
  expect(workspaceMenuNote("pending")).toMatch(/this machine's/);
});
