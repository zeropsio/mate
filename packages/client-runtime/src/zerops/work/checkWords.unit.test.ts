import { changeWorkProcess } from "./changeWork.ts";
import { changeCard } from "./changeCard.ts";
import { processSteps } from "./processSteps.ts";

import { expect, it } from "vite-plus/test";
import { handDraft } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeStandingLine } from "../mateNextStep.ts";
import { previewBuildParts } from "../partLook.ts";
import { previewCheckSteps } from "./workCard.ts";
import { changeCheck, checkWords } from "./checkWords.ts";

// These are hand examples, not recordings.
const context = { mate: "Mate", time: () => "14:05" };
const since = "2026-12-30T12:00:00Z";
const part = {
  part: "api",
  repo: "api",
  setup: "api",
  role: "changed",
  outcome: "failed",
  phase: "build",
  reason: "raw <text>",
} as const;
function example(word: string, reason: string, moving = false) {
  const says = {
    word,
    label: "Label",
    line: "Safe.",
    tone: "info",
    moving,
    since: null,
    seen: null,
  } as const;
  return {
    id: "selected",
    origin: "accept" as const,
    check: { says, reason, total: null, done: null },
  };
}

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | `${mate} didn’t take it in two hours` → `A service did not answer`
it("WSA-CHECKWORD: All views of the selected check give N10’s verdict.", () => {
  const previewBuild = {
    ...example("not_checked", "not_taken"),
    number: 2,
    repos: [],
    state: "failed",
    at: since,
  } as const;
  const change = {
    ...handDraft,
    previewBuild,
    said: { ...handDraft.said, now: { ...handDraft.said.now, word: "not-checked" } },
  };
  const row = {
    ...change,
    work: { key: "c:2", state: "making", title: change.title, stands: null },
  } as const;
  const line = changeStandingLine(row)!;
  const mate = { name: "Mate", id: "m", tint: "violet" } as const;
  const reader = { person: line.people.reader, now: 0, clock: context.time };
  const { process } = changeWorkProcess(row, line, {
    mate,
    mateName: mate.name,
    person: () => undefined,
    clock: context.time,
  });
  expect(line.status.sentence).toContain("didn’t take it in two hours");
  expect(changeCard(process!, reader).status?.says).toContain("didn’t take it in two hours");
  const path = processSteps(process!, reader).steps.find((step) => step.key === "check");
  expect(path).toMatchObject({
    mark: "stopped",
    remark: expect.stringContaining("didn’t take it in two hours"),
  });
  for (const [reason, cause] of [
    ["not_taken", "Mate didn’t take it in two hours"],
    ["no_report", "Mate stopped reporting"],
    ["part_unavailable", "api couldn’t be checked"],
    ["reported", "couldn’t complete"],
  ] as const) {
    for (const origin of ["accept", "rebuild"] as const) {
      const reading = checkWords(
        { ...example("not_checked", reason), origin, parts: [{ ...part, outcome: "unavailable" }] },
        context,
      );
      expect(reading?.says.label).toBe("Couldn’t be checked");
      expect(reading?.says.line).toContain(cause);
    }
  }
  for (const [word, reason, line] of [
    ["mate_offline", "queued", "Mate is offline · checks it once it is back"],
    ["mate_offline", "checking", "Mate went offline while checking."],
    ["never_checked", "before_preview", "Mate built it before the Preview existed."],
    ["clash", "merge_conflict", "Clashes in a.ts."],
    ["failed", "build", "api didn’t build."],
    ["failed", "deploy", "api didn’t deploy."],
    ["failed", "health", "api failed its health check."],
  ] as const) {
    const reading = checkWords(
      {
        ...example(word, reason),
        parts: [{ ...part, ...(word === "clash" && { reason: "merge conflict: src/a.ts" }) }],
      },
      context,
    );
    expect(reading?.says.line).toContain(line);
  }
  for (const [word, reason] of [
    ["not_checked", "needs_memory"],
    ["not_checked", "out_of_memory"],
    ["not_checked", "unknown"],

    ["retrying", "unavailable"],
    ["failed", "git_failed"],
    ["failed", "reported"],
    ["failed", "unknown"],
    ["failed", "build"],
    ["voided", "withdrawn"],
    ["skipped", "force"],
    ["stopped", "by_person"],
    ["passed", "passed"],
  ] as const) {
    const build = example(word, reason);
    expect.soft(checkWords(build, context)?.says, reason).toEqual(build.check.says);
  }
  const main = { ...context, mainPreviewBuilding: true, host: { stopped: true, canStart: true } };
  expect(checkWords(example("queued", "waiting", true), main)?.says.word).toBe("queued_main");
  expect(checkWords(example("mate_offline", "queued"), main)?.says.line).toBe(
    "Mate is stopped · start it and it checks this",
  );
  expect(
    checkWords({ ...example("retrying", "unavailable", true), retryAt: since }, context)?.says.line,
  ).toContain("tries again at 14:05");
  for (const word of ["checking", "checking_again"]) {
    for (const reason of ["taken", "progress", "build", "deploy", "health"]) {
      const build = example(word, reason, true);
      const check = { ...build.check, total: 3, done: 1 };
      expect(checkWords({ ...build, check }, context)?.says.label).toBe(
        word === "checking" ? "Checking 2 of 3" : "Checking again 2 of 3",
      );
      expect(checkWords({ ...build, check: { ...check, done: 3 } }, context)?.says.line).toBe(
        "Waiting for the result.",
      );
    }
  }
  for (const [word, reason] of [
    ["failed", "later"],
    ["not_checked", "later"],
    ["later", "passed"],
    ["unknown", "unknown"],
  ] as const) {
    const build = example(word, reason, true);
    expect(checkWords(build, context)?.says).toEqual(build.check.says);
  }
  const recheck = { ...example("checking_again", "taken", true), origin: "rebuild" as const };
  expect(checkWords(recheck, { ...context, mainMoved: true })?.says.line).toBe(
    "Other work reached main since it was built.",
  );
  const wish = { buildId: "selected", action: "merge" } as const;
  expect(checkWords(recheck, { ...context, wish })?.says.line).toBe("It merges if it passes.");
  const building = {
    ...example("checking", "build", true),
    steps: [{ part: "app", phase: "build" as const, state: "started" as const }],
  };
  expect(checkWords(building, { ...context, wish })?.says.line).toBe("It merges if it passes.");
  expect(checkWords({ ...recheck, id: "another" }, { ...context, wish })?.says.line).toBe("Safe.");
  const forced = {
    said: { ...handDraft.said, facts: { side: "change" } },
    acceptedVersion: { number: 1, buildId: "selected", acceptedBy: "reader" },
    previewBuild: { ...previewBuild, ...example("skipped", "force"), version: 1 },
  };
  const named = { ...context, person: () => "You" };
  expect(changeCheck(forced, named)?.says.line).toBe("Check skipped · You forced it");
  expect(
    changeCheck({ ...forced, previewBuild: { ...forced.previewBuild, id: "carried" } }, named)?.says
      .line,
  ).toBe("Safe.");
  expect(checkWords(undefined, context)).toBeUndefined();
  expect(checkWords({ id: "old", origin: "accept" }, context)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | active !== false → active !== null
it("WSA-CHECKEND: A check’s first end removes active progress and preserves actual evidence.", () => {
  const steps = [{ part: "api", phase: "build", state: "started" }] as const;
  const ended = {
    ...example("stopped", "by_person"),
    number: 2,
    repos: [],
    state: "building",
    at: since,
    steps,
  } as const;
  expect.soft(previewBuildParts(ended)[0]?.steps[0]?.state).toBe("stopped");
  expect.soft(previewCheckSteps(ended)[0]?.state).toBe("stopped");
  for (const word of [
    "stopped",
    "failed",
    "passed",
    "voided",
    "skipped",
    "clash",
    "not_checked",
    "never_checked",
  ]) {
    const future = example(word, "future");
    expect.soft(checkWords({ ...future, steps }, context), word).toMatchObject({
      active: false,
      says: future.check.says,
      steps: [{ state: word === "stopped" ? "stopped" : "unfinished" }],
    });
  }
  const stopped = { ...example("stopped", "by_person"), stoppedBy: "a", steps };
  expect(checkWords(stopped, { ...context, person: () => "You" })).toMatchObject({
    active: false,
    says: { line: "You stopped its check.", moving: false },
    steps: [{ state: "stopped" }],
  });
  const parts = [part, { ...part, part: "ui" }];
  expect(checkWords({ ...example("failed", "build"), steps, parts }, context)).toMatchObject({
    active: false,
    steps: [{ state: "unfinished" }],
    failed: parts,
  });
  const offline = example("mate_offline", "checking");
  expect(
    checkWords(offline, { ...context, wish: { buildId: offline.id, action: "merge" } })?.says.line,
  ).toBe("Mate went offline while checking.");
  const check = { ...offline.check, says: { ...offline.check.says, seen: since } };
  expect(checkWords({ ...offline, check, steps }, context)).toMatchObject({
    active: true,
    says: { moving: false, line: "Mate went offline while checking. Last report 14:05." },
  });
  for (const reason of ["passed", "no_parts"]) {
    const previous = { ...example("passed", reason), id: "previous", version: 1, steps };
    const restored = {
      said: { ...handDraft.said, facts: { side: "change" } },
      acceptedVersion: { number: 1 },
      previewBuild: { ...ended, ...previous, origin: "rebuild" as const },
    };
    expect(changeCheck({ ...restored, acceptedVersion: { number: 2 } })).toBeUndefined();
    expect(changeCheck(restored, context)).toMatchObject({
      id: "previous",
      active: false,
      says: previous.check.says,
      steps: [{ state: "unfinished" }],
    });
  }
});
