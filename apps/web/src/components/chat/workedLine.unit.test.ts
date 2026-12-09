import { expect, it } from "vite-plus/test";
import type { WorkLogEntry } from "~/session-logic";
import { activityCounts, type OutcomeModel } from "./conversation.logic";
import { runEffortWords } from "./runResult.logic";

const workflow = (id: string, action: string): WorkLogEntry => ({
  id,
  createdAt: "2026-12-09T10:00:00.000Z",
  label: "zerops_workflow",
  tone: "tool",
  toolTitle: "zerops_workflow",
  toolInput: { action },
});

const outcome = (activity: OutcomeModel["activity"]): OutcomeModel => ({
  key: "outcome",
  turnKey: "turn",
  live: [],
  landed: [],
  checks: null,
  pictures: [],
  created: [],
  notDone: [],
  planLeft: [],
  changes: [],
  crewTask: null,
  activity,
  later: { services: [], tasks: [], pages: [], views: [], files: [], answered: false },
});

// witness: apps/web/src/components/chat/runResult.logic.ts | workflowActionWords(action)?.counted ?? → undefined ??
it("CS37: A run's worked line says its workflow calls by what they did, in the words their rows use, and nothing of one whose action has none, as a run's summary never names one; breaks: the worked line reads \"the workflow checked\", plumbing that names no act of the Mate's", () => {
  const calls = [
    workflow("a", "describe-change"),
    workflow("b", "describe-change"),
    workflow("c", "status"),
    workflow("d", "a-later-action"),
  ];
  expect(runEffortWords(outcome(activityCounts(calls)))).toBe(
    "the Draft described · where the work stands checked",
  );
  // What a run's summary counts names no action: its workflow calls say nothing.
  expect(runEffortWords(outcome([{ kind: "workflow", count: 4 }]))).toBeNull();
});
