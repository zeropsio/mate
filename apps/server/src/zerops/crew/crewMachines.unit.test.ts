import type { CrewTaskState } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  attemptEndingOf,
  builtPieceReview,
  claimTransition,
  initialTaskState,
  runTransition,
  taskTransition,
  type TaskCounters,
} from "./crewMachines.ts";

const c = (overrides: Partial<TaskCounters> = {}): TaskCounters => ({
  attempt: 1,
  reworks: 0,
  failedRounds: 0,
  remerges: 0,
  requeues: 0,
  rotations: 0,
  ...overrides,
});
const moved = (to: CrewTaskState, counters = c(), parked?: string) => ({
  kind: "moved",
  to,
  counters,
  ...(parked ? { parked } : {}),
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | input.source === "lead" && input.leadAsksFirst → input.source === "lead" && !input.leadAsksFirst
it("CM1: A task the lead plans waits as a proposal for the person's Start while the lead asks first; a task from the person or from a message is queued at once, and Start queues a proposal", () => {
  expect(initialTaskState({ source: "you", leadAsksFirst: true })).toBe("queued");
  expect(initialTaskState({ source: "message", leadAsksFirst: true })).toBe("queued");
  expect(initialTaskState({ source: "lead", leadAsksFirst: true })).toBe("proposed");
  expect(initialTaskState({ source: "lead", leadAsksFirst: false })).toBe("queued");
  expect(taskTransition({ state: "proposed", counters: c() }, { type: "accept" })).toEqual(
    moved("queued"),
  );
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | counters.requeues >= CREW_REQUEUES_MAX → counters.requeues > CREW_REQUEUES_MAX
it("CM2: A crewmate's turn that fails for infrastructure queues its task again once, as its next attempt; a second such ending parks the task", () => {
  expect(
    taskTransition(
      { state: "working", counters: c({ rotations: 1 }) },
      { type: "infrastructure-ending" },
    ),
  ).toEqual(moved("queued", c({ attempt: 2, requeues: 1 })));
  expect(
    taskTransition(
      { state: "working", counters: c({ requeues: 1 }) },
      { type: "infrastructure-ending" },
    ),
  ).toEqual(moved("parked", c({ requeues: 1 }), "infrastructure"));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | counters.rotations >= CREW_ROTATIONS_PER_ATTEMPT → counters.rotations > CREW_ROTATIONS_PER_ATTEMPT
it("CM3: A conversation that outgrows its context carries its task on twice in one attempt; a third time parks the task", () => {
  expect(
    taskTransition(
      { state: "working", counters: c({ rotations: 1 }) },
      { type: "rotation-ending" },
    ),
  ).toEqual(moved("working", c({ rotations: 2 })));
  expect(
    taskTransition(
      { state: "working", counters: c({ rotations: 2 }) },
      { type: "rotation-ending" },
    ),
  ).toEqual(moved("parked", c({ rotations: 2 }), "rotations"));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | from === "merging" ? rework(counters.failedRounds) : illegal → from === "merging" ? failedRound() : illegal
it("CM4: A new merge conflict, a conflict left unsolved, a failed check and a rejected review each send a task back as one counted rework, and only the unsolved conflict and the check count as a failed round; breaks: a piece that solved every conflict others' landings gave it, or that its reviewer keeps improving, stops as one that goes round in circles", () => {
  expect(
    taskTransition(
      { state: "merging", counters: c({ reworks: 2, failedRounds: 1 }) },
      { type: "merge-conflict" },
    ),
  ).toEqual(moved("rework", c({ reworks: 3, failedRounds: 1 })));
  expect(taskTransition({ state: "merging", counters: c() }, { type: "conflict-left" })).toEqual(
    moved("rework", c({ reworks: 1, failedRounds: 1 })),
  );
  expect(taskTransition({ state: "checking", counters: c() }, { type: "check-failed" })).toEqual(
    moved("rework", c({ reworks: 1, failedRounds: 1 })),
  );
  expect(
    taskTransition({ state: "review", counters: c({ reworks: 1 }) }, { type: "review-rejected" }),
  ).toEqual(moved("rework", c({ reworks: 2 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | counters.failedRounds > CREW_FAILED_ROUNDS_MAX → counters.failedRounds >= CREW_FAILED_ROUNDS_MAX
it("CM5: A rework starts the task's next attempt, by its dispatch or by a person's message, with its re-merge and rotation counts cleared; after a third failed round in a row it parks the task", () => {
  const go = { dependenciesLanded: true, laneIdle: true, hostFrozen: false, admitted: true };
  expect(
    taskTransition(
      { state: "rework", counters: c({ reworks: 4, failedRounds: 2, remerges: 2, rotations: 1 }) },
      { type: "dispatch", facts: go },
    ),
  ).toEqual(moved("working", c({ attempt: 2, reworks: 4, failedRounds: 2 })));
  expect(
    taskTransition(
      { state: "rework", counters: c({ reworks: 3, failedRounds: 3 }) },
      { type: "dispatch", facts: go },
    ),
  ).toEqual(moved("parked", c({ reworks: 3, failedRounds: 3 }), "failed-rounds"));
  expect(
    taskTransition({ state: "rework", counters: c({ reworks: 1 }) }, { type: "message" }),
  ).toEqual(moved("working", c({ attempt: 2, reworks: 1 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | to(event.reviewed ? "review" : "ready", { ...counters, failedRounds: 0 }) → to(event.reviewed ? "review" : "ready")
it("CM-ROUNDSCLEAR: A passed check ends a run of failed rounds, so the next conflict with what others landed is the first again; breaks: a finished piece stops because other builders landed while it was reviewed", () => {
  const passed = taskTransition(
    { state: "checking", counters: c({ reworks: 2, failedRounds: 2 }) },
    { type: "check-passed", reviewed: true },
  );
  expect(passed).toEqual(moved("review", c({ reworks: 2, failedRounds: 0 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | return from === "working" || from === "blocked" || BUILT_STATES.has(from) → return from === "working" || BUILT_STATES.has(from)
it("CM-BLOCKEDDONE: A blocked task its builder reports done merges like any finished one; breaks: a builder that found its own way on, or read its answer late, can never hand its piece in", () => {
  expect(taskTransition({ state: "blocked", counters: c() }, { type: "report-done" })).toEqual(
    moved("merging"),
  );
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | const RETURNS_TO_WORK_ON_MESSAGE: ReadonlySet<CrewTaskState> = new Set([ → const RETURNS_TO_WORK_ON_MESSAGE: ReadonlySet<CrewTaskState> = new Set(["review", "ready", "waiting-on-you",
it("CM6: A message returns a task that is blocked or being checked to work, and moves no built piece in review, ready or waiting on the person's tree; breaks: a note to a builder reopens the piece the person was about to accept", () => {
  const onMessage = (state: CrewTaskState) => {
    const step = taskTransition({ state, counters: c() }, { type: "message" });
    return step.kind === "moved" ? step.to : step.kind;
  };
  expect(
    (["blocked", "checking", "review", "ready", "waiting-on-you"] as const).map(onMessage),
  ).toEqual(["working", "working", "illegal", "illegal", "illegal"]);
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | from === "working" || from === "rework" → from === "working"
it("CM7: Land pressed before the crewmate reported, or on a task back for rework, sends its copy to merge as it stands", () => {
  expect(taskTransition({ state: "working", counters: c() }, { type: "land-now" })).toEqual(
    moved("merging"),
  );
  expect(
    taskTransition({ state: "rework", counters: c({ reworks: 1 }) }, { type: "land-now" }),
  ).toEqual(moved("merging", c({ reworks: 1 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | event.reviewed ? "review" : "ready" → event.reviewed ? "ready" : "review"
it("CM8: A passed check waits for review where the crew has a reviewer and is ready to land where it has none", () => {
  expect(
    taskTransition({ state: "checking", counters: c() }, { type: "check-passed", reviewed: true }),
  ).toEqual(moved("review"));
  expect(
    taskTransition({ state: "checking", counters: c() }, { type: "check-passed", reviewed: false }),
  ).toEqual(moved("ready"));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | counters.remerges >= CREW_REMERGES_MAX → counters.remerges > CREW_REMERGES_MAX
it("CM9: A landing that finds the person's tree moved merges again, three times at most; a fourth time it parks the task; breaks: the piece waits as a rework no one was asked to do", () => {
  expect(
    taskTransition({ state: "landing", counters: c({ remerges: 2 }) }, { type: "head-moved" }),
  ).toEqual(moved("merging", c({ remerges: 3 })));
  expect(
    taskTransition({ state: "landing", counters: c({ remerges: 3 }) }, { type: "head-moved" }),
  ).toEqual(moved("parked", c({ remerges: 3 }), "remerges"));
  expect(
    taskTransition(
      { state: "landing", counters: c({ remerges: 1 }) },
      { type: "not-fast-forward" },
    ),
  ).toEqual(moved("merging", c({ remerges: 2 })));
  expect(
    taskTransition(
      { state: "landing", counters: c({ remerges: 3 }) },
      { type: "not-fast-forward" },
    ),
  ).toEqual(moved("parked", c({ remerges: 3 }), "remerges"));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | from === "waiting-on-you" ? to("merging") → from === "waiting-on-you" ? to("ready")
it("CM10: A landing stopped by the person's uncommitted or untracked files waits on the person, and a clean tree merges it again without counting a re-merge", () => {
  expect(taskTransition({ state: "landing", counters: c() }, { type: "dirty-tree" })).toEqual(
    moved("waiting-on-you"),
  );
  expect(taskTransition({ state: "landing", counters: c() }, { type: "untracked-in-way" })).toEqual(
    moved("waiting-on-you"),
  );
  expect(
    taskTransition(
      { state: "waiting-on-you", counters: c({ remerges: 1 }) },
      { type: "tree-clean" },
    ),
  ).toEqual(moved("merging", c({ remerges: 1 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | event.retried ? park("missing-object") : to("ready") → event.retried ? to("ready") : park("missing-object")
it("CM11: A landing stopped by Git's index lock goes back to ready; one that misses an object lands again once and parks the second time; a full disk parks it", () => {
  expect(taskTransition({ state: "landing", counters: c() }, { type: "index-lock" })).toEqual(
    moved("ready"),
  );
  expect(
    taskTransition({ state: "landing", counters: c() }, { type: "missing-object", retried: false }),
  ).toEqual(moved("ready"));
  expect(
    taskTransition({ state: "landing", counters: c() }, { type: "missing-object", retried: true }),
  ).toEqual(moved("parked", c(), "missing-object"));
  expect(taskTransition({ state: "landing", counters: c() }, { type: "disk-full" })).toEqual(
    moved("parked", c(), "disk-full"),
  );
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | return from === "parked" → return from === "blocked"
it("CM12: Try again queues a stopped task as its next attempt with its rework, re-merge, re-queue and rotation counts cleared", () => {
  expect(
    taskTransition(
      {
        state: "parked",
        counters: c({
          attempt: 2,
          reworks: 3,
          failedRounds: 3,
          remerges: 2,
          requeues: 1,
          rotations: 2,
        }),
      },
      { type: "retry" },
    ),
  ).toEqual(moved("queued", c({ attempt: 3 })));
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | return CREW_FINISHED_TASK_STATES.has(from) ? illegal : to("discarded"); → return from === "landed" ? illegal : to("discarded");
it("CM13: A landed or a discarded task is never sent back to work, parked or discarded", () => {
  expect(taskTransition({ state: "landed", counters: c() }, { type: "message" })).toEqual({
    kind: "illegal",
    from: "landed",
    event: "message",
  });
  expect(
    taskTransition({ state: "landed", counters: c() }, { type: "park", reason: "needs-triage" }),
  ).toEqual({ kind: "illegal", from: "landed", event: "park" });
  expect(taskTransition({ state: "landed", counters: c() }, { type: "discard" })).toEqual({
    kind: "illegal",
    from: "landed",
    event: "discard",
  });
  expect(taskTransition({ state: "discarded", counters: c() }, { type: "message" })).toEqual({
    kind: "illegal",
    from: "discarded",
    event: "message",
  });
  expect(
    taskTransition({ state: "discarded", counters: c() }, { type: "park", reason: "needs-triage" }),
  ).toEqual({ kind: "illegal", from: "discarded", event: "park" });
  expect(taskTransition({ state: "discarded", counters: c() }, { type: "discard" })).toEqual({
    kind: "illegal",
    from: "discarded",
    event: "discard",
  });
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | !event.lanesReady → event.lanesReady
it("CM14: A crew has one run at a time: a start is refused while a run is running or paused, and waits while the crewmates' copies are still being made", () => {
  const start = { type: "start", admitted: true, lanesReady: true } as const;
  expect(runTransition("none", { ...start, lanesReady: false })).toEqual({
    kind: "held",
    reason: "lanes",
  });
  expect(runTransition("running", start)).toEqual({
    kind: "illegal",
    from: "running",
    event: "start",
  });
  expect(runTransition("paused", start)).toEqual({
    kind: "illegal",
    from: "paused",
    event: "start",
  });
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | from === "running" || from === "paused" ? { kind: "moved", to: "stopped" } → from === "running" ? { kind: "moved", to: "stopped" }
it("CM15: Stop ends a run that is running or paused; a run pauses only while running and keeps the pause's reason, and resumes only from a pause", () => {
  expect(runTransition("running", { type: "pause", reason: "person" })).toEqual({
    kind: "moved",
    to: "paused",
    reason: "person",
  });
  expect(runTransition("running", { type: "pause", reason: "admission" })).toEqual({
    kind: "moved",
    to: "paused",
    reason: "admission",
  });
  expect(runTransition("paused", { type: "resume", admitted: true })).toEqual({
    kind: "moved",
    to: "running",
  });
  expect(runTransition("running", { type: "stop" })).toEqual({ kind: "moved", to: "stopped" });
  expect(runTransition("paused", { type: "stop" })).toEqual({ kind: "moved", to: "stopped" });
  expect(runTransition("paused", { type: "pause", reason: "person" })).toEqual({
    kind: "illegal",
    from: "paused",
    event: "pause",
  });
  expect(runTransition("running", { type: "resume", admitted: true })).toEqual({
    kind: "illegal",
    from: "running",
    event: "resume",
  });
  expect(runTransition("none", { type: "stop" })).toEqual({
    kind: "illegal",
    from: "none",
    event: "stop",
  });
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | "serves-other": "releasing" → "serves-other": "held"
it("CM16: A Show-on-dev claim is held only once the dev server is read serving the crewmate's copy; a failed turn or another tree served releases it instead", () => {
  expect(claimTransition("starting", "serves-lane")).toEqual({ kind: "moved", to: "held" });
  expect(claimTransition("starting", "turn-failed")).toEqual({ kind: "moved", to: "releasing" });
  expect(claimTransition("starting", "serves-other")).toEqual({ kind: "moved", to: "releasing" });
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | "turn-failed": "release-failed" → "turn-failed": "none"
it("CM17: A held claim is released by the crewmate's report, the person's press or its timeout, and ends only when the dev server is read serving the person's tree again; a release whose turn failed stays failed until then", () => {
  expect(claimTransition("held", "report")).toEqual({ kind: "moved", to: "releasing" });
  expect(claimTransition("held", "press")).toEqual({ kind: "moved", to: "releasing" });
  expect(claimTransition("held", "timeout")).toEqual({ kind: "moved", to: "releasing" });
  expect(claimTransition("releasing", "serves-tree")).toEqual({ kind: "moved", to: "none" });
  expect(claimTransition("releasing", "turn-failed")).toEqual({
    kind: "moved",
    to: "release-failed",
  });
  expect(claimTransition("release-failed", "serves-tree")).toEqual({ kind: "moved", to: "none" });
  expect(claimTransition("release-failed", "turn-failed")).toEqual({
    kind: "illegal",
    from: "release-failed",
    event: "turn-failed",
  });
  expect(claimTransition("releasing", "report")).toEqual({
    kind: "illegal",
    from: "releasing",
    event: "report",
  });
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | input.run?.state === "paused" → input.run?.state === "running"
it("CM18: A turn interrupted under a paused run ends its task's attempt as paused with the run, under a stopped run as stopped with it, while its login is at the run's usage stop as stopped there, otherwise as interrupted; a failed turn as failed, and a completed one as ended without a report", () => {
  const stopAtUsagePercent = 80;
  expect(
    attemptEndingOf({
      state: "completed",
      errorMessage: undefined,
      run: undefined,
      heldAtStop: null,
    }).ending,
  ).toBe("no-report");
  expect(
    attemptEndingOf({
      state: "interrupted",
      errorMessage: undefined,
      run: { state: "paused", reason: "person", stopAtUsagePercent },
      heldAtStop: null,
    }).ending,
  ).toBe("run-paused");
  expect(
    attemptEndingOf({
      state: "cancelled",
      errorMessage: undefined,
      run: { state: "stopped", reason: null, stopAtUsagePercent },
      heldAtStop: null,
    }).ending,
  ).toBe("run-stopped");
  expect(
    attemptEndingOf({
      state: "interrupted",
      errorMessage: undefined,
      run: { state: "running", reason: null, stopAtUsagePercent },
      heldAtStop: null,
    }).ending,
  ).toBe("interrupted");
  expect(
    attemptEndingOf({
      state: "interrupted",
      errorMessage: undefined,
      run: { state: "running", reason: null, stopAtUsagePercent },
      heldAtStop: stopAtUsagePercent,
    }),
  ).toEqual({
    ending: "plan-at-stop",
    detail: "when its plan reached the crew's usage stop of 80%",
  });
  expect(
    attemptEndingOf({
      state: "interrupted",
      errorMessage: undefined,
      run: undefined,
      heldAtStop: null,
    }).ending,
  ).toBe("interrupted");
  expect(
    attemptEndingOf({
      state: "failed",
      errorMessage: "Overloaded",
      run: undefined,
      heldAtStop: null,
    }).ending,
  ).toBe("failed");
});

// witness: apps/server/src/zerops/crew/crewMachines.ts | if (input.leadReviews && input.leadAccepted) return "person"; → if (input.leadReviews && input.leadAccepted && input.reviews !== "under-way") return "person";
it("CM-REVIEWORDER: In every landing mode a built piece's linked review comes before the lead's verdict and before the person's Accept, a piece the lead accepted needs neither again when its landing merges once more, and where no lead reviews, the reviewer's verdict moves it and with none it waits for the person; breaks: the person accepts a piece whose review never starts, or an accepted piece falls back to review when another lands first and nobody is told", () => {
  // Landing person and check: no lead review. Landing lead: the lead reviews, once per attempt.
  const modes = [
    { landing: "person", leadReviews: false, leadAccepted: false },
    { landing: "check", leadReviews: false, leadAccepted: false },
    { landing: "lead", leadReviews: true, leadAccepted: false },
    { landing: "lead, accepted", leadReviews: true, leadAccepted: true },
  ] as const;
  const reviews = ["none", "under-way", "accepted", "rejected"] as const;
  expect(
    modes.map((mode) => [
      mode.landing,
      ...reviews.map((stands) =>
        builtPieceReview({
          leadReviews: mode.leadReviews,
          leadAccepted: mode.leadAccepted,
          reviews: stands,
        }),
      ),
    ]),
  ).toEqual([
    ["person", "person", "readers", "accept", "reject"],
    ["check", "person", "readers", "accept", "reject"],
    ["lead", "lead", "readers", "lead", "lead"],
    ["lead, accepted", "person", "person", "person", "person"],
  ]);
});
