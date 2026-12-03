import { expect, it } from "vite-plus/test";
import { putLiveCreatesLine } from "~/zerops/putLive.logic";

import { releaseStepBar, workReleaseActivity } from "./mergedStep.logic";

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | primary.enabled && primary.busy !== true → primary.busy !== true
it("WK58: The release bar uses the review's own submit and keeps it disabled until the reviewed plan allows release", () => {
  const submit = () => {};
  const offer = {
    outcome: "offered",
    state: "Production runs v0.1.3",
    ask: undefined,
  } as const;
  const press = { label: "Release v0.2.0", onPress: submit, safe: false };

  const waiting = releaseStepBar({ ...offer, primary: { ...press, enabled: false } });
  const ready = releaseStepBar({ ...offer, primary: { ...press, enabled: true } });

  expect(waiting.primary?.intent).toBeNull();
  expect(ready.primary?.intent).toEqual({ kind: "press", action: submit });
});

// witness: apps/web/src/zerops/putLive.logic.ts | counts.set(kind, (counts.get(kind) ?? 0) + 1) → counts.set(kind, 1)
it("WK81: The first release plan counts equal kinds together", () => {
  expect(
    putLiveCreatesLine([
      { hostname: "web", kind: "Static site 1.0" },
      { hostname: "docs", kind: "Static site 1.0" },
      { hostname: "db", kind: "PostgreSQL 18" },
    ]),
  ).toBe("2 × Static site 1.0 and PostgreSQL 18 · billed by Zerops");
});

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | button("fix", ask, pending === null) → button("fix", ask)
it("WK82: The release bar holds its state and presses through the receipt, then shows activity or the way out", () => {
  const onPress = () => {};
  const primary = { label: "Release v2", enabled: true, safe: false, onPress };
  const ask = { label: "Ask Anya to fix it", onPress };
  const quiet = { outcome: "offered", state: "Production runs v1", primary, ask } as const;
  const offered = releaseStepBar(quiet);
  expect(offered.state).toBe("Production runs v1");
  expect(offered.primary?.intent?.kind).toBe("press");
  const held = releaseStepBar({
    ...quiet,
    state: "Checking the plan",
    primary: undefined,
    ask: undefined,
  });
  expect([held.state, held.primary]).toEqual(["Checking the plan", undefined]);

  const pending = releaseStepBar({ ...quiet, primary: { ...primary, busy: true } });
  expect([pending.pending, pending.primary?.intent, pending.secondary?.intent]).toEqual([
    "release",
    null,
    null,
  ]);

  const running = releaseStepBar({
    ...quiet,
    outcome: "releasing",
    activity: workReleaseActivity({
      tag: "v2",
      outcome: "releasing",
      step: 1,
      of: 2,
      since: "2026-12-03T10:00:00Z",
      now: Date.parse("2026-12-03T10:00:14Z"),
    }),
  });
  expect(running.activity?.words).toBe("Putting v2 live · step 1 of 2 · 14s");
  expect(running.primary).toBeUndefined();

  const failed = releaseStepBar({
    ...quiet,
    outcome: "failed",
    activity: workReleaseActivity({ tag: "v2", outcome: "failed", step: 2 }),
  });
  expect(failed.activity).toEqual({
    tone: "failed",
    words: "v2 didn’t go live",
    failure: "release",
    reason: "stopped at step 2",
  });
  expect(failed.primary?.label).toBe(ask.label);
});
