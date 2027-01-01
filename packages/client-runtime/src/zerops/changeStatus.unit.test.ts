import { previewBuildTitle } from "./changeStatus.ts";
import { handCheck } from "./__fixtures__/acceptingPreviewBuild.ts";
import { expect, it } from "vite-plus/test";
import { HqEnvironmentId } from "@t3tools/contracts";

import { acceptingPreviewBuild } from "./__fixtures__/acceptingPreviewBuild.ts";
import { stageNoticeEvidence, stageNoticePlacement } from "./__fixtures__/changeNotices.ts";
import { applicationLadder } from "./applicationLadder.ts";
import { changeStageDeployment, statusOfWork } from "./changeStatus.ts";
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
it("ZV476: An accepting Draft's Preview status carries the reported step and its phase count", () => {
  const status = statusOfWork(building, reader);
  expect(status).toMatchObject({
    place: "preview",
    kind: "building",
    build: {
      step: { part: steps[0].part, phase: steps[0].phase },
      progress: { number: 1, total: 3 },
    },
    press: "View",
  });
  const betweenPhases = {
    ...acceptingPreviewBuild,
    steps: [{ ...steps[0], state: "passed" }],
  } as const;
  expect(statusOfWork({ ...building, previewBuild: betweenPhases }, reader).build).toMatchObject({
    progress: { number: 1, total: 3 },
  });
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts |       word: now.label, →       word: `${now.label} ${change.previewBuild?.steps?.[0]?.part}`,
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
    const { word, sentence } = statusOfWork(
      { ...building, previewBuild: { ...acceptingPreviewBuild, steps: reports } },
      reader,
    );
    for (const { part } of reports) {
      expect(word).not.toContain(part);
      expect(sentence).not.toContain(part);
    }
  }
});

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | const line = host?.stopped → const line = false
it("ZV-DRAFTSTOPPED: An Accept HQ holds for its Mate's link says its Mate is stopped where Zerops lists that Mate stopped, and offline only where it is not; breaks: a stopped Mate's Draft says its Mate is offline forever, as if it would come back on its own", () => {
  const change = {
    ...building,
    ...standingLiterals.acceptingOffline,
    previewBuild: { ...acceptingPreviewBuild, check: handCheck("mate_offline", "queued") },
  };
  const stopped = statusOfWork(change, { ...reader, mate: { id: "theo", stopped: true } });
  expect(stopped.build).toEqual({ kind: "waiting", reason: { kind: "stopped", mate: "Theo" } });
  expect(stopped.sentence).toContain("Theo is stopped");
  expect(stopped.sentence).not.toContain("offline");
  expect(statusOfWork(change, reader).build).toEqual({
    kind: "waiting",
    reason: { kind: "offline", mate: "Theo" },
  });
});

// witness: packages/client-runtime/src/zerops/work/checkWords.ts | first?.reason ?? build.reason → build.reason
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
  const status = statusOfWork(
    {
      ...building,
      ...standingLiterals.failed,
      previewBuild: {
        ...acceptingPreviewBuild,
        state: "failed",
        check: handCheck("failed", "build"),
        parts: [part],
      },
    },
    reader,
  );
  expect(status).toMatchObject({
    place: "preview",
    kind: "failed",
    build: { step: { phase: part.phase }, reason: part.reason },
    press: "Review",
  });
  expect(status.build).toMatchObject({ reason: part.reason });
  expect(status.word).toBe(`${part.part} didn’t build`);
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | ended || now.word === "ready-stopped" → ended
it("ZV480: A stopped Accept returns to the Draft", () => {
  const status = statusOfWork(
    {
      ...building,
      ...standingLiterals.readyStopped,
      previewBuild: {
        ...acceptingPreviewBuild,
        check: handCheck("stopped", "by_person"),
        state: "stopped",
      },
    },
    reader,
  );
  expect(status).toMatchObject({ place: "draft", kind: "stopped" });
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | change.asks === true && → true &&
it("ZV481: Review stands at the Draft or Preview when HQ asks this reader and stays open for someone else's move", () => {
  expect(
    statusOfWork(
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
    copyAt: "preview",
  } as const;
  expect(
    statusOfWork(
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
  const other = statusOfWork(
    { ...accepted, ...standingLiterals.mergeableReader, next: { move: "merge", who: ["mira"] } },
    reader,
  );
  expect(other).toMatchObject({ place: "preview", kind: "open" });
  expect(other.word).toContain(reader.person("mira"));
  const current = statusOfWork(
    {
      ...draft,
      ...standingLiterals.ready,
      asks: false,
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

// witness: packages/client-runtime/src/zerops/changeStatus.ts | version.title → change.title
it("ZV483: A Try reports the accepted version's title and uses different build words", () => {
  const rebuild = {
    ...rebuildingPreviewLiteral,
    title: "Newer work",
    previewBuild: {
      ...acceptingPreviewBuild,
      origin: "rebuild",
      check: handCheck("checking_again", "taken", true, "Checking again"),
      version: rebuildingPreviewLiteral.acceptedVersion.number,
    },
  } as const;
  const status = statusOfWork(rebuild, reader);
  expect(status).toMatchObject({
    place: "preview",
    kind: "building",
  });
  expect(status.sentence).not.toBe(statusOfWork(building, reader).sentence);
  expect(status.sentence).toContain("Checking again");
  expect(previewBuildTitle(rebuild)).toBe(rebuild.acceptedVersion.title);
  expect(status.sentence).not.toContain(rebuild.title);
});

/** An accepted change whose open copy runs on its preview, by its runs' own slot. */
const acceptedChange = { ...sitesStandingLiterals.version.change, copyAt: "preview" } as const;
const devOpen = {
  slot: "dev",
  address: "https://webpool-2.example.test",
  state: "running",
} as const;

// witness: packages/client-runtime/src/zerops/changeStatus.ts | change.copyAt === "preview"; → change.copyAt !== undefined;
it("ZV489: An accepted change stands at its preview only while HQ's open copy runs on that preview; breaks: a change whose newer work stopped its preview says it runs there", () => {
  expect(statusOfWork(acceptedChange, reader).place).toBe("preview");
  expect(
    statusOfWork({ ...acceptedChange, open: devOpen, copyAt: "draft" }, reader).place,
  ).toBeUndefined();
  expect(
    statusOfWork({ ...acceptedChange, open: null, copyAt: undefined }, reader).place,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/changeStatus.ts | change.open?.address != null && → true &&
it("ZV490: A mergeable accepted version HQ offers to open somewhere else than its Preview keeps its merge standing and says it no longer runs there; with nothing to open, as after a passed check before its Mate reports the preview, it says nothing of it; breaks: a check that just passed reads as not on the Preview", () => {
  const status = statusOfWork({ ...acceptedChange, open: devOpen, copyAt: "draft" }, reader);
  expect(status.place).toBeUndefined();
  expect(status.word).toBe(statusOfWork(acceptedChange, reader).word);
  expect(status.previewNote).not.toBe(statusOfWork(acceptedChange, reader).previewNote);
  expect(status.previewNote).toBeDefined();
  expect(
    statusOfWork({ ...acceptedChange, open: null, copyAt: undefined }, reader).previewNote,
  ).toBeUndefined();
  const runsUnaddressed = { ...devOpen, slot: null, address: null, state: null };
  expect(
    statusOfWork({ ...acceptedChange, open: runsUnaddressed, copyAt: "preview" }, reader)
      .previewNote,
  ).toBeUndefined();
  const { open: _open, ...unsaid } = acceptedChange;
  expect(statusOfWork(unsaid, reader).previewNote).toBeUndefined();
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

// witness: packages/client-runtime/src/zerops/stageMarks.ts | job.failedAt === undefined ? (deployWhy(job) ?? null) : SKIPPED_AFTER_FAILURE → SKIPPED_AFTER_FAILURE
it("ZV474: A skipped Stage deploy keeps its own reason unless HQ names a previous failure.", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  const reason = "The service has no source.";
  const skipped = { ...job, state: "skipped", reason } as const;
  expect(changeStageDeployment(change, stageNoticePlacement([skipped]))).toMatchObject({
    kind: "failed",
    reason,
  });
});

// witness: packages/client-runtime/src/zerops/stageMarks.ts | job.failedAt === undefined ? (deployWhy(job) ?? null) : SKIPPED_AFTER_FAILURE → job.reason
it("ZV-SKIPPED-CLOCKLESS: A change's status says a skipped deploy's failure without HQ's UTC clock; breaks: a person reads another zone's time", () => {
  const { failed: change } = stageNoticeEvidence.changes;
  const { failed: job } = stageNoticeEvidence.jobs;
  const skipped = {
    ...job,
    state: "skipped",
    reason: "its deploy failed at 2026-12-01 21:14 UTC; Run again to retry",
    failedAt: "2026-12-01T21:14:00Z",
  } as const;
  expect(changeStageDeployment(change, stageNoticePlacement([skipped]))).toMatchObject({
    kind: "failed",
    reason: "its deploy failed; Run again to retry",
  });
});
