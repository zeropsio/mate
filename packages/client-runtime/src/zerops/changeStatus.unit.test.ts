import { expect, it } from "vite-plus/test";

import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import { changeStatus } from "./changeStatus.ts";
import type { HqJob } from "./hq/environments.ts";
import { rebuildingPreviewLiteral, standingLiterals } from "./standingLiterals.ts";

const reader = {
  mateName: "Theo",
  person: (id: string) => (id === "mira" ? "Mira" : undefined),
  clock: (at: string) => at.slice(11, 16),
};

const { repo, head, number, steps } = acceptingPreviewBuild;
const revision = { head, text: "draft-text", state: "ready" } as const;
const draft = { repo, number, title: "About us", state: "open", revision } as const;
const building = {
  ...draft,
  ...standingLiterals.acceptingBuilding,
  previewBuild: acceptingPreviewBuild,
};

// witness: packages/client-runtime/src/zerops/buildProgress.ts | return { kind: "building", step, progress }; → return { kind: "building", step };
it("ZV476: An accepting Draft's Preview status carries the reported step, its phase count and the Stop pin", () => {
  const status = changeStatus(building, reader);
  expect(status).toMatchObject({
    place: "preview",
    kind: "building",
    build: {
      step: { part: steps[0].part, phase: steps[0].phase },
      progress: { number: 1, total: 3 },
    },
    stop: { buildId: acceptingPreviewBuild.id, expectedHead: head, expectedText: revision.text },
    press: "Stop",
  });
  const readerStatus = changeStatus({ ...building, may: [] }, reader);
  expect(readerStatus.stop).toBeUndefined();
  expect(readerStatus.press).toBe("View");
  const { revision: _revision, ...unpinned } = building;
  expect(changeStatus(unpinned, reader).stop).toBeUndefined();
  const betweenPhases = {
    ...acceptingPreviewBuild,
    steps: [{ ...steps[0], state: "passed" }],
  } as const;
  expect(changeStatus({ ...building, previewBuild: betweenPhases }, reader).build).toMatchObject({
    progress: { number: 1, total: 3 },
  });
});

// witness: packages/client-runtime/src/zerops/buildWords.ts | return step?.phase === undefined ? "" : BUILD_PHASE_WORDS[step.phase]; → return step?.phase === undefined ? "" : step.part;
it("ZV477: A Preview status omits reported part names with one part or several", () => {
  const other = { part: "apistage", phase: "build", state: "passed" } as const;
  for (const reports of [
    steps,
    [...steps, other],
    [
      { ...steps[0], state: "passed" },
      { ...other, state: "started" },
    ],
  ] as const) {
    const { short, sentence } = changeStatus(
      { ...building, previewBuild: { ...acceptingPreviewBuild, steps: reports } },
      reader,
    );
    for (const { part } of reports) {
      expect(short).not.toContain(part);
      expect(sentence).not.toContain(part);
    }
  }
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | return { origin, state: waitingForPreviewStage(build, mate, holder, reader.clock) }; → return { origin, state: waitingForPreviewStage(build, mate, undefined, reader.clock) };
it("ZV478: Offline, a held Preview stage and an unavailable stage retain their different wait reasons", () => {
  const retryAt = "2026-01-15T08:21:00.000Z";
  const stageLock = {
    ...acceptingPreviewBuild,
    state: "queued",
    wait: "stage",
    reason: "stage_lock",
    retryAt,
  } as const;
  const cases = [
    [
      { ...building, ...standingLiterals.acceptingOffline },
      { kind: "offline", mate: reader.mateName },
      reader.mateName,
    ],
    [
      {
        ...building,
        ...standingLiterals.acceptingStage,
        previewBuild: stageLock,
        next: { move: "wait-stage", who: null, on: { repo, number: 12 } },
      },
      { kind: "held", change: "#12" },
      "#12",
    ],
    [
      {
        ...building,
        ...standingLiterals.acceptingStage,
        previewBuild: { ...stageLock, reason: "stage_unavailable" },
      },
      { kind: "retry", at: reader.clock(retryAt) },
      reader.clock(retryAt),
    ],
    [
      { ...building, ...standingLiterals.acceptingUnavailable },
      { kind: "retry", at: reader.clock(retryAt) },
      reader.clock(retryAt),
    ],
  ] as const;
  for (const [change, reason, word] of cases) {
    const status = changeStatus(change, reader);
    expect(status).toMatchObject({ place: "preview", kind: "waiting", build: { reason } });
    expect(status.short).toContain(word);
  }
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const reason = part?.reason ?? build?.reason; → const reason = build?.reason;
it("ZV479: A failed Preview retains the reported phase and refusal and offers Review", () => {
  const part = {
    part: steps[0].part,
    setup: "appdev",
    stage: steps[0].part,
    outcome: "failed",
    phase: steps[0].phase,
    reason: "npm run build exited 1",
  } as const;
  const status = changeStatus(
    {
      ...building,
      ...standingLiterals.failed,
      previewBuild: { ...acceptingPreviewBuild, state: "failed", parts: [part] },
    },
    reader,
  );
  expect(status).toMatchObject({
    place: "preview",
    kind: "failed",
    build: { step: { phase: part.phase }, reason: part.reason },
    press: "Review",
  });
  expect(status.short).toContain(part.reason);
  expect(status.short).not.toContain(part.part);
  expect(status.stop).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | phrase === "ready-stopped" || ((accepting || workBuild) && build?.state === "stopped") → (accepting || workBuild) && build?.state === "stopped"
it("ZV480: A stopped Accept returns to the Draft with no Stop pin", () => {
  const status = changeStatus(
    {
      ...building,
      ...standingLiterals.readyStopped,
      previewBuild: { ...acceptingPreviewBuild, state: "stopped" },
    },
    reader,
  );
  expect(status).toMatchObject({ place: "draft", kind: "stopped" });
  expect(status.stop).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const asks = row?.tone === "asks"; → const asks = row?.tone === "quiet";
it("ZV481: Review stands at the Draft or Preview when HQ asks this reader and stays open for someone else's move", () => {
  expect(changeStatus({ ...draft, ...standingLiterals.ready }, reader)).toMatchObject({
    place: "draft",
    kind: "asks",
    press: "Review",
  });
  expect(changeStatus({ ...draft, ...standingLiterals.mergeableAuthor }, reader)).toMatchObject({
    place: "preview",
    kind: "asks",
    press: "Review",
  });
  const other = changeStatus(
    { ...draft, ...standingLiterals.mergeableReader, next: { move: "merge", who: ["mira"] } },
    reader,
  );
  expect(other).toMatchObject({ place: "preview", kind: "open" });
  expect(other.short).toContain(reader.person("mira"));
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const build = changeOnStage({ mergedSha: change.mergedSha ?? null }, environments, stageScope); → const build = changeOnStage({ mergedSha: change.mergedSha ?? null }, environments, "all");
it("ZV482: A merged change reads the build and failure of its matching Stage deploy", () => {
  const mergedSha = "b".repeat(40);
  const merged = { ...building, state: "merged", mergedSha } as const;
  const job = {
    id: "deploy",
    kind: "deploy",
    service: steps[0].part,
    state: "building",
    sha: mergedSha,
    ref: null,
    cause: "merge",
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: acceptingPreviewBuild.at,
    endedAt: null,
    supersededBy: null,
  } as const satisfies HqJob;
  const stage = { tier: "stage", jobs: [job] } as const;
  expect(changeStatus(merged, reader, [stage])).toMatchObject({
    place: "stage",
    kind: "building",
    press: "See progress",
  });
  const reason = "port 3000 never opened";
  const failed = { ...stage, jobs: [{ ...job, state: "failed", reason }] } as const;
  const status = changeStatus(merged, reader, [failed]);
  expect(status).toMatchObject({ place: "stage", kind: "failed", press: "See why" });
  expect(status.short).toContain(reason);
  expect(status.short).not.toContain(job.service);

  const history = {
    ...stage,
    jobs: [{ ...job, id: "current", sha: "c".repeat(40) }, ...failed.jobs],
  } as const;
  expect(changeStatus(merged, reader, [history])).toMatchObject({ kind: "failed" });
  expect(changeStatus(merged, reader, [history], "current")).toMatchObject({
    place: "stage",
    kind: "arrived",
  });
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const origin = rebuild ? "rebuild" : "accept"; → const origin = "accept" as "accept" | "rebuild";
it("ZV483: A Try reports the accepted version's title, uses different build words and pins Stop to that version", () => {
  const rebuild = {
    ...rebuildingPreviewLiteral,
    title: "Newer work",
    previewBuild: {
      ...acceptingPreviewBuild,
      origin: "rebuild",
      version: rebuildingPreviewLiteral.acceptedVersion.number,
    },
  } as const;
  const status = changeStatus(rebuild, reader);
  expect(status).toMatchObject({
    place: "preview",
    kind: "building",
    stop: { buildId: acceptingPreviewBuild.id, expectedVersion: rebuild.acceptedVersion.number },
  });
  expect(status.short).not.toBe(changeStatus(building, reader).short);
  expect(status.sentence).toContain(rebuild.acceptedVersion.title);
  expect(status.sentence).not.toContain(rebuild.title);
});
