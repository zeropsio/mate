import { expect, it } from "vite-plus/test";

import { openWorks, type ConversationWork } from "./openWorks.ts";
import type {
  ProcessMate,
  ProcessPerson,
  ProcessReader,
  ProcessWorkStep,
  WorkProcess,
} from "./processSteps.ts";

const dana: ProcessPerson = { id: "dana", name: "Dana" };
const yves: ProcessMate = { id: "yves", name: "Yves", tint: "amber" };
const reader: ProcessReader = {
  person: dana,
  now: Date.parse("2026-12-09T10:12:00Z"),
  clock: (iso) => iso.slice(11, 16),
};

const step = (state: ProcessWorkStep["state"], word: string): ProcessWorkStep => ({
  state,
  word,
  tone: "quiet",
  waits: false,
});

const drafted: WorkProcess = {
  process: "work",
  mate: yves,
  owner: dana,
  step: step("making", "version 2"),
  at: "draft",
  draft: 3,
};
const checking: WorkProcess = {
  process: "work",
  mate: yves,
  owner: dana,
  step: step("making", "checking on your Preview"),
  at: "checking",
  accepted: { by: dana, at: "2026-12-09T10:11:00Z" },
  check: [],
};
const live: WorkProcess = {
  process: "work",
  mate: yves,
  owner: dana,
  step: step("live", "Live in v0.1.0"),
  at: "live",
  live: { tag: "v0.1.0" },
};

const work = (number: number, process: WorkProcess | null): ConversationWork => ({
  repo: "weather",
  number,
  title: `Work ${String(number)}`,
  process,
});

// witness: packages/client-runtime/src/zerops/work/openWorks.ts | const ROW_FROM = 2; → const ROW_FROM = 1;
it("WSA165: The row of open works above the composer stands only where the conversation holds two or more works short of Live, in the conversation's order; breaks: one open work, or one beside a Live work, draws the row", () => {
  const rows = [
    { works: [work(2, checking), work(3, drafted)], numbers: [2, 3] },
    { works: [work(3, drafted)], numbers: [] },
    { works: [work(2, live), work(3, drafted)], numbers: [] },
    { works: [work(2, null), work(3, drafted)], numbers: [] },
  ];
  for (const { works, numbers } of rows)
    expect(openWorks(works, reader).map(({ number }) => number)).toEqual(numbers);
});
