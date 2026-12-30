import { expect, it } from "vite-plus/test";

import { cardSecondWords } from "./projects/projectCard.logic.ts";
import { askedMateWord, mateLineOf } from "./mateFaceLine.logic";

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | if (stopWord !== undefined) return stopWord; → if (false) return stopWord;
it("MN-ASKED-WORD: A Mate whose answer is awaited is said stopped, paused at its limit or idle as its menu row says it; breaks: a Mate that cannot answer reads Idle", () => {
  const idle = { status: null, pausedUntil: undefined };
  const until = (iso: string) => `<${iso}>`;
  expect([
    askedMateWord(idle, undefined, until),
    askedMateWord(idle, "Stopped", until),
    askedMateWord({ ...idle, usageLimited: true, pausedUntil: "T" }, undefined, until),
    askedMateWord({ ...idle, usageLimited: true }, undefined, until),
    askedMateWord(undefined, undefined, until),
  ]).toEqual(["Idle", "Stopped", "Paused until <T>", "Paused", undefined]);
});

// witness: apps/web/src/components/zerops/mateFaceLine.logic.ts | keyWithoutProject: input.keyWithoutProject → keyWithoutProject: undefined
it("MN-KEYLINE: The menu and card keep the missing project ahead of a restart but behind a stop", () => {
  const line = (stop?: "stopped") =>
    mateLineOf({
      view: { state: "idle", reply: undefined, slot: { kind: "age" } },
      askLine: { kind: "ask", text: "Check" },
      outsideHq: false,
      noContainer: false,
      mine: true,
      change: undefined,
      keyRefused: true,
      keyWithoutProject: true,
      away: "restarting",
      stop,
    });
  const second = line();
  expect(second).toEqual({ kind: "zerops-key-refused", keyWithoutProject: true });
  expect(
    cardSecondWords({ second, reply: undefined, askLine: undefined, pausedUntil: (at) => at }).text,
  ).toBe("This Mate's key has no access to its project.");
  expect(line("stopped").kind).toBe("ask");
});
