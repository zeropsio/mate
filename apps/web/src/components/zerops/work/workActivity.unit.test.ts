import { expect, it } from "vite-plus/test";

import { workActivity } from "./ActivityLine";

// witness: apps/web/src/components/zerops/work/ActivityLine.tsx | fact.step === undefined || fact.of === undefined → fact.step === undefined && fact.of === undefined
it("WK77: A Work activity uses only reported progress and a failure supersedes it", () => {
  const since = "2026-01-19T11:50:00Z";
  const now = Date.parse("2026-01-19T11:51:20Z");
  const checking = { kind: "checking", step: 2, of: 3, since };
  expect(workActivity({ busy: ["preview"], failed: [] }, now)).toEqual({
    tone: "busy",
    words: "Checking",
  });
  expect(workActivity({ busy: [{ kind: "checking", step: 2, since }], failed: [] }, now)).toEqual({
    tone: "busy",
    words: "Checking · 1m 20s",
    elapsed: "1m 20s",
  });
  expect(workActivity({ busy: [checking], failed: [] }, now)).toEqual({
    tone: "busy",
    words: "Checking · step 2 of 3 · 1m 20s",
    elapsed: "1m 20s",
  });
  expect(
    workActivity(
      {
        busy: [checking],
        failed: [{ ...checking, kind: "check", reason: "The service did not start." }],
      },
      now,
    ),
  ).toEqual({
    tone: "failed",
    words: "Check did not pass",
    failure: "check",
    reason: "The service did not start.",
  });
});
