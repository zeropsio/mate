import { boardTaskOf, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { BoardTask, PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import { boardTaskOffer } from "./boardOffers.ts";

const OWNER: PermissionFacts = {
  member: { userId: "taker", roleCode: "OWNER", status: "ACTIVE", canCreateProjects: true },
  project: () => ({}),
};

/** A task of the Board as the verbs read it, stored `stored`, nobody holding it unless `taker` says. */
const stored = (stored: string, taker: BoardTask["taker"] = null): BoardTask => ({
  stored,
  dropped: false,
  putBy: "taker",
  givenBack: false,
  protocol: 2,
  taker,
  forMate: null,
});

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | putBack: put && (task.dropped → putBack: (task.dropped
it("PJ-PUTBACK: Put back in line stands on a task that ended stopped or dropped and nobody holds, only for whoever may put a New task; breaks: a Reader is offered a put HQ refuses, a merged or done task is offered a second copy, or a person's dropped task they still hold offers it beside its own Put back", () => {
  const offered = (task: BoardTask, put: boolean) => boardTaskOffer(OWNER, task, [], put).putBack;
  const person = { kind: "person", userId: "taker", mateProjectId: "mate-1" } as const;
  const dropped = boardTaskOf(takenTask({ state: "stopped", stored: "dropped" }));
  expect({
    stopped: offered(stored("stopped"), true),
    closed: offered({ ...stored("done"), dropped: true }, true),
    dropped: [dropped.stored, offered(dropped, true), offered(dropped, false)],
    stoppedToReader: offered(stored("stopped"), false),
    done: offered(stored("done"), true),
    merged: offered(stored("merged"), true),
    failed: offered(stored("failed"), true),
    queued: offered(stored("queued"), true),
    droppedStillHeld: offered(stored("taken", person), true),
  }).toEqual({
    stopped: true,
    closed: true,
    dropped: ["dropped", true, false],
    stoppedToReader: false,
    done: false,
    merged: false,
    failed: false,
    queued: false,
    droppedStillHeld: false,
  });
});

/** HQ keeps the taker and the time of the take after the task ends. */
const takenTask = (patch: Pick<HqAppTask, "state"> & Partial<HqAppTask>): HqAppTask => ({
  id: "pot",
  title: "Pot size",
  label: "the Board",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-12-20T10:00:00Z",
  startedAt: "2026-12-21T10:01:00Z",
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: { repo: "repo", number: 7 },
  pullRequest: null,
  link: null,
  source: { kind: "board", putBy: "taker", title: "Pot size" },
  taker: { kind: "person", userId: "taker", mateProjectId: "mate-1" },
  takenAt: "2026-12-21T10:00:00Z",
  ...hqFiled("pot", "Pot size", patch.state, { repo: "repo", number: 7 }),
  ...patch,
});
const presses = (task: HqAppTask) => {
  const { release, done, stop, putBack } = boardTaskOffer(OWNER, boardTaskOf(task), [], true);
  return { release, done, stop, putBack };
};
const NONE = { release: false, done: false, stop: false, putBack: false };
const TAKEN = { release: true, done: true, stop: true, putBack: false };

// witness: packages/shared/src/hqIntake.ts | if (task.stored !== undefined) return task.stored; → if (task.state !== "review" && task.stored !== undefined) return task.stored;
it("PJ-DONEOPEN: A done task with an open Draft offers no press of a taken one, though its taker stands on it, and a task HQ is stopping none either; one still taken keeps them, as does every task of an HQ that does not say how it is stored; breaks: Mark done, Put back and Stop stand on a finished task, where HQ refuses them", () => {
  expect({
    done: presses(takenTask({ state: "review", stored: "done" })),
    stopping: presses(
      takenTask({
        state: "stopping",
        stored: "working",
        taker: { kind: "pool", mateProjectId: "mate-2" },
        takenAt: null,
      }),
    ),
    taken: presses(takenTask({ state: "review", stored: "taken" })),
    unsaid: presses(takenTask({ state: "review" })),
  }).toEqual({ done: NONE, stopping: NONE, taken: TAKEN, unsaid: TAKEN });
});

// witness: packages/shared/src/hqIntake.ts |   dropped: task.state === "closed" && stored !== "taken", →   dropped: false,
it("PJ-DROPPEDTAKEN: A task dropped with its Draft offers Put back in line, also when a person had taken it; one that person still has offers their own Put back instead; breaks: a dropped task has no way back in line, or a task somebody still has is put twice", () => {
  expect({
    dropped: presses(takenTask({ state: "closed", stored: "done" })),
    stillTaken: presses(takenTask({ state: "closed", stored: "taken" })),
    unsaid: presses(takenTask({ state: "closed" })),
    nobodys: presses(takenTask({ state: "closed", taker: null, takenAt: null })),
  }).toEqual({
    dropped: { ...NONE, putBack: true },
    stillTaken: TAKEN,
    unsaid: TAKEN,
    nobodys: { ...NONE, putBack: true },
  });
});

// witness: packages/shared/src/zeropsPermissions.ts | LIVE_TASK.has(task.stored) || task.retrying === true → LIVE_TASK.has(task.stored)
it("PJ-RETRYSTOP: A failed task whose Try again has not begun offers Stop, whether it waits for its Mate or for the month's budget, and one nobody asked to try again does not; breaks: a Try again pressed by mistake cannot be taken back while its Mate is away", () => {
  const failed = (word?: string) =>
    presses(
      takenTask({
        state: "failed",
        stored: "failed",
        taker: { kind: "pool", mateProjectId: "mate-2" },
        takenAt: null,
        ...(word === undefined
          ? {}
          : {
              stands: {
                word,
                label: "Waits",
                line: "It waits.",
                tone: "neutral",
                moving: false,
                since: null,
                seen: null,
              },
            }),
      }),
    );
  expect({
    asked: failed("retry-asked"),
    budget: failed("month-spent"),
    ended: failed(),
    other: failed("paused-by-owner"),
  }).toEqual({
    asked: { ...NONE, stop: true },
    budget: { ...NONE, stop: true },
    ended: NONE,
    other: NONE,
  });
});
