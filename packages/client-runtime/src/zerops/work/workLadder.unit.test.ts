import { HqEnvironmentId } from "@t3tools/contracts";
import type { HqWork } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import { acceptingPreviewBuild } from "../__fixtures__/acceptingPreviewBuild.ts";
import { STOP_WORDS, WORK_CELLS, workCellText, type WorkCellId } from "../phaseWords.ts";
import { currentWorkLine, mateDot } from "../mateLine.ts";
import { workChangeTone } from "../mateNextStep.ts";
import {
  workLadder,
  workLine,
  workProgress,
  workRungTone,
  type WorkLadderHistory,
} from "./workLadder.ts";
import { workStep, type WorkStep } from "./workStep.ts";

const reader = { mateName: "Wren", person: () => undefined };
const at = "2026-12-03T08:00:00Z";
const mergedAt = "2026-12-03T09:00:00Z";
const tag = "v1.3.0";

function step(cell: WorkCellId, waits = false): WorkStep {
  const { tone = "quiet", ...words } = workCellText(cell, { mate: reader.mateName, tag });
  const state = cell === "T10" || cell === "T11" || cell === "T12" ? "ended" : "unknown";
  return { cell, state, ...words, tone, composer: "none", waits, menu: [] };
}

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | D6: "checked", → D6: "working-on",
it("WSA91: Work has four rungs. Backlog stands before them, ended Work has no ladder, and a release underway or failed remains at Merged until the change is Live", () => {
  const ids = ["working-on", "checked", "merged", "live"];
  const cellsByRung = [
    [
      "T4",
      "T5",
      "T6",
      "T7",
      "T8",
      "T9",
      "T13",
      "T14",
      "D1",
      "D2",
      "D3",
      "D4",
      "D5",
      "D7",
      "D8",
      "D9",
      "D10",
    ],
    [
      "D6",
      "C1",
      "C2",
      "C3",
      "C4",
      "C4b",
      "C5",
      "C6",
      "C6b",
      "C6c",
      "C7",
      "C8",
      "C9",
      "C10",
      "C10-not-yet",
      "C10-unavailable",
      "C11",
      "C13",
    ],
    [
      "M1",
      "M1g",
      "M2",
      "M3",
      "M4",
      "M5",
      "M6",
      "M7",
      "M8",
      "M9",
      "M11",
      "M10",
      "M12",
      "M13",
      "M14",
      "M14b",
      "M2+M14",
      "M15",
      "M16",
      "M17",
      "M18",
      "M19",
    ],
    ["L1", "L2", "L3", "L4", "L5"],
  ] as const satisfies ReadonlyArray<ReadonlyArray<WorkCellId>>;
  const unlit = ["T1", "T2", "T2b", "unknown"] as const;
  const ended = ["C12", "T10", "T11", "T12"] as const;
  expect([...cellsByRung.flat(), ...unlit, ...ended].sort()).toEqual(
    Object.keys(WORK_CELLS).sort(),
  );

  for (const [index, cells] of cellsByRung.entries()) {
    for (const cell of cells) {
      const work = step(cell);
      const ladder = workLadder(work);
      expect(
        ladder.rungs.map(({ id }) => id),
        cell,
      ).toEqual(ids);
      expect(ladder.current, cell).toBe(ids[index] ?? null);
      expect(ladder.now.step, cell).toBe(work);
      expect(
        ladder.rungs.map((rung) => rung.state),
        cell,
      ).toEqual(
        ids.map((_, rung) => {
          if (rung > index) return "future";
          if (rung === index) return "current";
          return "passed";
        }),
      );
    }
  }
  for (const cell of unlit) {
    const ladder = workLadder(step(cell));
    expect(ladder.current, cell).toBeNull();
    expect(
      ladder.rungs.map(({ state }) => state),
      cell,
    ).toEqual(ids.map(() => "future"));
  }
  for (const cell of ended) {
    expect(workLadder(step(cell)), cell).toMatchObject({ current: null, rungs: [], struck: true });
  }

  const tones = [
    [step("D3", true), "your-turn"],
    [step("C1"), "busy"],
    [step("C8", true), "failed"],
    [step("M14b"), "failed"],
    [step("M2+M14", true), "failed"],
    [step("L1"), "quiet"],
    [step("L3"), "unknown"],
    [step("M10"), "unknown"],
    [step("M16"), "unknown"],
  ] as const;
  for (const [work, tone] of tones) {
    const ladder = workLadder(work);
    expect(ladder.now.tone).toBe(tone);
    expect(ladder.rungs.find(({ state }) => state === "current")?.tone).toBe(tone);
  }
});

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | if (row.cell === "C8" || row.cell === "M14b") return "failed"; → if (row.cell === "C8" || row.cell === "C13" || row.cell === "M14b") return "failed";
it("WSA160: A change a disconnected GitHub blocks waits on the reader HQ asks to reconnect on the menu, the pill, the Board and compact change rows alike, and on nobody else, never failed; breaks: the Board paints it red while the menu and the pill say it waits on you", () => {
  const key = "c:web:25";
  const standing = {
    draft: null,
    change: { kind: "blocked", reason: "GitHub disconnected" },
  } as const;
  const reconnect = { kind: "reconnect", since: at } as const;
  const title = "Refresh app search";
  const nav = { key, title, state: "checked", standing, liveTag: null, busy: [], failed: [] };
  const row = {
    change: { repo: "web", number: 25 },
    mine: true,
    mate: "wren",
    title,
    state: "checked",
    standing,
  } as const;

  const asked = workStep({ ...row, ask: reconnect }, {}, reader);
  expect(asked).toMatchObject({ cell: "C13", waits: true });
  expect(asked.tone).not.toBe("failed");
  expect(workRungTone(asked)).toBe("your-turn");
  expect(workChangeTone(asked)).toBe("attention");
  expect(mateDot(currentWorkLine({ work: nav }, [], { [key]: reconnect }), false)).toBe(
    "attention",
  );

  const unasked = workStep({ ...row, ask: null }, {}, reader);
  expect(unasked).toMatchObject({ cell: "C13", waits: false });
  expect(workRungTone(unasked)).toBe("quiet");
  expect(workChangeTone(unasked)).toBe("off");
  expect(mateDot(currentWorkLine({ work: nav }, [], {}), false)).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | return at == null ? { text } : { text, at }; → return at == null ? { text } : { text };
it("WSA92: Rung records show only their own Work times and acknowledge a Draft try only for its recorded version", () => {
  const history = {
    draft: { version: 3, mate: "Wren", triedVersion: 2, work: { at } },
    check: { acceptedBy: "Sam", version: 3, passed: true, work: { at: null } },
    merge: { by: "Jo", release: { tag, others: 2 }, work: { at: mergedAt } },
    live: { tag },
  } satisfies WorkLadderHistory;

  const records = workLadder(step("L1"), history).rungs.map(({ record }) => record);
  expect(records).toMatchObject([
    { text: expect.stringContaining("3"), at },
    { text: expect.stringContaining("Sam") },
    { text: expect.stringContaining(tag), at: mergedAt },
    { text: expect.stringContaining(tag) },
  ]);
  expect(records.map((record) => record !== undefined && "at" in record)).toEqual([
    true,
    false,
    true,
    false,
  ]);
  expect(records[0]?.text).not.toContain("tried");
  expect(records[1]?.text).toContain(String(history.check.version));
  const tried = workLadder(step("D3"), { draft: { ...history.draft, triedVersion: 3 } });
  expect(tried.rungs[0]?.record?.text).toContain("tried");
  expect(
    workLadder(step("D3"), history)
      .rungs.slice(1)
      .map(({ record }) => record),
  ).toEqual([undefined, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const active = run?.tag === inFlight ? run : undefined; → const active = run;
it("WSA93: Work progress follows the current check, Stage and carried release without borrowing steps from another release", () => {
  const change = { repo: "web", number: 1 };
  const checking = workStep({ state: "making", change, busy: ["preview"] }, {}, reader);
  expect(workProgress(checking, { previewBuild: acceptingPreviewBuild })).toEqual([
    { kind: "build", part: "appstage", phase: "build", state: "started" },
  ]);

  const place = HqEnvironmentId.make("stage");
  const stageJob = {
    id: "job-1",
    service: "api",
    state: "building",
    at,
    endedAt: null,
    reason: null,
  } as const;
  const building = workStep(
    { state: "merged", change, busy: ["stage"], stage: { kind: "building", place } },
    {},
    reader,
  );
  expect(workProgress(building, { stageBuilds: [stageJob] })).toEqual([
    { kind: "stage-build", ...stageJob },
  ]);

  const mergedSha = "b".repeat(40);
  const pushing = workStep(
    {
      state: "merged",
      change,
      changeEvidence: {
        merge: { id: "merge-1", version: 1, by: "sam", via: "hq", state: "merged", mergedSha },
      },
      stage: {
        kind: "git",
        place,
        branch: "staging",
        complete: true,
        pushes: [
          {
            ...stageJob,
            kind: "push",
            service: change.repo,
            sha: mergedSha,
            state: "pushed",
            cause: "merge",
            ref: "staging",
            appVersionId: null,
            processId: null,
            requestedBy: null,
            supersededBy: null,
            evidence: {
              nextActor: "none",
              nextAction: "",
              confirmed: {
                ref: "refs/heads/staging",
                remote: { url: "https://git.example.test/app/web.git", repositoryId: "2" },
                before: null,
                after: mergedSha,
                at,
                via: "answer",
              },
              ci: {
                sha: mergedSha,
                verdict: "running",
                watch: "watching",
                done: 1,
                total: 2,
                failed: [],
                required: null,
                reason: null,
                readAt: at,
                until: mergedAt,
              },
            },
          },
        ],
      },
    },
    {},
    reader,
  );
  expect(workProgress(pushing)).toMatchObject([
    { kind: "stage-ci", branch: "staging", tone: "busy", text: expect.stringContaining("1 of 2") },
  ]);

  const release = {
    candidate: tag,
    carries: ["c:web:1"],
    gate: "closed",
    reason: "in-flight",
    tag,
    inFlight: tag,
    outside: 0,
  } satisfies HqWork["release"];
  const answer = { release, live: { tag: "v1.2.0", at } };
  const row = {
    state: "merged",
    change,
    stands: { stage: true, release: "carried", reason: null, liveIn: null },
  } as const;
  const releaseRun = { tag, mine: true, step: 1, stepAt: mergedAt };
  const releasing = workStep(row, { answer, releaseRun }, reader);
  expect(workLadder(releasing).now.progress).toMatchObject([
    { kind: "release", tag, step: 1, total: 2, at: mergedAt },
  ]);
  const earlier = workStep(row, { answer, releaseRun: { ...releaseRun, tag: "v1.2.0" } }, reader);
  expect(workLadder(earlier).now.progress).toEqual([]);
});

const REACHES = { production: true } as const;

// witness: packages/client-runtime/src/zerops/work/workLadder.ts | phase === null ? [] : workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3) → workLiveStop(state, reach) ? rungOrder : rungOrder.slice(0, 3)
it("WSA96: The Work ladder lights In progress, In review, Merged or Live at the phase HQ records. Backlog is unlit, work HQ does not say can reach Production has three stops, and ended work has no ladder", () => {
  const drawn = (line: ReturnType<typeof workLine>) => ({
    names: line.stops.map(({ name }) => name),
    lit: line.stops[line.at]?.name,
  });
  const code = [...STOP_WORDS];
  const [progress, review, merged, live] = STOP_WORDS;
  expect(drawn(workLine("notStarted", REACHES))).toEqual({ names: code, lit: undefined });
  expect(drawn(workLine("making", REACHES))).toEqual({ names: code, lit: progress });
  expect(drawn(workLine("checked", REACHES))).toEqual({ names: code, lit: review });
  expect(drawn(workLine("merged", REACHES))).toEqual({ names: code, lit: merged });
  expect(drawn(workLine("live", undefined))).toEqual({ names: code, lit: live });
  expect(drawn(workLine("merged", { production: false, reason: "not-production" }))).toEqual({
    names: code.slice(0, 3),
    lit: merged,
  });
  expect(drawn(workLine("merged", undefined))).toEqual({ names: code.slice(0, 3), lit: merged });
  expect(drawn(workLine("ended", REACHES))).toEqual({
    names: [],
    lit: undefined,
  });
});
