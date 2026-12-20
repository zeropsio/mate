import type { BoardTask, PermissionFacts } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { boardTaskOffer } from "./boardOffers.ts";

const OWNER: PermissionFacts = {
  member: { userId: "u-ivo", roleCode: "OWNER", status: "ACTIVE", canCreateProjects: true },
  project: () => ({}),
};

/** A task of the Board as the verbs read it, stored `stored`, nobody holding it unless `taker` says. */
const stored = (stored: string, taker: BoardTask["taker"] = null): BoardTask => ({
  stored,
  putBy: "u-ivo",
  givenBack: false,
  protocol: 2,
  taker,
  forMate: null,
});

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | putBack: put && ENDED_STOPPED.has(task.stored), → putBack: ENDED_STOPPED.has(task.stored),
it("PJ-PUTBACK: Put back in line stands on a task that ended stopped or dropped and nobody holds, only for whoever may put a New task; breaks: a Reader is offered a put HQ refuses, a merged or done task is offered a second copy, or a person's dropped task they still hold offers it beside its own Put back", () => {
  const offered = (task: BoardTask, put: boolean) => boardTaskOffer(OWNER, task, [], put).putBack;
  const person = { kind: "person", userId: "u-ivo", mateProjectId: "p-lark" } as const;
  expect({
    stopped: offered(stored("stopped"), true),
    dropped: offered(stored("closed"), true),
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
