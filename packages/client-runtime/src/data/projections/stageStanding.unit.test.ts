import { applicationPlaceFacts, chipWords } from "./place/placeLine.ts";
import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import type { EnvironmentServiceState } from "../../zerops/groupRows.ts";
import type { HqJob } from "../../zerops/hq/environments.ts";
import { buildWords } from "../../zerops/buildWords.ts";
import { releaseReview } from "../../zerops/reviewVerdict.ts";
import { otherVersions, otherVersionWords } from "../../zerops/serviceRun.ts";
import { changeOnStage } from "../../zerops/stageMarks.ts";
import { stageLine } from "../../zerops/work/stageLine.ts";
import {
  stageCoversRelease,
  stageMarks,
  stageStanding,
  stageStandings,
  workStageMark,
} from "./stageStanding.ts";

type Flow = NonNullable<Parameters<typeof stageStanding>[0]>;

const head = "a".repeat(40);
const place = HqEnvironmentId.make("stage");
const board = { kind: "board", canAdd: true } as const;
const release = { kind: "release", canAdd: true } as const;

const live: HqJob = {
  id: "1",
  kind: "deploy",
  service: "web",
  sha: head,
  ref: "main",
  state: "live",
  cause: "merge",
  reason: null,
  appVersionId: "v1",
  processId: null,
  requestedBy: null,
  at: "2026-12-29T08:00:00Z",
  endedAt: "2026-12-29T08:05:00Z",
  supersededBy: null,
};

const web = (over: Partial<EnvironmentServiceState> = {}): EnvironmentServiceState => ({
  hostname: "web",
  repository: "app",
  activeVersionId: "v1",
  deploy: { latest: live, live },
  ...over,
});

function flowOf(
  services: ReadonlyArray<EnvironmentServiceState>,
  over: { readonly sources?: ReadonlyArray<string> } = {},
) {
  const stage = {
    id: place,
    tier: "stage",
    target: { kind: "zerops", projectId: ProjectId.make("stage-project") },
    keyHeld: true,
    keyInvalid: false,
    sources: over.sources ?? ["main"],
    services,
  };
  return {
    ladder: {
      stageHeld: true,
      mainStages: over.sources === undefined ? [stage] : [],
      production: "present",
    },
    environmentInputs: [stage],
    stageEnvironments: [],
    merged: [],
    repos: [{ name: "app", mainHead: head }],
    release: { entries: [], contents: [moved] },
  } as unknown as Flow & NonNullable<Parameters<typeof stageCoversRelease>[0]>;
}

const moved = {
  repository: "app",
  services: ["web"],
  commits: [{ sha: head, subject: "Ship it" }],
};
const said = (flow: Flow) => {
  const standing = stageStanding(flow, undefined);
  return [stageLine(standing, board)?.text, stageLine(standing, release)?.text];
};

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | run.map(([hostname, runs]) => [hostname, runCommit(runs)]) → environment.services.map((service) => [service.hostname, service.deploy?.live?.sha ?? undefined])
it("PJ-STAGEHANDMADE: When a service runs a different version, Stage compares it with the last recorded version and leaves the merged change off Stage", () => {
  const byHand = flowOf([web({ activeVersionId: "v0", appVersionName: "main bbbbbbb" })]);
  expect(said(byHand)).toEqual([
    "web runs bbbbbbb, not aaaaaaa, the last version recorded as live",
    "On Stage, web runs bbbbbbb, not aaaaaaa, the last version recorded as live.",
  ]);
  expect(stageCoversRelease(byHand)).toBe(false);
  const marks = (services: ReadonlyArray<EnvironmentServiceState>) => [
    ...stageMarks({ contents: [moved], stage: stageStandings({ services }) }).values(),
  ];
  expect(marks([web({ activeVersionId: "v0" })])).toEqual(["none"]);
  const building = { ...live, id: "2", sha: "c".repeat(40), state: "building" } as const;
  expect(marks([web({ deploy: { latest: building, live } })])).toEqual(["on-stage"]);
  expect(said(flowOf([web()]))).toEqual(["runs the merged code", "Stage runs the merged code."]);
});

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | ...(follows === undefined ? {} : { branches: follows }), →
it("PJ-STAGEBYHAND-BRANCH: A Stage that follows a branch says its by-hand version too, names every such service, and builds its branch once a deploy runs; breaks: it reads as following the branch it does not run", () => {
  const put = { activeVersionId: "v0" };
  const flow = flowOf([web(put), web({ ...put, hostname: "api" })], { sources: ["demo"] });
  const line = (state: GroupFlowStop["state"]) =>
    stageLine(
      stageStanding(flow, undefined, {
        stop: { id: place, state } as unknown as GroupFlowStop,
        lines: undefined,
      }).standing,
      board,
    );
  expect(line("deployed")?.text).toBe(
    "web runs another version than aaaaaaa and api runs another version than aaaaaaa, the last version recorded as live",
  );
  expect(line("deploying")).toMatchObject({ tone: "busy", text: "building demo" });
});

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | if (madeAgain) return undefined; →
it("PJ-STAGEMADEAGAIN: A Stage service made again since its deploy leaves the works HQ lists on Stage unsaid; breaks: an empty Stage reads as running them", () => {
  const work = {
    answer: { release: { carries: ["c:1"] }, live: { tag: "v1.0.0" } },
    rows: new Map([["c:1", { stands: { stage: true }, busy: [], failed: [] }]]),
  } as unknown as Parameters<typeof stageStanding>[1];
  expect(stageStanding(flowOf([web({ activeVersionId: null })]), work)).toBeUndefined();
  expect(stageStanding(flowOf([web()]), work)).toMatchObject({ kind: "ahead" });
});

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | const recorded = !runsLastLive(stage.services); → const recorded = false;
it("PJ-STAGERECORDED: A Stage not read in Zerops says what Mate last put live, never that it runs it; breaks: HQ's record reads as what Zerops runs", () => {
  const recorded = web({ activeVersionId: undefined });
  expect(said(flowOf([recorded]))).toEqual([
    "the merged code, last put live by Mate",
    "The merged code was last put live on Stage by Mate.",
  ]);
  expect(stageCoversRelease(flowOf([recorded]))).toBeUndefined();
  const marks = stageMarks({ contents: [moved], stage: stageStandings({ services: [recorded] }) });
  expect([...marks.values()]).toEqual(["went-on-stage"]);
});

// witness: packages/client-runtime/src/zerops/serviceRun.ts | return put.length > 0 && put.every((service) => serviceRun(service).kind === "ours"); → return put.length > 0;
it("PJ-STAGEONEANSWER: The place, the project, the change and the release sheet say one answer of a Stage that runs an older version of ours, a foreign one, or is not read; breaks: a change reads on Stage beside a place that says Stage runs another version", () => {
  const v42: HqJob = { ...live, id: "42", ref: "v0.0.42", appVersionId: "id42" };
  const v41 = { activeVersionId: "id41", appVersionName: "v0.0.41" };
  const put = { deploy: { latest: v42, live: v42 } };
  const answers = (over: Partial<EnvironmentServiceState>) => {
    const service = web({ ...put, ...over });
    const flow = flowOf([service]);
    const change = changeOnStage({ repos: [{ mergedSha: head }] }, [
      { tier: "stage", jobs: [v42], services: [service] },
    ]);
    const mark = workStageMark(
      { change: 7, stands: { stage: true }, busy: [], failed: [] } as unknown as Parameters<
        typeof workStageMark
      >[0],
      flow,
    );
    const others = otherVersions([service]);
    return {
      place: others.length === 0 ? undefined : otherVersionWords(others),
      project: said(flow)[0],
      change:
        change === undefined || change.kind === "not-known"
          ? undefined
          : buildWords({ place: "stage", title: "Ship it", state: change }).title,
      release: releaseReview({
        tag: "v0.0.43",
        gate: { allowed: true },
        permission: { allowed: true },
        changes: 1,
        onStage: {
          total: 1,
          running: mark === "on-stage" ? 1 : 0,
          went: mark === "went-on-stage" ? 1 : 0,
        },
        services: ["web"],
        replaces: { kind: "release", tag: "v0.0.42" },
        outcome: { kind: "none" },
        now: 0,
      } as unknown as Parameters<typeof releaseReview>[0]).verdict.why,
    };
  };
  const went = { change: '"Ship it" went on Stage', release: "It went on Stage" };
  const other = (words: string) => ({ place: words, project: words, ...went });
  expect(answers(v41)).toEqual(
    other("web runs v0.0.41, not v0.0.42, the last version recorded as live"),
  );
  expect(answers({ activeVersionId: "foreign", appVersionName: undefined })).toEqual(
    other("web runs another version than v0.0.42, the last version recorded as live"),
  );
  // Zerops not read yet: only HQ's record speaks. A reader who may not see the Stage: PJ-STAGEHIDDEN.
  expect(answers({ activeVersionId: undefined })).toEqual({
    place: undefined,
    project: "the merged code, last put live by Mate",
    ...went,
  });
  expect(answers({ activeVersionId: "id42" })).toEqual({
    place: undefined,
    project: "runs the merged code",
    change: '"Ship it" is on Stage',
    release: "Stage runs it",
  });
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | run.kind === "recorded" → run.kind === "untold"
it("PJ-PLACE-RECORDED: The Stage line distinguishes HQ’s last deploy from an empty replacement service", () => {
  const said = (activeVersionId: string | null | undefined) => {
    const flow = flowOf([web({ activeVersionId })]);
    const chip = applicationPlaceFacts({
      flow: {
        production: { kind: "absent" },
        stages: [
          {
            id: place,
            name: "Stage",
            source: "main",
            state: "deployed",
            version: undefined,
            served: undefined,
            addresses: [],
          },
        ],
        creatingStages: [],
        main: { head: undefined, hasCode: true, notLive: 0, notLiveAtLeast: false },
      },
      itemOf: () => ({ status: "ACTIVE", services: { deployedAt: undefined, statuses: [] } }),
      nameOf: (stop) => stop.name,
      deploymentOf: () => undefined,
      releases: { releasesRead: "answered", environmentInputs: flow.environmentInputs },
      releaseFailed: false,
      untold: [],
    }).stages;
    return chip && chipWords(chip);
  };
  expect(said(undefined)).toContain("last put live by Mate");
  expect(said(null)).toContain("Not deployed yet");
  expect(said("v1")).toContain("Running");
});
