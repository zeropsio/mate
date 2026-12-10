import { expect, it } from "vite-plus/test";
import type { OutcomeModel } from "./conversation.logic";
import { runEffortWords } from "./runResult.logic";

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
  const calls: OutcomeModel["activity"] = [
    { kind: "workflow", count: 2, action: "describe-change" },
    { kind: "workflow", count: 1, action: "status" },
    { kind: "workflow", count: 1 },
  ];
  expect(runEffortWords(outcome(calls))).toBe(
    "the Draft described · where the work stands checked",
  );
  // What a run's summary counts names no action: its workflow calls say nothing.
  expect(runEffortWords(outcome([{ kind: "workflow", count: 4 }]))).toBeNull();
});
