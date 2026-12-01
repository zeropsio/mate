import { expect, it } from "vite-plus/test";

import { buildStepWords, buildWords, type BuildState, type BuildWordsInput } from "./buildWords.ts";

// witness: packages/client-runtime/src/zerops/buildWords.ts | join(rebuild ? "on today's main" : undefined, previewWaitWords(state.reason)), → join(previewWaitWords(state.reason)),
it("ZV413: Build sentences name the place, carry its progress or reason and give its next action", () => {
  const preview = { place: "preview", title: "Colours" } as const;
  const accept = { ...preview, origin: "accept" } as const;
  const rebuild = { ...preview, origin: "rebuild", version: 3 } as const;
  const stage = { place: "stage", title: "Colours" } as const;
  const production = { place: "production", version: "v0.1.4" } as const;
  const queued = { kind: "waiting", reason: { kind: "queued" } } as const;
  const deploy = { part: "web", phase: "deploy" } as const;
  const build = { part: "web", phase: "build" } as const;
  const secondStep = {
    kind: "building",
    step: deploy,
    progress: { number: 2, total: 3 },
  } as const;
  const live = { kind: "live" } as const;
  const failed = { kind: "failed", step: build, reason: "dependency unavailable" } as const;
  const stopped = { kind: "stopped" } as const;
  const waits = [
    [queued, ""],
    [{ kind: "waiting", reason: { kind: "offline", mate: "Wren" } }, "Wren is offline"],
    [
      { kind: "waiting", reason: { kind: "held", change: "#9" } },
      "waits for #9 on the Preview stage",
    ],
    [
      { kind: "waiting", reason: { kind: "retry", mate: "Wren", at: "08:21" } },
      "a stage did not answer, Wren tries again at 08:21",
    ],
  ] as const satisfies ReadonlyArray<readonly [BuildState, string]>;
  for (const [state, detail] of waits) {
    const tail = detail === "" ? "" : ` · ${detail}`;
    expect(buildWords({ ...accept, state })).toMatchObject({
      line: `Putting "Colours" on the Preview${tail}`,
      verb: "Stop",
    });
    expect(buildWords({ ...rebuild, state })).toMatchObject({
      line: `Putting "Colours" on the Preview again · on today's main${tail}`,
      verb: "Stop",
    });
  }

  const cases = [
    [
      { ...accept, state: secondStep },
      'Putting "Colours" on the Preview · web · Deploy · step 2 of 3',
      "Stop",
    ],
    [{ ...accept, state: live }, '"Colours" is on the Preview · it is a change now'],
    [
      { ...accept, state: { ...failed, step: deploy, told: "Wren" } },
      '"Colours" did not pass on the Preview · web · Deploy: dependency unavailable · Wren was told',
      "Review",
    ],
    [{ ...accept, state: stopped }, "You stopped it · the draft stays"],
    [
      { ...rebuild, state: { ...secondStep, step: build, progress: { number: 1, total: 3 } } },
      'Putting "Colours" on the Preview again · web · Build · step 1 of 3',
      "Stop",
    ],
    [
      { ...rebuild, state: { ...live, at: "10:02" } },
      '"Colours" is on the Preview · rebuilt 10:02',
    ],
    [
      { ...rebuild, state: failed },
      '"Colours" did not pass on the current main · web · Build: dependency unavailable',
      "Review",
    ],
    [{ ...rebuild, state: stopped }, "Stopped · the Preview keeps version 3"],
    [
      { ...stage, state: queued },
      'Putting "Colours" on Stage · waits for its turn',
      "See progress",
    ],
    [
      { ...stage, state: secondStep },
      'Putting "Colours" on Stage · web · Building…',
      "See progress",
    ],
    [{ ...stage, state: live }, '"Colours" is on Stage'],
    [
      { ...stage, state: failed },
      'Stage did not take "Colours" · web · Build: dependency unavailable',
      "See why",
    ],
    [{ ...production, state: queued }, "Putting v0.1.4 live · Queued", "See progress"],
    [{ ...production, state: secondStep }, "Putting v0.1.4 live · Step 2 of 3", "See progress"],
    [{ ...production, release: "Colours", state: live }, '"v0.1.4" is live · Colours'],
    [
      { ...production, previousVersion: "v0.1.3", state: failed },
      "Release v0.1.4 didn't go live · dependency unavailable · v0.1.3 still runs",
      "See why",
    ],
    [{ ...production, state: { ...stopped, step: 2 } }, "Stopped at step 2"],
  ] as const satisfies ReadonlyArray<readonly [BuildWordsInput, string, string?]>;
  for (const [input, line, verb] of cases) {
    expect(buildWords(input)).toMatchObject({ line, verb });
  }
});

// witness: packages/client-runtime/src/zerops/buildWords.ts | return step.reason ? `${step.part} failed: ${step.reason}` : `${step.part} failed`; → return `${step.part} failed`;
it("ZV414: Build steps use the release dialog labels and keep the failed service and its reason together", () => {
  expect(buildStepWords({ state: "queued" })).toBe("Queued");
  expect(buildStepWords({ state: "building" })).toBe("Building…");
  expect(buildStepWords({ state: "live" })).toBe("Deployed");
  expect(buildStepWords({ state: "failed", part: "web", reason: "dependency unavailable" })).toBe(
    "web failed: dependency unavailable",
  );
});
