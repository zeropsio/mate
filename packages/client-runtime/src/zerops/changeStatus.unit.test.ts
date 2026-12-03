import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { HqEnvironmentId } from "@t3tools/contracts";
import { ChangeMetadataResponse, type HqPreview } from "@t3tools/shared/hqChanges";
import type { ReleasePosition } from "@t3tools/shared/hqRelease";

import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import { stageNoticeEvidence, stageNoticePlacement } from "./__fixtures__/changeNotices.ts";
import { applicationLadder } from "./applicationLadder.ts";
import { changeStatus } from "./changeStatus.ts";
import { WORK_STATE_WORDS } from "./phaseWords.ts";
import type { HqJob } from "./hq/environments.ts";
import { changeReleaseStanding } from "./releaseStanding.ts";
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
  const { acceptedVersion } = rebuildingPreviewLiteral;
  const accepted = { ...draft, acceptedVersion };
  const previews = [
    { kind: "version", repo, part: steps[0].part, number, version: acceptedVersion.number },
  ] as const;
  expect(
    changeStatus({ ...accepted, ...standingLiterals.mergeableAuthor }, reader, { previews }),
  ).toMatchObject({
    place: "preview",
    kind: "asks",
    press: "Review",
  });
  const other = changeStatus(
    { ...accepted, ...standingLiterals.mergeableReader, next: { move: "merge", who: ["mira"] } },
    reader,
    { previews },
  );
  expect(other).toMatchObject({ place: "preview", kind: "open" });
  expect(other.short).toContain(reader.person("mira"));
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | stageScope, → "all",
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
  const stage = {
    id: HqEnvironmentId.make("stage"),
    tier: "stage",
    sources: ["main"],
    jobs: [job],
  } as const;
  const ladder = applicationLadder({ environments: [stage] });
  expect(changeStatus(merged, reader, { ladder, environments: [stage] })).toMatchObject({
    place: "stage",
    kind: "building",
    press: "See progress",
  });
  const reason = "port 3000 never opened";
  const failed = { ...stage, jobs: [{ ...job, state: "failed", reason }] } as const;
  const status = changeStatus(merged, reader, { ladder, environments: [failed] });
  expect(status).toMatchObject({ place: "stage", kind: "failed", press: "See why" });
  expect(status.short).toContain(reason);
  expect(status.short).not.toContain(job.service);

  const history = {
    ...stage,
    jobs: [{ ...job, id: "current", sha: "c".repeat(40) }, ...failed.jobs],
  } as const;
  expect(changeStatus(merged, reader, { ladder, environments: [history] })).toMatchObject({
    kind: "failed",
  });
  expect(
    changeStatus(merged, reader, { ladder, environments: [history], stageScope: "current" }),
  ).toEqual({
    phase: "merged",
    kind: "arrived",
    short: "merged",
    sentence: 'Merged "About us"',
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

const decodeChangeMetadata = Schema.decodeUnknownSync(ChangeMetadataResponse);
const recordedChange = (name: "change.accepted" | "change.merged") =>
  decodeChangeMetadata(
    recordedValue("GET /api/apps/:appId/changes/:repo/:n/metadata 200", `mate-hq/${name}`),
  ).change;

const acceptedChange = recordedChange("change.accepted");
const accepted = acceptedChange.acceptedVersion!;
const observation = {
  kind: "version",
  repo: acceptedChange.repo,
  part: acceptedChange.previewBuild!.parts![0]!.part,
  number: acceptedChange.number,
  version: accepted.number,
} satisfies HqPreview;

// witness: packages/client-runtime/src/zerops/changeStatus.ts | part.number === change.number && → part.number !== undefined &&
it("ZV489: An Acceptance claims Preview only for the change and version HQ observes on this Mate", () => {
  const displaced = { ...acceptedChange, number: acceptedChange.number + 1 };
  const previews = [
    { ...observation, repo: "another-repository", number: displaced.number },
    {
      ...observation,
      part: "another-part",
      number: displaced.number,
      version: accepted.number + 1,
    },
    observation,
  ];
  expect(changeStatus(acceptedChange, reader, { previews }).place).toBe("preview");
  expect(changeStatus(displaced, reader, { previews }).place).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | ? `ready to merge · ${previewNote}` → ? "ready to merge"
it("ZV490: A mergeable accepted version away from its Preview keeps its merge standing and says where it no longer runs", () => {
  const previews = [{ ...observation, version: accepted.number + 1 }];
  const status = changeStatus(acceptedChange, reader, { previews });
  expect(status.place).toBeUndefined();
  expect(status.short).toBe("ready to merge · not on the Preview now");
  expect(changeStatus(acceptedChange, reader, { previews: [] }).short).toBe(status.short);
});

const mergedChange = recordedChange("change.merged");
const stage = {
  id: HqEnvironmentId.make("stage"),
  tier: "stage",
  sources: ["main"],
  jobs: [{ ...stageNoticeEvidence.jobs.live, sha: mergedChange.mergedSha, ref: null }],
} as const;

// witness: packages/client-runtime/src/zerops/changeStatus.ts | environments?.filter(({ id }) => mainStages.some((stage) => stage.id === id)), → environments,
it("ZV492: A merged change names Stage only for a matching deploy to a Stage that follows main", () => {
  const draftStage = { ...stage, sources: ["mate-project"] };
  for (const environments of [[], [draftStage]]) {
    const ladder = applicationLadder({ environments });
    const status = changeStatus(mergedChange, reader, { ladder, environments });
    expect(status.place).toBeUndefined();
    expect(status.short).toBe("merged");
  }
  const environments = [stage];
  const ladder = applicationLadder({ environments });
  expect(changeStatus(mergedChange, reader, { ladder, environments })).toMatchObject({
    place: "stage",
    build: { kind: "live" },
  });
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | place: "production", → place: "stage",
it("ZV501: A standing line reads its work phase independently of the place where a copy runs", () => {
  const environments = [stage];
  const ladder = applicationLadder({ environments });
  const statuses = [
    changeStatus(draft, reader),
    changeStatus(acceptedChange, reader, { previews: [observation] }),
    changeStatus(mergedChange, reader, { ladder, environments }),
    changeStatus({ ...mergedChange, release: "live", liveIn: "v1.8.0" }, reader),
  ];
  expect(statuses.map(({ phase }) => WORK_STATE_WORDS[phase])).toEqual([
    "Working on",
    "Checked",
    "Merged",
    "Live",
  ]);
  expect(statuses.map(({ place }) => place)).toEqual(["draft", "preview", "stage", "production"]);
  const accepting = changeStatus(building, reader);
  expect([accepting.phase, accepting.place]).toEqual(["making", "preview"]);
  const offPreview = changeStatus(acceptedChange, reader, { previews: [] });
  expect([offPreview.phase, offPreview.place]).toEqual(["checked", undefined]);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | build.kind === "live" && releaseWait !== undefined ? releaseWait : shortBuildWords(input) → build.kind === "live" ? "waits for a release" : shortBuildWords(input)
it("ZV493: A deployed merge with no production through Mate never waits for a release", () => {
  const position: ReleasePosition = {
    repo: mergedChange.repo,
    number: mergedChange.number,
    stage: true,
    production: [],
  };
  const release = changeReleaseStanding(position);
  expect(release).toBe("final");
  const environments = [stage];
  const ladder = applicationLadder({ environments });
  expect(
    changeStatus({ ...mergedChange, release }, reader, { ladder, environments }),
  ).toMatchObject({
    place: "stage",
    short: "deployed",
  });
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | return { kind: "failed", step: { part }, reason: job.reason, job }; → return { kind: "failed", step: { part }, reason: job.state === "unresolved" ? null : job.reason, job };
it("ZV474: Stage jobs that HQ skips or leaves unresolved report their own reason on the change's status.", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  for (const [state, reason] of [
    ["skipped", "its deploy failed at 2026-12-01T21:14:00Z; Run again to retry"],
    ["unresolved", "A person must inspect the original handle in Zerops"],
  ] as const) {
    expect(
      changeStatus(change, reader, stageNoticePlacement([{ ...job, state, reason }])),
    ).toMatchObject({ place: "stage", kind: "failed", build: { kind: "failed", reason } });
  }
});
