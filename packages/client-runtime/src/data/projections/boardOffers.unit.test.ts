import { boardTaskOf, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { BoardTask, PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import { boardTaskOffer } from "./boardOffers.ts";

const OWNER: PermissionFacts = {
  member: { userId: "u-ivo", roleCode: "OWNER", status: "ACTIVE", canCreateProjects: true },
  project: () => ({}),
};

/** A task of the Board as the verbs read it, stored `stored`, nobody holding it unless `taker` says. */
const stored = (stored: string, taker: BoardTask["taker"] = null): BoardTask => ({
  stored,
  dropped: false,
  putBy: "u-ivo",
  givenBack: false,
  protocol: 2,
  taker,
  forMate: null,
});

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | putBack: put && (task.dropped || task.stored === "stopped"), → putBack: task.dropped || task.stored === "stopped",
it("PJ-PUTBACK: Put back in line stands on a task that ended stopped or dropped and nobody holds, only for whoever may put a New task; breaks: a Reader is offered a put HQ refuses, a merged or done task is offered a second copy, or a person's dropped task they still hold offers it beside its own Put back", () => {
  const offered = (task: BoardTask, put: boolean) => boardTaskOffer(OWNER, task, [], put).putBack;
  const person = { kind: "person", userId: "u-ivo", mateProjectId: "p-lark" } as const;
  expect({
    stopped: offered(stored("stopped"), true),
    dropped: offered({ ...stored("done"), dropped: true }, true),
    stoppedToReader: offered(stored("stopped"), false),
    done: offered(stored("done"), true),
    merged: offered(stored("merged"), true),
    failed: offered(stored("failed"), true),
    queued: offered(stored("queued"), true),
    droppedStillHeld: offered(stored("taken", person), true),
  }).toEqual({
    stopped: true,
    dropped: true,
    stoppedToReader: false,
    done: false,
    merged: false,
    failed: false,
    queued: false,
    droppedStillHeld: false,
  });
});

/** A task Ivo took, as HQ's Board shows it; its taker and take stay on it once it is done. */
const ivosTask = (patch: Pick<HqAppTask, "state"> & Partial<HqAppTask>): HqAppTask => ({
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
  change: { repo: "shop", number: 7 },
  pullRequest: null,
  link: null,
  source: { kind: "board", putBy: "u-ivo", title: "Pot size" },
  taker: { kind: "person", userId: "u-ivo", mateProjectId: "p-lark" },
  takenAt: "2026-12-21T10:00:00Z",
  ...hqFiled("pot", "Pot size", patch.state, { repo: "shop", number: 7 }),
  ...patch,
});
const presses = (task: HqAppTask) => {
  const { release, done, stop, putBack } = boardTaskOffer(OWNER, boardTaskOf(task), [], true);
  return { release, done, stop, putBack };
};
const NONE = { release: false, done: false, stop: false, putBack: false };
const TAKEN = { release: true, done: true, stop: true, putBack: false };

// witness: packages/shared/src/hqIntake.ts |     task.stored ?? →     undefined ??
it("PJ-DONEOPEN: A done task with an open Draft offers no press of a taken one, though its taker stands on it, and a task HQ is stopping none either; one still taken keeps them, as does every task of an HQ that does not say how it is stored; breaks: Mark done, Put back and Stop stand on a finished task, where HQ refuses them", () => {
  expect({
    done: presses(ivosTask({ state: "review", stored: "done" })),
    stopping: presses(ivosTask({ state: "stopping", stored: "taken" })),
    taken: presses(ivosTask({ state: "review", stored: "taken" })),
    unsaid: presses(ivosTask({ state: "review" })),
  }).toEqual({ done: NONE, stopping: NONE, taken: TAKEN, unsaid: TAKEN });
});

// witness: packages/shared/src/hqIntake.ts |   dropped: task.state === "closed" && storedState(task) !== "taken", →   dropped: false,
it("PJ-DROPPEDTAKEN: A task dropped with its Draft offers Put back in line, also when a person had taken it; one that person still has offers their own Put back instead; breaks: a dropped task has no way back in line, or a task somebody still has is put twice", () => {
  expect({
    dropped: presses(ivosTask({ state: "closed", stored: "done" })),
    stillTaken: presses(ivosTask({ state: "closed", stored: "taken" })),
    unsaid: presses(ivosTask({ state: "closed" })),
    nobodys: presses(ivosTask({ state: "closed", taker: null, takenAt: null })),
  }).toEqual({
    dropped: { ...NONE, putBack: true },
    stillTaken: TAKEN,
    unsaid: TAKEN,
    nobodys: { ...NONE, putBack: true },
  });
});
