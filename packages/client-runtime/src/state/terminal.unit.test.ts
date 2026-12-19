import type { TerminalAttachStreamEvent } from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";

import { applyTerminalAttachStreamEvent, nextTerminalAttachSeedState } from "./terminalSession.ts";

const terminal = { threadId: "thread-1", terminalId: "term-1" };

const snapshot = (pid: number): TerminalAttachStreamEvent => ({
  type: "snapshot",
  snapshot: {
    ...terminal,
    cwd: "/var/www/app",
    worktreePath: null,
    status: "running",
    pid,
    history: "$ npm run dev\r\n",
    exitCode: null,
    exitSignal: null,
    label: "bash",
    updatedAt: "2026-12-19T10:00:00.000Z",
  },
});

// witness: packages/client-runtime/src/state/terminalSession.ts | snapshot.pid !== null && snapshot.pid !== current.pid → snapshot.pid !== null
it("CF-NEWSHELL: A terminal attached again to another shell than the one it held says its shell is new, and one attached again to the same shell does not; breaks: a dev server that ended with the connection looks like it still runs behind the old scrollback", () => {
  const held = applyTerminalAttachStreamEvent(nextTerminalAttachSeedState(), snapshot(100));
  expect(applyTerminalAttachStreamEvent(held, snapshot(200)).newShell).toBe(true);
  expect(applyTerminalAttachStreamEvent(held, snapshot(100)).newShell).toBe(false);
});
