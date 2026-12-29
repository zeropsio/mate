import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import type { EnvironmentServiceState } from "../../zerops/groupRows.ts";
import type { HqJob } from "../../zerops/hq/environments.ts";
import { stageLine } from "../../zerops/work/stageLine.ts";
import { stageCoversRelease, stageMarks, stageStanding, stageStandings } from "./stageStanding.ts";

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
  over: { readonly sources?: ReadonlyArray<string>; readonly withheld?: true } = {},
) {
  const stage = {
    id: place,
    tier: "stage",
    target: { kind: "zerops", projectId: ProjectId.make("stage-project") },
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
    ...(over.withheld === undefined ? {} : { withheldProjects: ["stage-project"] }),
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

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | runCommit(serviceRun(service))] → service.deploy?.live?.sha ?? undefined]
it("PJ-STAGEHANDMADE: A Stage service whose version somebody changed in Zerops is said to run a version Mate did not deploy, and no change reads on Stage there; breaks: the Stage reads as running the merged code while Zerops runs another", () => {
  const byHand = flowOf([web({ activeVersionId: "v0", appVersionName: "main bbbbbbb" })]);
  expect(said(byHand)).toEqual([
    "web runs a version Mate did not deploy",
    "Stage runs a version of web that Mate did not deploy.",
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
  expect(line("deployed")?.text).toBe("web and api run versions Mate did not deploy");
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

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | flow.withheldProjects?.includes(stage.target.projectId) === true → false
it("PJ-STAGERECORDED: A Stage the reader may not read in Zerops says what Mate last put live, never that it runs it; breaks: HQ's record reads as what Zerops runs", () => {
  const recorded = web({ activeVersionId: undefined });
  expect(said(flowOf([recorded], { withheld: true }))).toEqual([
    "the merged code, last put live by Mate",
    "The merged code was last put live on Stage by Mate.",
  ]);
  expect(said(flowOf([recorded]))[0]).toBe("runs the merged code");
});
