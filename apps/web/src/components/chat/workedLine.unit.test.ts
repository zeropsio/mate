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

// witness: apps/web/src/components/chat/runResult.logic.ts | workflow: () => null, → workflow: () => "the workflow checked",
it("CS37: A run's worked line says nothing of its workflow calls, the Mate's bookkeeping, as a run's summary names none of their actions; breaks: the worked line reads \"the workflow checked\", plumbing that names no act of the Mate's", () => {
  expect(
    runEffortWords(
      outcome([
        { kind: "command", count: 2 },
        { kind: "workflow", count: 4 },
      ]),
    ),
  ).toBe("2 commands");
});
