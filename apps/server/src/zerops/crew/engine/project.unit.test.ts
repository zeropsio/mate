import { RunId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { laneBranch } from "../crewLanes.ts";
import { CrewWorld, OPTIONS, home, lead, reader, writer } from "./testing/crewDecideFixture.ts";
import type { CrewEvent } from "./events.ts";
import { evolveCrew } from "./evolve.ts";
import { crewSnapshotOf, nextCrewFrame, type CrewView } from "./project.ts";
import { landingsToRead } from "./shipReads.ts";
import type {
  AttemptRow,
  CrewState,
  LaneRecord,
  MemberRecord,
  PendingEffect,
  RunRecord,
  TaskRecord,
} from "./state.ts";
import { earlyReviewKey, reviewKey } from "./state.ts";

const AT = Date.parse("2026-09-27T10:00:00.000Z");
/** How long a task stands unattended before it waits on you (`UNATTENDED_MS`). */
const UNATTENDED = 5 * 60_000;

const definition = {
  ...home(writer("backend", { run: "npm run dev" }), reader("reviewer"), lead("lead")),
  brief: { title: "Space shooter", text: "First line.\nSecond line.\nThird.", doneWhen: [] },
};

/** The crew as Apply leaves it: every crewmate's agent assigned, the writer's copy ready. */
const applied = (): CrewState => new CrewWorld().apply(definition).state;

const withMember = (
  state: CrewState,
  handle: string,
  fields: Partial<MemberRecord>,
): CrewState => ({
  ...state,
  members: { ...state.members, [handle]: { ...state.members[handle]!, ...fields } },
});

const withLane = (state: CrewState, fields: Partial<LaneRecord>): CrewState =>
  withMember(state, "backend", { lane: { ...state.members.backend!.lane!, ...fields } });

const task = (id: string, number: number, fields: Partial<TaskRecord> = {}): TaskRecord => ({
  id,
  number,
  title: `Task ${number}`,
  owner: "backend",
  state: "queued",
  source: "you",
  createdBy: "user-1",
  createdAt: AT,
  updatedAt: AT,
  dependsOn: [],
  fresh: false,
  card: { brief: `Brief ${number}`, doneWhen: "", note: null },
  counters: { attempt: 1, reworks: 0, failedRounds: 0, remerges: 0, requeues: 0, rotations: 0 },
  started: false,
  wait: null,
  report: null,
  askedAt: null,
  review: null,
  check: null,
  landedCommit: null,
  landedHost: null,
  landedAt: null,
  cantStart: null,
  midway: null,
  starting: null,
  pressedLand: null,
  nudgedAttempt: null,
  landRetriedAttempt: null,
  checkpointing: false,
  runId: null,
  ...fields,
});

const withTasks = (state: CrewState, tasks: ReadonlyArray<TaskRecord>): CrewState => ({
  ...state,
  tasks: Object.fromEntries(tasks.map((entry) => [entry.id, entry])),
  nextTaskNumber: tasks.length + 1,
});

const view = (fields: Partial<CrewView> = {}): CrewView => ({
  crews: [],
  nowMs: AT,
  epoch: 4,
  logins: {},
  devHosts: {},
  memory: {},
  context: {},
  ...fields,
});

const run = (state: RunRecord["state"]): RunRecord => ({
  id: "run-1",
  state,
  reason: null,
  reasonDetail: null,
  startedBy: "user-1",
  startedAt: AT,
  options: {
    stopAtUsagePercent: null,
    landing: "lead",
    devGrant: false,
  },
  spentUsd: 0,
  keptMs: 0,
  since: null,
  leadWakes: 0,
});

// witness: apps/server/src/zerops/crew/engine/project.ts | view: Math.max(...seen) + 1 → view: Math.max(...seen)
it("CD28: A change the crew shows reaches a client that subscribed late: a frame whose view moved at a step a frame already stands at gets a newer view, and a step that shows nothing new publishes no frame", () => {
  const none = new CrewWorld().state;
  // A dev service that came up after a step that showed nothing new.
  const shown = crewSnapshotOf({ ...none, headSeq: 12 }, view({ devHosts: { appdev: null } }));
  // An observed batch moves the crew's step and nothing it shows: the latest frame, unpublished,
  // that a client subscribing now starts from.
  const latest = crewSnapshotOf({ ...none, headSeq: 13 }, view({ devHosts: { appdev: null } }));
  const up = crewSnapshotOf({ ...none, headSeq: 13 }, view({ devHosts: { appdev: true } }));
  expect(nextCrewFrame(shown, latest)).toBeNull();
  expect(nextCrewFrame(shown, up, latest)?.revision).toEqual({ epoch: 4, seq: 13, view: 1 });

  // A dev service that came up at the same step.
  const at12 = { ...none, headSeq: 12 };
  const before = crewSnapshotOf(at12, view({ devHosts: { appdev: null } }));
  const sameStep = crewSnapshotOf(at12, view({ devHosts: { appdev: true } }));
  const moved = nextCrewFrame(before, sameStep);
  const next = crewSnapshotOf({ ...none, headSeq: 13 }, view({ devHosts: { appdev: false } }));
  expect(moved?.revision).toEqual({ epoch: 4, seq: 12, view: 1 });
  expect(nextCrewFrame(moved!, sameStep)).toBeNull();
  expect(nextCrewFrame(moved!, next)?.revision).toEqual({ epoch: 4, seq: 13 });
});

// witness: apps/server/src/zerops/crew/engine/project.ts |     countingFrom: run.since === null ? null : iso(run.since), →     countingFrom: run.since === null ? null : iso(run.startedAt),
it("CD-ONEFRAME: A step read again while a crew turn counts the run's clock is the frame already published, and the clock it carries reads the same time; breaks: every crew feed frame reaches the client once per event of its step, a few ms apart", () => {
  const counting = { ...run("running"), keptMs: 60_000, since: AT - 30_000 };
  const state = { ...applied(), headSeq: 12, run: counting };
  const first = crewSnapshotOf(state, view());
  const again = crewSnapshotOf(state, view({ nowMs: AT + 7 }));
  const shown = (frame: typeof first, nowMs: number) =>
    frame.run!.elapsedMs + nowMs - Date.parse(frame.run!.countingFrom!);
  expect([nextCrewFrame(first, again), shown(first, AT + 1_000)]).toEqual([null, 91_000]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | nowMs - stopped.since < UNATTENDED_MS → nowMs - stopped.since <= UNATTENDED_MS
it("CD29: A working task whose turn stopped waits on you once it has stood unattended for the set time, and a task in review that nobody reviews after the same time; not before, and not while the lead's turn reviews it", () => {
  const since = Date.parse("2026-09-27T09:55:00.000Z");
  const working = withTasks(applied(), [
    task("t-1", 1, {
      state: "working",
      started: true,
      midway: { since, why: "when you stopped it" },
    }),
    task("t-2", 2),
  ]);
  const stalled = (idleMs: number) =>
    crewSnapshotOf(working, view({ nowMs: since + idleMs })).attention.map((row) => [
      row.id,
      row.kind,
    ]);
  expect(stalled(UNATTENDED - 1)).toEqual([]);
  expect(stalled(UNATTENDED)).toEqual([["stalled:t-1", "stalled"]]);

  const inReview = withTasks(applied(), [
    task("t-1", 1, { state: "review", started: true, updatedAt: since }),
  ]);
  const reviewedByLead = withMember(
    {
      ...inReview,
      lead: { ...inReview.lead, serving: { key: "review:t-1:1", kind: "review", taskId: "t-1" } },
    },
    "lead",
    {
      active: {
        runId: "lead-run" as never,
        principal: { kind: "crew", startedBy: "user-1" },
        delivery: null,
        taskId: "t-1",
        purpose: "lead-wake",
        admitted: true,
        reached: true,
        since,
      },
    },
  );
  const waits = (state: CrewState, idleMs: number) =>
    crewSnapshotOf(state, view({ nowMs: since + idleMs })).attention.map((row) => [
      row.id,
      row.kind,
    ]);
  expect(waits(inReview, UNATTENDED - 1)).toEqual([]);
  expect(waits(inReview, UNATTENDED)).toEqual([["review-wait:t-1", "review-wait"]]);
  expect(waits(reviewedByLead, UNATTENDED * 3)).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/pulse.ts |       counted.has(task.id) && !broke.has(task.id) && IN_REVIEW.has(pieceStands(state, task, needs)), →       counted.has(task.id) && IN_REVIEW.has(pieceStands(state, task, needs)),
it("CD-PROGRESSREVIEW: A run's progress says how many of its pieces are built and wait for their review, check or landing, whoever judges them, the person included, beside its done and total; one whose review broke is not among them; breaks: a card says a piece is in review whose review broke, in red on the same card", () => {
  const board = {
    ...withTasks(applied(), [
      task("t-1", 1, { state: "review", started: true, runId: "run-1" }),
      task("t-2", 2, { state: "ready", started: true, runId: "run-1" }),
      task("t-3", 3, { state: "working", started: true, runId: "run-1" }),
      task("t-4", 4, { runId: "run-1" }),
      task("t-5", 5, { state: "review", started: true, runId: "run-1" }),
      task("t-6", 6, { state: "parked", started: true, runId: "run-1", reviews: "t-5" }),
    ]),
    run: run("running"),
  };
  expect(crewSnapshotOf(board, view()).progress).toEqual({ done: 0, total: 5, review: 2 });
});

// witness: apps/server/src/zerops/crew/engine/project.ts |   [reviewKey(task), earlyReviewKey(task)].includes(state.lead.serving?.key ?? ""); →   true;
it("CD-LEADATIT: Of two built pieces a lead judges, only the one its running turn is to judge says the lead is at it, early or not; with that turn over, or one that only hears of the piece's progress or judged its earlier version, neither does; breaks: every built piece shows the lead reviewing it at once", () => {
  const board = {
    ...withTasks(applied(), [
      task("t-1", 1, { state: "review", started: true }),
      task("t-2", 2, { state: "review", started: true }),
    ]),
    run: run("running"),
  };
  const serving = (key: string, kind: "review" | "told" = "review"): CrewState => ({
    ...board,
    lead: { ...board.lead, serving: { key, kind, taskId: "t-1" } },
  });
  const atIt = (state: CrewState) =>
    crewSnapshotOf(state, view()).board.tasks.map((each) => each.leadAtIt);
  const inTurn = (state: CrewState) =>
    withMember(state, "lead", {
      active: { runId: "lead-run", taskId: "t-1", since: AT } as never,
    });
  const review = reviewKey(board.tasks["t-1"]!);
  expect([
    atIt(inTurn(serving(review))),
    atIt(inTurn(serving(earlyReviewKey(board.tasks["t-1"]!)))),
    atIt(serving(review)),
    atIt(inTurn(serving("told:t-1", "told"))),
    atIt(inTurn(serving("review:t-1:v9"))),
  ]).toEqual([
    [true, false],
    [true, false],
    [false, false],
    [false, false],
    [false, false],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | if (runningRun(state) !== undefined || heldOwner(state, task)) return undefined; → if ((wait?.on === "review" && runningRun(state) !== undefined) || heldOwner(state, task)) return undefined;
it("CD-REWORKBUILDER: A piece sent back for rework, by its review, a clash with landed code or a failed check, is its builder's while a run is running and asks nobody; with the run paused, or none on, it waits on you; breaks: the person is asked to resolve a clash its builder is already resolving", () => {
  const sentBack = (wait: NonNullable<TaskRecord["wait"]>) =>
    withTasks(applied(), [
      task("t-1", 1, {
        state: "rework",
        started: true,
        wait,
        check: { state: "failed", output: "1 test failed" },
      }),
    ]);
  const waits = (wait: NonNullable<TaskRecord["wait"]>, runState: RunRecord["state"] | null) =>
    crewSnapshotOf(
      { ...sentBack(wait), run: runState === null ? null : run(runState) },
      view(),
    ).attention.map((row) => row.kind);
  const reasons: ReadonlyArray<NonNullable<TaskRecord["wait"]>> = [
    { on: "review", reason: "Name the file hud.ts.", paths: [] },
    { on: "conflict", reason: "conflicts with what landed", paths: ["a.ts"] },
    { on: "check-failed", reason: null, paths: [] },
  ];
  expect(
    reasons.map((wait) => [waits(wait, "running"), waits(wait, "paused"), waits(wait, null)]),
  ).toEqual([
    [[], ["sent-back"], ["sent-back"]],
    [[], ["conflict"], ["conflict"]],
    [[], ["check-failed"], ["check-failed"]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | const dependencyGone = task.dependsOn.some((id) => state.tasks[id]?.state === "discarded"); → const dependencyGone = task.dependsOn.some((id) => state.tasks[id]?.state === "discarded" || state.tasks[id]?.state === "parked");
it("CD31: A queued task whose dependency was dropped waits on you; one whose dependency or reviewed piece stopped waits on that piece's own row, and one whose dependency is still worked or landed waits on nothing", () => {
  const waits = (dependency: TaskRecord["state"], link: "dependsOn" | "reviews" = "dependsOn") =>
    crewSnapshotOf(
      withTasks(applied(), [
        task("t-1", 1, { state: dependency, started: true }),
        task("t-2", 2, {
          state: "queued",
          ...(link === "dependsOn"
            ? { dependsOn: ["t-1"] }
            : { owner: "reviewer", reviews: "t-1" }),
        }),
      ]),
      view(),
    )
      .attention.filter((row) => row.taskId === "t-2")
      .map((row) => [row.id, row.kind, row.handle]);
  expect(waits("discarded")).toEqual([["dependency-gone:t-2", "dependency-gone", "backend"]]);
  expect(waits("parked")).toEqual([]);
  expect(waits("parked", "reviews")).toEqual([]);
  expect(waits("working")).toEqual([]);
  expect(waits("landed")).toEqual([]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | row("conflict", { paths: wait.paths }) → row("conflict")
it("CD32: A merge conflict, a crewmate's question and a task admission refused each wait on you, a conflict naming its paths", () => {
  const state = withTasks(
    withLane(applied(), { stats: { ahead: 2, insertions: 10, deletions: 1, dirty: true } }),
    [
      task("t-1", 1, { state: "landed", landedCommit: "c".repeat(40), started: true }),
      task("t-2", 2, {
        state: "rework",
        started: true,
        wait: { on: "conflict", reason: "conflicts with what landed", paths: ["a.ts"] },
      }),
      task("t-3", 3, { state: "queued" }),
      task("t-4", 4, {
        owner: "reviewer",
        state: "blocked",
        started: true,
        askedAt: AT,
        report: { status: "blocked", summary: "?", question: "CZK or EUR?" },
      }),
      task("t-5", 5, {
        state: "queued",
        owner: "reviewer",
        cantStart: { text: "not the login's signer", at: AT },
      }),
    ],
  );
  const snapshot = crewSnapshotOf(state, view());
  const backend = snapshot.crewmates.find((mate) => mate.handle === "backend")!;
  expect([backend.openTaskId, backend.queuedTaskIds]).toEqual(["t-2", ["t-3"]]);
  expect(snapshot.attention.map((row) => [row.id, row.kind, row.paths])).toEqual([
    ["question:t-4", "question", []],
    ["conflict:t-2", "conflict", ["a.ts"]],
    ["cant-start:t-5", "cant-start", []],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | task.shipRead?.commit !== task.landedCommit → task.shipRead === undefined
it("CD90: A landed task counts as shipped, or as not shipped yet, only by what the Mate read of its own landing commit on the origin's branches; one never read, read for an earlier landing, or closed with nothing to land counts as neither; breaks: after a restart, or once the Mate moved the work onto a branch of its own, the Crew tab says it hasn't shipped work it shipped", () => {
  const landing = (n: number) => String(n).repeat(40);
  const landed = (id: string, n: number, fields: Partial<TaskRecord>) =>
    task(id, n, { state: "landed", landedCommit: landing(n), landedAt: AT, ...fields });
  const snapshot = crewSnapshotOf(
    withTasks(applied(), [
      landed("t-1", 1, { shipRead: { commit: landing(1), shipped: true } }),
      landed("t-2", 2, { shipRead: { commit: landing(2), shipped: false } }),
      landed("t-3", 3, {}),
      landed("t-4", 4, { shipRead: { commit: landing(9), shipped: false } }),
      task("t-5", 5, { state: "landed", landedCommit: null, landedAt: AT }),
    ]),
    view(),
  );
  expect([
    snapshot.board.tasks.map((entry) => [entry.id, entry.delivered]),
    snapshot.landedNotDelivered,
  ]).toEqual([
    [
      ["t-1", true],
      ["t-2", false],
      ["t-3", false],
      ["t-4", false],
      ["t-5", false],
    ],
    1,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | branch: laneBranch({ crew: crewIdOfOwner(state.ownerId), handle: member.handle }), → branch: `crew/${member.handle}`,
it("CD-LANEBRANCH: A crewmate's copy is told by the branch its worktree stands on, its crew's name in it; breaks: HQ counts the copy as nobody's, since no crewmate claims that branch", () => {
  const { lane } = crewSnapshotOf(applied(), view()).crewmates.find(
    (mate) => mate.handle === "backend",
  )!;
  expect(lane!.branch).toBe(laneBranch({ crew: "main", handle: "backend" }));
  expect(lane!.branch).toBe("crew/main-backend");
});

// witness: apps/server/src/zerops/crew/engine/project.ts | if (hostFrozen(state, member.host)) return { state: "frozen", detail: null }; → if (hostFrozen(state, member.handle)) return { state: "frozen", detail: null };
it("CD34: A crewmate's copy reads as being made, set up, frozen by a redeploy, gone or lost as its lane and its host stand", () => {
  const laneOf = (state: CrewState) =>
    crewSnapshotOf(state, view()).crewmates.find((mate) => mate.handle === "backend")!.lane!.state;
  expect(laneOf(withLane(applied(), { state: "creating" }))).toBe("creating");
  expect(laneOf(withLane(applied(), { state: "setting-up", detail: "npm ci" }))).toBe("setting-up");
  const redeploying = applied();
  expect(
    laneOf({
      ...redeploying,
      hosts: {
        ...redeploying.hosts,
        appdev: { ...redeploying.hosts.appdev!, frozenSince: AT },
      },
    }),
  ).toBe("frozen");
  expect(laneOf(withLane(applied(), { state: "missing" }))).toBe("missing");
  expect(laneOf(withLane(applied(), { state: "failed", detail: "lost" }))).toBe("failed");
});

// witness: apps/server/src/zerops/crew/engine/project.ts |         reviewUnderWay(state, task) || →         false ||
it("CD89: Work waiting for the lead's review raises no need of its own while a review the lead planned of it is under way, its question to the person included; once that review is over, an unattended wait shows again; breaks: one question to the person shows as two crewmates needing them", () => {
  const since = AT - UNATTENDED;
  const built = task("t-1", 1, { state: "review", started: true, updatedAt: since });
  const review = (state: TaskRecord["state"]) =>
    task("t-2", 2, {
      owner: "reviewer",
      state,
      started: true,
      reviews: "t-1",
      askedAt: since,
      report:
        state === "blocked"
          ? { status: "blocked", summary: "?", question: "May I open the live page?" }
          : null,
    });
  const waits = (reviewState: TaskRecord["state"]) =>
    crewSnapshotOf(
      withTasks(applied(), [built, review(reviewState)]),
      view({ nowMs: AT + 30 * 60_000 }),
    ).attention.map((row) => row.id);
  expect([waits("blocked"), waits("landed")]).toEqual([["question:t-2"], ["review-wait:t-1"]]);
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | && withLead(state, reviewKey(task)); → && false;
it("CD-REVIEWLEAD: A finished piece of a run on waits for its lead, however long the lead's other work takes, and for the person only once the lead's turn for it ended with no verdict or the lead can be woken no more; breaks: every piece its lead has not reached within minutes asks the person to do the lead's work", () => {
  const built = task("t-1", 1, {
    state: "review",
    started: true,
    runId: "run-1",
    updatedAt: AT - 60 * 60_000,
  });
  const waits = (woken: boolean, leadWakes: number) => {
    const state = withTasks(applied(), [built]);
    return crewSnapshotOf(
      {
        ...state,
        run: { ...run("running"), leadWakes },
        lead: { ...state.lead, woken: woken ? { [reviewKey(built)]: true as const } : {} },
      },
      view(),
    ).attention.map((row) => row.id);
  };
  expect([waits(false, 0), waits(true, 1), waits(false, 30)]).toEqual([
    [],
    ["review-wait:t-1"],
    ["review-wait:t-1"],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/shipReads.ts | tasks.toSorted((a, b) => b.landedAt! - a.landedAt!).slice(0, SHIP_READS_PER_HOST), → tasks.toSorted((a, b) => b.landedAt! - a.landedAt!),
it("CD91: What shipped is read of at most a dev service's 20 newest landings not read as shipped, none landed more than 30 days ago, and the Crew tab counts those of them not read yet as unread, claiming nothing of them; breaks: every boot and every feed opened re-reads all of a long-lived crew's landings, until one slow read keeps every one unread", () => {
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;
  const landed = (n: number, landedAt: number, fields: Partial<TaskRecord> = {}) =>
    task(`t-${n}`, n, {
      state: "landed",
      landedCommit: String(n % 10).repeat(40) + String(n),
      landedHost: "appdev",
      landedAt,
      ...fields,
    });
  const tasks = [
    ...Array.from({ length: 22 }, (_, index) => landed(index + 1, AT - (22 - index) * MINUTE)),
    landed(23, AT - 31 * DAY),
  ];
  // The newest is read as shipped already: it is read no more.
  const newest = tasks[21]!;
  const state = withTasks(applied(), [
    ...tasks.slice(0, 21),
    { ...newest, shipRead: { commit: newest.landedCommit!, shipped: true } },
    tasks[22]!,
  ]);
  const toRead = landingsToRead(state, AT);
  expect([
    [...toRead.keys()],
    toRead.get("appdev")?.map((entry) => entry.number),
    crewSnapshotOf(state, view()).landedUnread,
  ]).toEqual([
    ["appdev"],
    [21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
    20,
  ]);
});

// witness: apps/server/src/zerops/crew/engine/shipReads.ts |     if (host === null || host === undefined) continue; →     if (host === null) continue;
it("CD173: A landing whose record names no host, as one folded from a log written before the engine kept landings' hosts, is not read for what shipped, and the dev services' other landings are read all the same; breaks: one old landing makes every read of what shipped fail, so a crew older than its landings' hosts never learns its work went out", () => {
  const landed = (n: number, fields: Partial<TaskRecord> = {}) =>
    task(`t-${n}`, n, {
      state: "landed",
      landedCommit: String(n).repeat(40),
      landedHost: "appdev",
      landedAt: AT - n * 60_000,
      ...fields,
    });
  const { landedHost: _absent, ...old } = landed(1);
  const toRead = landingsToRead(withTasks(applied(), [old as TaskRecord, landed(2)]), AT);
  expect([...toRead].map(([host, tasks]) => [host, tasks.map((entry) => entry.number)])).toEqual([
    ["appdev", [2]],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/state.ts | if (Number.isFinite(row.startedAt)) return [row]; → return [row];
it("CD181: A crew whose log was written before attempt rows kept their start folds every attempt row with the time of the step that opened it, so its board shows when the attempt started; breaks: the Mate exits at every boot on such a log, and its updates fall back to the old release", () => {
  const begun = AT + 60_000;
  const cut = AT + 120_000;
  const state = withTasks(applied(), [task("t-1", 1)]);
  const header = { v: 1, conversationId: state.ownerId, commandId: "c-1" };
  // The rows an older Mate wrote: its cost update and its restart's ending, with no start.
  const oldRows = (fields: Partial<AttemptRow>) => [
    {
      attempt: 1,
      ending: null,
      endingDetail: null,
      costUsd: 0.42,
      endedAt: null,
      ...fields,
    } as AttemptRow,
  ];
  const log: ReadonlyArray<CrewEvent> = [
    {
      ...header,
      _tag: "TaskStepped",
      seq: 1,
      at: begun,
      taskId: "t-1",
      cause: "start",
      from: "queued",
      to: "working",
      counters: { attempt: 1, reworks: 0, failedRounds: 0, remerges: 0, requeues: 0, rotations: 0 },
      set: { started: true },
    },
    {
      ...header,
      _tag: "TaskUpdated",
      seq: 2,
      at: cut,
      taskId: "t-1",
      set: { attemptRows: oldRows({}) },
    },
    {
      ...header,
      _tag: "TaskUpdated",
      seq: 3,
      at: cut,
      taskId: "t-1",
      set: {
        attemptRows: oldRows({ ending: "interrupted", endingDetail: "checking", endedAt: cut }),
      },
    },
  ];
  const folded = log.reduce(evolveCrew, state);
  expect(folded.tasks["t-1"]?.attemptRows).toEqual([
    {
      attempt: 1,
      startedAt: begun,
      ending: "interrupted",
      endingDetail: "checking",
      costUsd: 0.42,
      endedAt: cut,
    },
  ]);
  expect(crewSnapshotOf(folded, view()).board.tasks[0]?.startedAt).toBe("2026-09-27T10:01:00.000Z");
});

// witness: apps/server/src/zerops/crew/engine/decide.run.ts | ...(ask === undefined ? {} : { ask }), →
it("CD94: A run a crew run card's press starts names that card, in the engine and in the crew's snapshot; any other start names none; breaks: the card in the Mate's chat never learns its press started the crew, and offers Start again while the crew works", () => {
  const started = (ask?: string) => {
    const w = new CrewWorld().apply(definition);
    w.press({ _tag: "start", ...OPTIONS, ...(ask === undefined ? {} : { ask }) });
    return [w.state.run?.ask, crewSnapshotOf(w.state, view()).run?.ask];
  };
  expect([started("card-a"), started()]).toEqual([
    ["card-a", "card-a"],
    [undefined, undefined],
  ]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts |       return held?.kind === "crew.deliver" && held.handle === member.handle; →       return held?.kind === "crew.deliver";
it("CD-HELDFORUPDATE: A crewmate whose turn the Mate's update holds back says so in the crew's frame, and only that crewmate; its other work the update holds, and no hold, say nothing; breaks: the crew's card says a builder is building while its turn waits for the update, or says every crewmate waits for it", () => {
  const delivery = (handle: string, kind: string): PendingEffect => ({
    kind,
    handle,
    host: null,
    taskId: null,
    attempt: null,
    payload: { kind } as PendingEffect["payload"],
  });
  const state: CrewState = {
    ...applied(),
    effects: {
      "crew/main/e/crew.deliver/7": delivery("backend", "crew.deliver"),
      "crew/main/e/crew.deliver/8": delivery("reviewer", "crew.deliver"),
      "crew/main/e/crew.checkpoint/9": delivery("lead", "crew.checkpoint"),
    },
  };
  const heldOf = (heldForUpdate?: ReadonlyArray<string>) =>
    crewSnapshotOf(state, view(heldForUpdate === undefined ? {} : { heldForUpdate }))
      .crewmates.filter((mate) => mate.heldForUpdate === true)
      .map((mate) => mate.handle);
  expect([
    heldOf(["crew/main/e/crew.deliver/7", "crew/main/e/crew.checkpoint/9", "other/e/turn/1"]),
    heldOf([]),
    heldOf(),
  ]).toEqual([["backend"], [], []]);
});

// witness: apps/server/src/zerops/crew/engine/project.ts | const accept = crewAccept(state, task); → const accept = crewAccept({ ...state, mate: { ...state.mate, runId: null } }, task);
it("CD-ACCEPTEDGES: A Mate turn removes and restores Accept without a piece moving", () => {
  const state = withTasks(applied(), [
    task("piece", 1, {
      state: "ready",
      started: true,
      version: { number: 1, tip: "a".repeat(40), attempt: 1 },
    }),
  ]);
  const frame = (runId: CrewState["mate"]["runId"], headSeq: number) =>
    crewSnapshotOf({ ...state, headSeq, mate: { ...state.mate, runId } }, view());
  const before = frame(null, 10);
  const turn = RunId.make("turn");
  const during = frame(turn, 11);
  const started = frame(turn, 12);
  const after = frame(null, 13);
  expect([
    nextCrewFrame(before, during)?.seq,
    nextCrewFrame(during, started),
    nextCrewFrame(during, after)?.seq,
  ]).toEqual([11, null, 13]);
  expect(after.board.tasks[0]!.accept).toEqual({ act: "land", version: 1 });
});

// witness: apps/server/src/zerops/crew/engine/decide.presses.ts | return message(b, press.handle, press.text, as, press.attachments, mate, null, pressId); → return message(b, press.handle, press.text, as, press.attachments, mate);
it("CD-PRESSPIECE: A piece a person's message opened carries on the board the number its page gave that press, taken off before its builder began it too, and a piece opened any other way carries none; breaks: the page cannot tell which of its messages nobody will read, and shows it as sent until a reload", () => {
  const w = new CrewWorld();
  w.poolLends = false;
  w.apply(home(writer("backend", { pool: "apppool" }), reader("reviewer")));
  const pressId = "3f0c8a52-7f0e-4b51-9d0c-6f1f6f3f8a10";
  w.tell({
    _tag: "Press",
    press: { _tag: "message", handle: "backend", text: "Make it blue.", attachments: [] },
    door: { refusal: null },
    pressId,
  });
  const shown = () =>
    crewSnapshotOf(w.state, view()).board.tasks.map((each) => [
      each.state,
      each.attempts,
      each.pressId,
    ]);
  const waiting = shown();
  w.press({ _tag: "discard", taskId: w.task(1).id });
  w.press({
    ...{ _tag: "taskCreate", owner: "reviewer", title: "Clock", brief: "Clock it." },
    ...{ doneWhen: "", dependsOn: [] },
  });
  expect([waiting, shown(), w.turns("backend")]).toEqual([
    [["queued", 0, pressId]],
    [
      ["discarded", 0, pressId],
      ["queued", 0, undefined],
    ],
    [],
  ]);
});
