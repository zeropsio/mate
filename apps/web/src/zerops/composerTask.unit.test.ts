import { expect, it } from "vite-plus/test";

import { cardAfterPut, composerStanding, putBackStanding } from "./composerTask";

const working = { kind: "working", verb: "task-put" } as const;

// witness: apps/web/src/zerops/composerTask.ts |   if (put.kind === "done") →   if (put.kind !== "idle")
it("CDS-PUT-BACK-MOVES: Put back in line moves its sheet to the task it made only once the Board holds it, and stands under way until then; breaks: the sheet opens a task the Board does not hold yet, or the press rests mid-put and a second press makes a duplicate", () => {
  expect([
    putBackStanding({ kind: "idle" }, null),
    putBackStanding(working, null),
    // HQ answered the task it made; the Board's read after the answer has not landed.
    putBackStanding(working, "task-wren"),
    putBackStanding({ kind: "done", verb: "task-put" }, null),
    putBackStanding({ kind: "done", verb: "task-put" }, "task-wren"),
    putBackStanding({ kind: "failed", words: "The Board is full." }, null),
  ]).toEqual([
    { kind: "rests" },
    { kind: "pressed", put: working },
    { kind: "pressed", put: working },
    { kind: "pressed", put: working },
    { kind: "made", taskId: "task-wren" },
    { kind: "pressed", put: { kind: "failed", words: "The Board is full." } },
  ]);
});

// witness: apps/web/src/zerops/composerTask.ts | answer === null ? card : makeCard() → card
it("CDS-NEXTTASK: A composer's card is one task's: once HQ answered what it made, the next task has a card of its own, and a put with no answer keeps it; breaks: a second task written in the same chat is answered with the first and never made", () => {
  const next = () => "card-next";
  expect({
    made: cardAfterPut("card", { taskId: "t-1", made: true }, next),
    madeBefore: cardAfterPut("card", { taskId: "t-1", made: false }, next),
    noAnswer: cardAfterPut("card", null, next),
  }).toEqual({ made: "card-next", madeBefore: "card-next", noAnswer: "card" });
});

// witness: apps/web/src/zerops/composerTask.ts | const held = input.reading && !input.answers && input.chose !== "chat"; → const held = false;
it("CDS-TASKHELD: A task written in the composer waits while whether it may be put is read, and a message or an answer goes; breaks: Enter as the connection comes back sends the task's words to the Mate as a message", () => {
  const standing = (chose: "chat" | "auto" | "manual", may: "offered" | "reading" | "none") =>
    [false, true].map((answers) => {
      const { mode, held } = composerStanding({
        chose,
        offered: may === "offered",
        reading: may === "reading",
        answers,
      });
      return held ? "held" : mode;
    });
  // Each: with no question waiting, and with one.
  expect({
    manualOffered: standing("manual", "offered"),
    manualReading: standing("manual", "reading"),
    autoReading: standing("auto", "reading"),
    chatReading: standing("chat", "reading"),
    manualNone: standing("manual", "none"),
  }).toEqual({
    manualOffered: ["manual", "chat"],
    manualReading: ["held", "chat"],
    autoReading: ["held", "chat"],
    chatReading: ["chat", "chat"],
    manualNone: ["chat", "chat"],
  });
});
