import { expect, it } from "vite-plus/test";

import { handCallWords, handDoingWords } from "./handDoing.logic";

// witness: apps/web/src/components/chat/handDoing.logic.ts |       return "waiting for its subagents"; →       return "thinking";
it("CS-HANDDOING: The Mate's hand on the canvas says what its working card says it does where its calls say nothing, in a person's words; a run that is over, stopped or away says nothing; breaks: a Mate that waits for its subagents is said to think", () => {
  expect(handDoingWords({ kind: "thinking", thought: "Maybe a warmer ground" })).toBe("thinking");
  expect(handDoingWords({ kind: "after" })).toBe("waiting for its subagents");
  expect(handDoingWords({ kind: "stopping" })).toBe(null);
  expect(handDoingWords({ kind: "away", words: "Juno restarts" })).toBe(null);
});

// witness: apps/web/src/components/chat/handDoing.logic.ts |   if (hand.writing) return "drawing"; →   if (hand.writing || hand.step === "command") return "drawing";
it("CS-HANDWORDS: A hand says drawing only while a call of it writes the design; a read or a search reading your pages, a look looking at the page, a web search looking something up, any other call working, a command never as its code; no call, thinking; breaks: a subagent that runs a shell command to compare other products says drawing", () => {
  const said = (step: string | undefined, writing: boolean) => handCallWords({ step, writing });
  expect([
    said("command", true),
    said("edit", true),
    said("command", false),
    said("edit", false),
    said("helper", false),
    said("mcp", false),
    said("read", false),
    said("search", false),
    said("look", false),
    said("web", false),
    said(undefined, false),
    said(undefined, true),
  ]).toEqual([
    "drawing",
    "drawing",
    "working",
    "working",
    "working",
    "working",
    "reading your pages",
    "reading your pages",
    "looking at the page",
    "looking something up",
    "thinking",
    "drawing",
  ]);
});
