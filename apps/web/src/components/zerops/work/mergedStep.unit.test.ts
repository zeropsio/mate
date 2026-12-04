import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { workStep } from "@t3tools/client-runtime/zerops/work/workStep";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { workFixture } from "~/design/work/fixtures";
import releaseStates from "~/design/work/release.states";
import firstReleaseStates from "~/design/work/step.states";
import { putLiveCreatesLine, putLiveSheet } from "~/zerops/putLive.logic";

import {
  firstReleaseBar,
  putLiveExcludedWorks,
  releaseStepBar,
  releaseWorkHandoff,
  workReleaseActivity,
} from "./mergedStep.logic";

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
  expect(running.activity?.words).toBe("releasing v2 · step 1 of 2 · 14s");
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

// witness: apps/web/src/components/zerops/work/WorkDetailFrame.tsx | aria-label={`Back to ${backAction.label}`} → aria-label="Back to Work"
it("WK117: The release step names its card on the back link and offers the reviewed release", () => {
  const markup = renderToStaticMarkup(releaseStates["step-release-card"]);
  expect(markup).toMatch(/aria-label="Back to #\d+"/u);
  expect(markup).toContain("What happens in production");
  expect(markup).toMatch(/<button[^>]*>Release v0\.2\.0<\/button>/u);
});

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | row?.stands?.release === "carried" → row?.stands?.release !== "carried"
it("WK118: A submitted release returns to its card once Work can show the accepted rollout or its ending", () => {
  const { work, offered } = workFixture({ stage: 3, production: 1 });
  const { repo, number } = offered[0]!;
  const key = `c:${repo}:${number}`;
  const row = work.rows.get(key)!;
  const tag = "v0.2.0";
  const running = {
    ...work,
    answer: { ...work.answer, release: { ...work.answer.release, inFlight: tag } },
  };
  expect(releaseWorkHandoff(work, key, tag, "offered")).toBe(false);
  expect(releaseWorkHandoff(running, key, "v0.3.0", "releasing")).toBe(false);
  expect(releaseWorkHandoff(running, key, tag, "releasing")).toBe(true);
  expect(releaseWorkHandoff(running, "c:other:1", tag, "releasing")).toBe(false);
  expect(releaseWorkHandoff(work, undefined, tag, "offered")).toBe(false);
  expect(releaseWorkHandoff(running, undefined, tag, "releasing")).toBe(true);
  expect(releaseWorkHandoff(running, key, tag, "released")).toBe(false);
  const withRow = (next: typeof row) => ({ ...running, rows: new Map([[key, next]]) });
  expect(
    releaseWorkHandoff(
      withRow({ ...row, stands: { ...row.stands!, liveIn: tag } }),
      key,
      tag,
      "released",
    ),
  ).toBe(true);
  expect(releaseWorkHandoff(withRow({ ...row, failed: ["release"] }), key, tag, "failed")).toBe(
    true,
  );
});

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | pending: start.id → pending: null
it("WK119: The first release holds its start, shows production's progress and offers review when HQ stops there", () => {
  const model = putLiveSheet({
    project: "Poppy",
    changes: [],
    recipe: "loading",
    stageHeld: undefined,
  });
  const pending = firstReleaseBar("Poppy", model, { kind: "pending", tag: "v0.1.0" });
  expect(pending.pending).toBe("put-live");
  expect(pending.primary?.intent).toBeNull();
  const running = renderToStaticMarkup(firstReleaseStates["step-first-going"]);
  expect(running).toContain("step 2 of 2");
  expect(running).toContain("then v0.1.0 starts there. You can close this.");
  const stopped = renderToStaticMarkup(firstReleaseStates["step-first-review"]);
  expect(stopped).toContain("Production is made. Its release waits for your review.");
  expect(stopped).toMatch(/<button[^>]*>Review release<\/button>/u);

  const { work, offered } = workFixture({ stage: 1 }, { production: false });
  const { repo, number } = offered[0]!;
  const row = work.rows.get(`c:${repo}:${number}`)!;
  const card = workStep(
    row,
    {
      name: "Poppy",
      answer: work.answer,
      releaseAction: "put-live",
      releaseRun: { tag: "v0.1.0", mine: false, first: true, step: 1 },
    },
    { mateName: "Its Mate", person: () => undefined },
  );
  expect(card.word).toBe("putting Poppy live · step 1 of 2");
  expect(card.primary).toBeUndefined();
});

// witness: apps/web/src/components/zerops/work/mergedStep.logic.ts | row.change.repo === RECIPE_REPO → row.change.repo !== RECIPE_REPO
it("WK120: The first release lists excluded code works without naming the recipe or the setup seed", () => {
  const { work, offered } = workFixture({ stage: 3 }, { production: false });
  const { repo, number } = offered[0]!;
  const carried: AppWorkRow = work.rows.get(`c:${repo}:${number}`)!;
  const stands = { ...carried.stands!, release: "not-carried" } as const;
  const excluded = [
    { repo: "cli", number: 2, title: "Command-line output for imports" },
    { repo: "group", number: 7, title: "Recipe" },
    { repo: "web", number: 1, title: "Set up the pooled parts" },
  ] as const;
  const rows = new Map([[carried.key, carried]]);
  for (const { repo, number, title } of excluded) {
    const key = `c:${repo}:${number}`;
    const { acceptedAt: _, acceptedBy: __, ...rest } = carried;
    rows.set(key, { ...rest, key, change: { repo, number }, title, stands });
  }
  const proposed = {
    ...work,
    rows,
    answer: { ...work.answer, phases: { ...work.answer.phases, merged: [...rows.keys()] } },
  };
  expect(putLiveExcludedWorks(proposed)).toEqual([{ key: "c:cli:2", title: excluded[0].title }]);
});
