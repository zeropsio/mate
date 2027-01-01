import { boardTaskOf, type HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqProjectMay } from "@t3tools/shared/hqStream";
import type { BoardTask, TaskReader } from "@t3tools/shared/zeropsPermissions";
import { expect, it } from "vite-plus/test";

import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import { liveProjects, ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { accountOf } from "../__fixtures__/operations.ts";
import { settingId, settingScope } from "../families/hqTaskSources.ts";
import { readsOfState } from "../store.ts";
import { boardOffers, boardTaskOffer } from "./boardOffers.ts";

const OWNER: TaskReader = {
  member: { userId: "taker", roleCode: "OWNER", status: "ACTIVE", canCreateProjects: true },
  anyTask: true,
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

const appKey = { orgId: ORG, appId: "shop" };
const yes = (act: string): HqProjectMay => [{ act }];
const no = (act: string, not: string): HqProjectMay => [{ act, not }];
const unread = (act: string): HqProjectMay => [
  { act, not: "unread", line: "Zerops hasn't answered." },
];

/** What HQ says the reader may do: with the organization, and with Shop. */
interface Said {
  readonly org?: HqProjectMay;
  readonly app?: HqProjectMay;
}

/** Shop's open Board, read by `user` whom Zerops gives `role`; `say` is HQ's next word on their rights. */
function openBoard(tasks: ReadonlyArray<HqAppTask>, role: string, first: Said) {
  const store = accountOf([...membershipInputs(role), ...liveProjects(ORG, [{ id: "ada" }])]);
  const say = ({ org, app }: Said) =>
    seedHqNavigation(store, ORG, {
      structure: {
        ...(org === undefined ? {} : { may: org }),
        apps: [
          {
            id: appKey.appId,
            name: "Shop",
            ...(app === undefined ? {} : { may: app }),
            projects: [{ projectId: "ada", name: "Ada", kind: "mate", mate: { face: "" } }],
          },
        ],
        ungrouped: [],
      },
    });
  say(first);
  store.dispatch({
    kind: "rows",
    scope: settingScope("hqAppTasks", appKey),
    generation: 0,
    method: "read",
    via: "hq-stream",
    rows: [
      {
        family: "hqAppTasks",
        id: settingId(appKey),
        revision: { kind: "mate-link", sequence: 1 },
        value: { tasks },
      },
    ],
  });
  return { say, offers: () => boardOffers.derive(readsOfState(store.state()), appKey) };
}

const board = (putBy: string) => ({ kind: "board", putBy, title: "Pot size" }) as const;
const byPerson = (userId: string) => ({ kind: "person", userId, mateProjectId: "ada" }) as const;
/** One task for each verb's line of the shared table: the reader's own (`user`), and a colleague's. */
const BOARD: ReadonlyArray<HqAppTask> = [
  ...["user", "colleague"].flatMap((who) => [
    takenTask({
      id: `held-${who}`,
      state: "held",
      stored: "held",
      source: board(who),
      taker: null,
      takenAt: null,
    }),
    takenTask({
      id: `taken-${who}`,
      state: "taken",
      stored: "taken",
      source: board("third"),
      taker: byPerson(who),
    }),
  ]),
  takenTask({
    id: "stopped",
    state: "stopped",
    stored: "stopped",
    source: board("colleague"),
    taker: null,
  }),
];

/** What the Board offers on each task, each verb by its name. */
const offered = (offers: ReturnType<typeof boardOffers.derive>) =>
  Object.fromEntries(
    Object.entries(offers?.tasks ?? {}).map(([id, offer]) => [
      id,
      [
        ...(["release", "done", "stop", "dropNeed", "putBack"] as const).filter(
          (verb) => offer[verb],
        ),
        ...(offer.words === "edit" ? ["edit"] : []),
      ].join(" "),
    ]),
  );
/** A task's own people keep their verbs whatever HQ says of their rights. */
const OWN = {
  "held-user": "stop dropNeed edit",
  "taken-user": "release done stop",
  "held-colleague": "",
  "taken-colleague": "",
  stopped: "",
};
const ANY = {
  "held-user": "stop dropNeed edit",
  "taken-user": "release done stop",
  "held-colleague": "stop dropNeed edit",
  "taken-colleague": "release stop",
  stopped: "",
};

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | anyTask: rightDecision(org, "any_task")?.allow === true, → anyTask: put === true,
it("PJ-TASKGRANTS: Each press of the Board stands on HQ's word on the reader, every task's for one HQ lets act on any task and a put for one who may push, beside what their own put and take give them, whatever role Zerops names; breaks: a Developer is offered a colleague's Stop, or an Owner loses it", () => {
  const read = (role: string, said: Said) => {
    const offers = openBoard(BOARD, role, said).offers();
    return [offers?.put, offers?.putFrom.length, offered(offers)];
  };
  const reader = { org: no("any_task", "admin_required"), app: no("push_repo", "needs_operator") };
  expect({
    reader: read("ADMIN", reader),
    developer: read("ADMIN", { ...reader, app: yes("push_repo") }),
    owner: read("READ_ONLY", { org: yes("any_task"), app: yes("push_repo") }),
  }).toEqual({
    reader: [false, 0, OWN],
    developer: [true, 0, { ...OWN, stopped: "putBack" }],
    owner: [true, 0, { ...ANY, stopped: "putBack" }],
  });
});

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | anyTask: rightDecision(org, "any_task")?.allow === true, → anyTask: facts.member?.roleCode === "ADMIN",
it("PJ-TASKDEMOTE: HQ taking a right from the reader takes its presses from the Board they have open, though no task on it changed and Zerops has not said so yet, and giving it back returns them; breaks: an old button stands until the page is opened again", () => {
  const open = openBoard(BOARD, "ADMIN", { org: yes("any_task"), app: yes("push_repo") });
  const before = offered(open.offers());
  open.say({ org: no("any_task", "admin_required"), app: no("push_repo", "needs_operator") });
  const demoted = { put: open.offers()?.put, tasks: offered(open.offers()) };
  open.say({ org: yes("any_task"), app: yes("push_repo") });
  expect({ before, demoted, back: offered(open.offers()) }).toEqual({
    before: { ...ANY, stopped: "putBack" },
    demoted: { put: false, tasks: OWN },
    back: { ...ANY, stopped: "putBack" },
  });
});

// witness: packages/client-runtime/src/data/projections/boardOffers.ts | const put = rightDecision(mayOf(org, structure.may), "push_repo")?.allow; → const put = rightDecision(mayOf(org, structure.may), "push_repo")?.allow ?? true;
it("PJ-TASKUNREAD: A right HQ does not say, or says Zerops has not answered for, gives no press and no refusal, and a task's own people keep theirs; breaks: a role read earlier supplies a button HQ then refuses, or New task is hidden as a Reader's", () => {
  const read = (said: Said) => {
    const offers = openBoard(BOARD, "ADMIN", said).offers();
    return [offers?.put, offered(offers)];
  };
  expect({
    unread: read({ org: unread("any_task"), app: unread("push_repo") }),
    unsaid: read({ org: [], app: [] }),
    noList: read({}),
  }).toEqual({
    unread: [undefined, OWN],
    unsaid: [undefined, OWN],
    noList: [undefined, OWN],
  });
});

// witness: packages/shared/src/zeropsPermissions.ts | !retries(member, task) → task.retrying !== true
it("PJ-RETRYUNDO: Whoever pressed Try again on a failed task is offered Stop of it until its Mate begins, also on a task nobody put, and another Developer is not; breaks: a Developer's mistaken Try again runs because only an Owner or Admin may take it back", () => {
  const waiting = {
    word: "retry-asked",
    label: "Waits",
    line: "It waits.",
    tone: "neutral",
    moving: false,
    since: null,
    seen: null,
  } as const;
  const stop = (patch: Pick<HqAppTask, "state"> & Partial<HqAppTask>) =>
    openBoard(
      [
        takenTask({
          source: { kind: "schedule", scheduleId: "nightly", title: "Nightly" } as never,
          taker: { kind: "pool", mateProjectId: "mate-2" },
          takenAt: null,
          stored: patch.state,
          ...patch,
        }),
      ],
      "BASIC_USER",
      { org: no("any_task", "admin_required"), app: yes("push_repo") },
    ).offers()?.tasks?.["pot"]?.stop;
  expect({
    presser: stop({ state: "failed", stands: waiting, retriedBy: "user" }),
    colleague: stop({ state: "failed", stands: waiting, retriedBy: "colleague" }),
    unsaid: stop({ state: "failed", stands: waiting }),
    began: stop({ state: "working" }),
    failedAgain: stop({ state: "failed" }),
  }).toEqual({
    presser: true,
    colleague: false,
    unsaid: false,
    began: false,
    failedAgain: false,
  });
});
