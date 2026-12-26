import { expect, it } from "vite-plus/test";

import { workEntryDisplayIndicatesToolFailure, type WorkLogEntry } from "./session-logic";

const call = (entry: Partial<WorkLogEntry>): WorkLogEntry => ({
  id: "call",
  createdAt: "2026-12-26T10:00:00.000Z",
  label: "Search",
  tone: "tool",
  itemType: "command_execution",
  ...entry,
});

// witness: apps/web/src/session-logic.ts |     entry.toolLifecycleStatus === "declined" →     entry.toolLifecycleStatus === "declined" || /not found|exit code [1-9]/i.test(`${entry.detail}\n${entry.command}`)
it('RP-TOOLFLAG: A call reads failed only when its agent ended it failed or declined or the entry is an error, never by the words of its output or its command; breaks: a search that found nothing, or a command that searches a log for "file not found", shows red', () => {
  const failed = [
    call({ toolLifecycleStatus: "completed", detail: "No files found" }),
    call({ toolLifecycleStatus: "completed", command: 'grep "file not found" server.log' }),
    call({ toolLifecycleStatus: "completed", detail: "exit code 2 is retried" }),
    call({ toolLifecycleStatus: "failed", detail: "Exit code 1" }),
    call({ toolLifecycleStatus: "declined" }),
    call({ tone: "error" }),
    call({ tone: "error", toolLifecycleStatus: "stopped" }),
  ].map(workEntryDisplayIndicatesToolFailure);
  expect(failed).toEqual([false, false, false, true, true, true, false]);
});
