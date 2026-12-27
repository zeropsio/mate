import { expect, it } from "@effect/vitest";

import { signPart } from "./sign.ts";

const facts = {
  who: "Juno (project shop)",
  system: "windows",
  level: "programs",
  apps: false,
  stopped: undefined,
  runs: [],
  app: undefined,
} as const;

// witness: apps/server/src/zerops/computer/host/sign.ts | runs.length > 0 → false
it("YS-SIGNWORDS: The sign says what the Mate may do here, what it runs, and that a stopped one still ends something; breaks: the person walks away from a computer that says nothing runs while it does", () => {
  expect(signPart(facts)).toMatchObject({
    title: "Juno (project shop) can use this PC's programs, files and accounts",
    line: "Nothing running.",
    presses: [{ label: "Stop Juno here", pressed: { act: "stop" } }],
  });
  expect(signPart({ ...facts, level: "files" }).title).toBe(
    "Juno (project shop) can only exchange files with this PC",
  );
  expect(signPart({ ...facts, runs: ["npm test"], app: "Numbers" })).toMatchObject({
    line: "2 things running",
    presses: [{ pressed: { act: "end-runs" } }, { pressed: { act: "stop" } }],
  });
  const stopped = { ...facts, stopped: 5 };
  expect(signPart({ ...stopped, runs: ["npm test"] }).line).toContain("still ending");
  expect(signPart(stopped)).toMatchObject({
    line: "Nothing new starts here. What it changed or sent stays. What it left in the background may still run.",
    presses: [{ pressed: { act: "go-on", stopped: 5 } }],
  });
});
