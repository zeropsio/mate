import { expect, it } from "vite-plus/test";
import { HqEnvironmentId } from "@t3tools/contracts";

import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import { stageNoticeEvidence, stageNoticePlacement } from "./__fixtures__/changeNotices.ts";
import { applicationLadder } from "./applicationLadder.ts";
import { changeStageDeployment, changeWorkStatus } from "./changeStatus.ts";
import type { HqJob } from "./hq/environments.ts";
import {
  changeNoticeLiterals,
  rebuildingPreviewLiteral,
  sitesStandingLiterals,
  standingLiterals,
} from "./standingLiterals.ts";

const reader = {
  mateName: "Theo",
  person: (id: string) => (id === "mira" ? "Mira" : undefined),
  clock: (at: string) => at.slice(11, 16),
};

const { repos, number, steps } = acceptingPreviewBuild;
const [{ repo, head }] = repos;
const revision = { heads: { [repo]: head }, text: "draft-text", state: "ready" } as const;
const draft = { number, title: "About us", state: "open", revision } as const;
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
    stop: {
      buildId: acceptingPreviewBuild.id,
      expectedHeads: { [repo]: head },
      expectedText: revision.text,
    },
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

// witness: packages/client-runtime/src/zerops/changeStatus.ts | if (build?.wait === "unavailable" || build?.retryAt !== undefined) { → if (build?.retryAt !== undefined) {
it("ZV478: Offline, a taken build waiting on a preview that did not answer and an unavailable Acceptance retain their different wait reasons", () => {
  const retryAt = "2026-01-15T08:21:00.000Z";
  const cases = [
    [
      { ...building, ...standingLiterals.acceptingOffline },
      { kind: "offline", mate: reader.mateName },
      reader.mateName,
    ],
    [
      { ...building, previewBuild: { ...acceptingPreviewBuild, wait: "unavailable" } },
      { kind: "retry", mate: reader.mateName },
      "did not answer",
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
    repo,
    part: steps[0].part,
    setup: "appdev",
    role: "changed",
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

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const origin: PreviewBuildOrigin = rebuild ? "rebuild" : describe ? "describe" : "accept"; → const origin: PreviewBuildOrigin = rebuild ? "rebuild" : "accept";
it("ZV-STAGECHECK: A Draft HQ checks on its stage reads Checking on the Preview with Stop while the check builds, waits as an Accept's does, and once it failed says it did not pass its build check with the reason; breaks: a person reads that their Draft is being put on the Preview as if they had accepted it, or the failure reads as a refused Accept", () => {
  // HQ's stage check: no Acceptance, no version.
  const check = { ...acceptingPreviewBuild, origin: "describe" } as const;
  const checking = changeWorkStatus(
    { ...draft, ...standingLiterals.checkingBuilding, previewBuild: check },
    reader,
  );
  const offline = changeWorkStatus(
    { ...draft, ...standingLiterals.checkingOffline, previewBuild: check },
    reader,
  );
  const reason = "gunicorn: command not found";
  const failed = changeWorkStatus(
    {
      ...draft,
      ...standingLiterals.stageCheckFailed,
      previewBuild: { ...check, state: "failed", reason },
    },
    reader,
  );
  expect([
    checking.kind,
    checking.sentence.startsWith('Checking "Change #1" on the Preview'),
    checking.press,
    offline.build,
    failed.kind,
    failed.sentence.startsWith('"Change #1" did not pass its build check'),
    failed.sentence.includes(reason),
  ]).toEqual([
    "building",
    true,
    "Stop",
    { kind: "waiting", reason: { kind: "offline", mate: reader.mateName } },
    "failed",
    true,
    true,
  ]);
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
          key: `c:${number}`,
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
  const accepted = {
    ...draft,
    acceptedVersion,
    open: { slot: "preview", address: "https://appc12.example.test", state: "running" },
  } as const;
  expect(
    changeWorkStatus(
      {
        ...accepted,
        ...standingLiterals.mergeableAuthor,
        work: {
          key: `c:${number}`,
          title: "Work title",
          state: "checked",
          stands: null,
          ask: { kind: "merge", since: "2026-01-15T08:15:00Z" },
        },
      },
      reader,
    ),
  ).toMatchObject({
    place: "preview",
    kind: "asks",
    press: "Review",
  });
  const other = changeWorkStatus(
    { ...accepted, ...standingLiterals.mergeableReader, next: { move: "merge", who: ["mira"] } },
    reader,
  );
  expect(other).toMatchObject({ place: "preview", kind: "open" });
  expect(other.word).toContain(reader.person("mira"));
  const current = changeWorkStatus(
    {
      ...draft,
      ...standingLiterals.ready,
      work: {
        key: `c:${number}`,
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
  const merged = { ...building, state: "merged", repos: [{ repo, mergedSha }] } as const;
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

// witness: packages/client-runtime/src/zerops/changeStatus.ts | const origin: PreviewBuildOrigin = rebuild ? "rebuild" : describe ? "describe" : "accept"; → const origin: PreviewBuildOrigin = describe ? "describe" : "accept";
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

const acceptedChange = sitesStandingLiterals.version.change;
const devOpen = {
  slot: "dev",
  address: "https://webpool-2.example.test",
  state: "running",
} as const;

// witness: packages/client-runtime/src/zerops/changeStatus.ts | change.open?.slot === "preview"; → change.open != null;
it("ZV489: An accepted change stands at its preview only while HQ's open is that preview; breaks: a change whose newer work stopped its preview says it runs there", () => {
  expect(changeWorkStatus(acceptedChange, reader).place).toBe("preview");
  expect(changeWorkStatus({ ...acceptedChange, open: devOpen }, reader).place).toBeUndefined();
  expect(changeWorkStatus({ ...acceptedChange, open: null }, reader).place).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | mergeable && change.open != null ? (onPreview ? ON_PREVIEW : OFF_PREVIEW) : undefined; → mergeable && change.open !== undefined ? (onPreview ? ON_PREVIEW : OFF_PREVIEW) : undefined;
it("ZV490: A mergeable accepted version HQ offers to open somewhere else than its Preview keeps its merge standing and says it no longer runs there; with nothing to open, as after a passed check before its Mate reports the preview, it says nothing of it; breaks: a check that just passed reads as not on the Preview", () => {
  const status = changeWorkStatus({ ...acceptedChange, open: devOpen }, reader);
  expect(status.place).toBeUndefined();
  expect(status.word).toBe(changeWorkStatus(acceptedChange, reader).word);
  expect(status.previewNote).not.toBe(changeWorkStatus(acceptedChange, reader).previewNote);
  expect(status.previewNote).toBeDefined();
  expect(changeWorkStatus({ ...acceptedChange, open: null }, reader).previewNote).toBeUndefined();
  const { open: _open, ...unsaid } = acceptedChange;
  expect(changeWorkStatus(unsaid, reader).previewNote).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | environments?.filter(({ id }) => mainStages.some((stage) => stage.id === id)), → environments,
it("ZV601: A merged change names Stage only for a matching deploy to a Stage that follows main", () => {
  const mergedChange = changeNoticeLiterals.merged;
  const stage = {
    id: HqEnvironmentId.make("stage"),
    tier: "stage",
    sources: ["main"],
    jobs: [{ ...stageNoticeEvidence.jobs.live, sha: mergedChange.repos[0]!.mergedSha, ref: null }],
  } as const;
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
