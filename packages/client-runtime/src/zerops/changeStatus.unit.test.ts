import { expect, it } from "vite-plus/test";
import * as Schema from "effect/Schema";
import { HqEnvironmentId } from "@t3tools/contracts";
import { ChangeMetadataResponse, type HqPreview } from "@t3tools/shared/hqChanges";

import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import { stageNoticeEvidence, stageNoticePlacement } from "./__fixtures__/changeNotices.ts";
import { applicationLadder } from "./applicationLadder.ts";
import { changeHolder, changeStageDeployment, changeWorkStatus } from "./changeStatus.ts";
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
  const status = changeWorkStatus(building, reader);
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
  const readerStatus = changeWorkStatus({ ...building, may: [] }, reader);
  expect(readerStatus.stop).toBeUndefined();
  expect(readerStatus.press).toBe("View");
  const { revision: _revision, ...unpinned } = building;
  expect(changeWorkStatus(unpinned, reader).stop).toBeUndefined();
  const betweenPhases = {
    ...acceptingPreviewBuild,
    steps: [{ ...steps[0], state: "passed" }],
  } as const;
  expect(
    changeWorkStatus({ ...building, previewBuild: betweenPhases }, reader).build,
  ).toMatchObject({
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
    const { word, sentence } = changeWorkStatus(
      { ...building, previewBuild: { ...acceptingPreviewBuild, steps: reports } },
      reader,
    );
    for (const { part } of reports) {
      expect(word).not.toContain(part);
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
    const status = changeWorkStatus(change, reader);
    expect(status).toMatchObject({ place: "preview", kind: "waiting", build: { reason } });
    expect(status.sentence).toContain(word);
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
  const status = changeWorkStatus(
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
  expect(status.sentence).toContain(part.reason);
  expect(status.word).not.toContain(part.part);
  expect(status.stop).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | (draft?.kind === "ready" && draft.note === "stopped") || → false ||
it("ZV480: A stopped Accept returns to the Draft with no Stop pin", () => {
  const status = changeWorkStatus(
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

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const { word, waits: asks } = step; → const { word } = step; const asks = facts?.tone === "asks";
it("ZV481: Review stands at the Draft or Preview when HQ asks this reader and stays open for someone else's move", () => {
  expect(
    changeWorkStatus(
      {
        ...draft,
        ...standingLiterals.ready,
        work: {
          key: `c:${repo}:${number}`,
          title: "Work title",
          state: "making",
          stands: null,
          ask: { kind: "accept", since: "2026-01-15T08:15:00Z" },
        },
      },
      reader,
    ),
  ).toMatchObject({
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
    changeWorkStatus(
      {
        ...accepted,
        ...standingLiterals.mergeableAuthor,
        work: {
          key: `c:${repo}:${number}`,
          title: "Work title",
          state: "checked",
          stands: null,
          ask: { kind: "merge", since: "2026-01-15T08:15:00Z" },
        },
      },
      reader,
      { previews },
    ),
  ).toMatchObject({
    place: "preview",
    kind: "asks",
    press: "Review",
  });
  const other = changeWorkStatus(
    { ...accepted, ...standingLiterals.mergeableReader, next: { move: "merge", who: ["mira"] } },
    reader,
    { previews },
  );
  expect(other).toMatchObject({ place: "preview", kind: "open" });
  expect(other.word).toContain(reader.person("mira"));
  const current = changeWorkStatus(
    {
      ...draft,
      ...standingLiterals.ready,
      work: {
        key: `c:${repo}:${number}`,
        title: "Work title",
        state: "making",
        stands: null,
        ask: null,
        mine: true,
      },
    },
    reader,
  );
  expect(current).toMatchObject({ place: "draft", kind: "open" });
  expect(current.press).toBeUndefined();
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
  expect(changeStageDeployment(merged, { ladder, environments: [stage] })).toMatchObject({
    kind: "building",
  });
  const reason = "port 3000 never opened";
  const failed = { ...stage, jobs: [{ ...job, state: "failed", reason }] } as const;
  expect(changeStageDeployment(merged, { ladder, environments: [failed] })).toMatchObject({
    kind: "failed",
    reason,
  });

  const history = {
    ...stage,
    jobs: [{ ...job, id: "current", sha: "c".repeat(40) }, ...failed.jobs],
  } as const;
  expect(changeStageDeployment(merged, { ladder, environments: [history] })).toMatchObject({
    kind: "failed",
  });
  expect(
    changeStageDeployment(merged, { ladder, environments: [history], stageScope: "current" }),
  ).toBeUndefined();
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
  const status = changeWorkStatus(rebuild, reader);
  expect(status).toMatchObject({
    place: "preview",
    kind: "building",
    stop: { buildId: acceptingPreviewBuild.id, expectedVersion: rebuild.acceptedVersion.number },
  });
  expect(status.sentence).not.toBe(changeWorkStatus(building, reader).sentence);
  expect(status.sentence).toContain("on the Preview again");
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
  expect(changeWorkStatus(acceptedChange, reader, { previews }).place).toBe("preview");
  expect(changeWorkStatus(displaced, reader, { previews }).place).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | : OFF_PREVIEW → : ON_PREVIEW
it("ZV490: A mergeable accepted version away from its Preview keeps its merge standing and says where it no longer runs", () => {
  const previews = [{ ...observation, version: accepted.number + 1 }];
  const status = changeWorkStatus(acceptedChange, reader, { previews });
  expect(status.place).toBeUndefined();
  expect(status.word).toBe("checked");
  expect(status.previewNote).toBe("not on the Preview now");
  expect(changeWorkStatus(acceptedChange, reader, { previews: [] }).word).toBe(status.word);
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
    expect(changeStageDeployment(mergedChange, { ladder, environments })).toBeUndefined();
  }
  const environments = [stage];
  const ladder = applicationLadder({ environments });
  expect(changeStageDeployment(mergedChange, { ladder, environments })).toMatchObject({
    kind: "live",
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
      changeStageDeployment(change, stageNoticePlacement([{ ...job, state, reason }])),
    ).toMatchObject({ kind: "failed", reason });
  }
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts |     const id = userId !== undefined && who.includes(userId) ? userId : who[0]; →     const id = who[0];
it("ZV520: A change's move is held by the reader where it asks them, else by the first person HQ names next — the reader where it names them among others — else by its Mate while HQ names it or its Draft is in the making, and by nobody once merged, live or ended or while any merger or an Owner or Admin may move it; breaks: a row shows a colleague's face where the move is the reader's, or a merged change still shows someone holding it", () => {
  const reader = {
    userId: "u-mara",
    person: (id: string) => ({ "u-rhea": "Rhea", "u-ivo": "Ivo" })[id],
  };
  const held = (
    next: Parameters<typeof changeHolder>[0]["next"],
    state: Parameters<typeof changeHolder>[0]["state"],
    asks = false,
  ) => changeHolder({ next, state }, reader, asks);
  expect(held({ who: ["u-rhea"], move: "accept" }, "making", true)).toEqual({
    kind: "person",
    userId: "u-mara",
    name: "you",
  });
  expect(held({ who: ["u-rhea"], move: "accept" }, "making")).toEqual({
    kind: "person",
    userId: "u-rhea",
    name: "Rhea",
  });
  expect(held({ who: ["u-ivo", "u-mara"], move: "merge" }, "checked")).toEqual({
    kind: "person",
    userId: "u-mara",
    name: "you",
  });
  expect(held({ who: "mate", move: "merge-main" }, "checked")).toEqual({ kind: "mate" });
  expect(held(null, "making")).toEqual({ kind: "mate" });
  expect(held(null, "checked")).toEqual({ kind: "nobody" });
  expect(held({ who: "mergers", move: "merge" }, "checked")).toEqual({
    kind: "nobody",
    words: "Waits for a merger",
  });
  expect(held({ who: "structure-writers", move: "merge" }, "checked")).toEqual({
    kind: "nobody",
    words: "Waits for an Owner or Admin",
  });
  expect(held({ who: ["u-rhea"], move: "merge" }, "merged", true)).toEqual({ kind: "nobody" });
  expect(held(null, "live")).toEqual({ kind: "nobody" });
  expect(held(null, "ended")).toEqual({ kind: "nobody" });
});
