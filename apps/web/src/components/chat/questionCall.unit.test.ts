// The call an agent asks the person a question with, by whichever name its driver gives the tool.
import {
  callItem,
  engineRow,
  engineRun,
  engineRunCardsOfRecords,
  engineThreadOfRecords,
  personItem,
} from "@t3tools/client-runtime/data/fixtures";
import { expect, it } from "vite-plus/test";

import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { engineCardEffort } from "./engineCardPaging.logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";

const key = { environmentId: "e1", conversationId: "c1" };
const run = "c1/r/1";
const T = 1_760_000_000_000;

/** What the working row holds while a run has one call open, by that call's tool. */
const working = (tool: string) => {
  const atWork = engineRun("c1", 1, {
    state: "running",
    queuedAt: T,
    admittedAt: T,
    startedAt: T,
    end: null,
    endedAt: null,
    activity: { itemId: `${run}/i/2`, step: "generic", words: null, at: T + 1 },
  } as never);
  const records = {
    runs: [atWork],
    items: [
      personItem(run, 1, "Ask me which colour"),
      callItem(run, 2, {
        step: "generic",
        tool: { name: tool },
        words: "",
        state: "running",
        endedAt: null,
      } as never),
    ],
    row: engineRow("e1", "c1", {
      state: { kind: "working", since: T, waitsOnHelpers: false },
      activeRunId: atWork.id,
      latestRun: { id: atWork.id, end: null, endedAt: null },
    }),
  };
  const thread = engineThreadOfRecords(key, records);
  if (thread === null) throw new Error("no thread");
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries(
      thread.messages,
      [],
      deriveWorkLogEntries(thread.activities),
    ),
    runCards: engineRunCardsOfRecords(key, records),
    isWorking: true,
    activeTurnStartedAt: null,
    latestTurn: thread.latestTurn,
    runningTurnId: null,
    nowMs: T + 5000,
  });
  return rows.flatMap((row) =>
    row.kind === "record" ? row.slot.live.map((item) => item.kind) : [],
  );
};

// witness: apps/web/src/components/chat/timelineRows/record.logic.ts | if (isQuestionTool(call.toolName)) return []; → if (call.toolName === "AskUserQuestion") return [];
it("CS-QUESTIONCALL: The call an agent asks the person a question with never stands in its card's working row as a step, whichever name its driver gives the tool, while any other call does; breaks: OpenCode's card says \"Waited for your answer\" as a step of its work while the question still waits on the person", () => {
  expect({
    openCode: working("question"),
    claude: working("AskUserQuestion"),
    other: working("codemap"),
  }).toEqual({ openCode: [], claude: [], other: ["step"] });
});

// witness: apps/web/src/components/chat/engineCardPaging.logic.ts | if (isQuestionTool(name) || classifyZeropsCall → if (classifyZeropsCall
it('CS-QUESTIONCOUNT: A finished run\'s worked line counts no tool for the question it asked the person, whichever name its driver gives that tool, and counts its other tools; breaks: a run that only asked a question reads "1 tool used"', () => {
  const asked = (tools: Readonly<Record<string, number>>) =>
    engineCardEffort([
      engineRun("c1", 1, {
        summary: {
          items: 2,
          calls: { tool: Object.values(tools).reduce((sum, count) => sum + count, 0) },
          tools,
          answerItemId: null,
          lastItemSeq: null,
        },
      } as never),
    ]);
  expect({
    openCode: asked({ question: 1 }),
    claude: asked({ AskUserQuestion: 1 }),
    beside: asked({ question: 1, codemap: 2 }),
  }).toEqual({ openCode: [], claude: [], beside: [{ kind: "tool", count: 2 }] });
});
