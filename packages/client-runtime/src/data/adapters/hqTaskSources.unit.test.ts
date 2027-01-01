import type { ZeropsUserId } from "@t3tools/contracts";
import type { HqAppTask, HqScheduleView } from "@t3tools/shared/hqIntake";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { hqFiled } from "../../zerops/__fixtures__/hqTaskFiled.ts";
import {
  hqAppsScope,
  placementsScope,
  hqAppBoardScope,
  type HqAppBoardValue,
  type PlacementValue,
} from "../families/hqNavigation.ts";
import { settingId, settingScope } from "../families/hqTaskSources.ts";
import { membersScope } from "../families/organizationMembers.ts";
import { organizationUserFamily } from "../families/organizationUser.ts";
import { scopeOf } from "../families/spec.ts";
import type { HqAppTasksRead } from "../../zerops/hq/client.ts";
import { ASK_CHANGED_WORDS, EDIT_CHANGED_WORDS, hqRefusalWords } from "../../zerops/hq/refusals.ts";
import { appTaskWrites, taskSourceSetting } from "../projections/hqTaskSources.ts";
import { streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { boardVersion } from "./hqTaskBoardRefresh.ts";
import { makeTaskSourceSettings } from "./hqTaskSources.ts";

type TaskSourceApi = Parameters<typeof makeTaskSourceSettings>[0]["api"];
const notFaked = () => Promise.reject(new Error("v0"));
/** An HQ that answers only the calls given; every other call fails. */
const hqOf = (faked: Partial<TaskSourceApi>): TaskSourceApi =>
  new Proxy(faked, {
    get: (target, name) => Reflect.get(target, name) ?? notFaked,
  }) as TaskSourceApi;

const APP = { orgId: "v1", appId: "v2" };
const task = (id: string, state: HqAppTask["state"], number: number): HqAppTask => ({
  id,
  state,
  title: `v-task-${id}`,
  label: "v3",
  url: null,
  mate: null,
  requestedBy: null,
  createdAt: "2026-11-20T12:00:00Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: { repo: "v4", number },
  pullRequest: null,
  link: null,
  ...hqFiled(id, `v-task-${id}`, state, { repo: "v4", number }),
});

/** Resolves once the store says `holds`. */
const until = (store: AccountStore, holds: () => boolean) =>
  new Promise<void>((resolve) => {
    const check = () => {
      if (!holds()) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = store.subscribe(check);
    check();
  });

// witness: packages/client-runtime/src/data/adapters/hqTaskBoardRefresh.ts | return board.boardRevision ?? 0; → return (board.boardRevision ?? 0) + (board.intake?.waiting ?? 0);
it("AD127: Navigation refreshes the Board only when HQ advances the application's Board revision", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const projectId = "mate";
  const app = {
    id: APP.appId,
    intake: { repo: "web", label: "work", waiting: 0, health: null },
  } satisfies HqAppBoardValue;
  const placement = {
    projectId,
    appId: APP.appId,
    mate: { automated: true, task: null },
  } satisfies PlacementValue;
  const publish = (revision: number, app: HqAppBoardValue, placement: PlacementValue) => {
    const source = { kind: "hq", incarnation: "navigation", revision } as const;
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [
        { scope: hqAppsScope(APP.orgId), generation: 0 },
        { scope: hqAppBoardScope(APP.orgId), generation: 0 },
        { scope: placementsScope(APP.orgId), generation: 0 },
      ],
      reset: revision === 1,
      rows: [
        { family: "hqApp", id: APP.appId, revision: source, value: { id: APP.appId } },
        { family: "hqAppBoard", id: APP.appId, revision: source, value: app },
        { family: "placement", id: projectId, revision: source, value: placement },
      ],
      removals: [],
    });
  };
  const signature = () => boardVersion(store.state(), APP.orgId, APP.appId);
  const updatedApp = {
    ...app,
    boardRevision: 17,
    intake: { ...app.intake, waiting: 1 },
  } satisfies HqAppBoardValue;
  const active = {
    ...placement,
    mate: { ...placement.mate, task: { id: "a", title: "Update checkout", url: null } },
  } satisfies PlacementValue;
  try {
    publish(1, app, placement);
    expect(signature()).toBe(0);
    publish(2, { ...app, boardRevision: 17 }, placement);
    const before = signature();
    expect(before).toBeDefined();
    publish(3, updatedApp, active);
    expect(signature()).toBe(before);
    publish(4, { ...updatedApp, boardRevision: 18 }, active);
    expect(signature()).not.toBe(before);
  } finally {
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | (kind === "task-take" && before.state !== "queued") → (kind === "task-take" && before.state !== "held")
it("AD120: A Take HQ answered replaces its queued task on the Board by the task HQ holds now, preserving needs and history and surviving a Board read begun before the answer.", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const earlier = Promise.withResolvers<HqAppTasksRead>();
  const earlierStarted = Promise.withResolvers<void>();
  const laterStarted = Promise.withResolvers<void>();
  const detail = {
    needs: [{ taskId: "prerequisite", state: "met" }],
    history: [{ kind: "ready", at: "2026-11-20T12:01:00Z" }],
  } as const;
  const queued: HqAppTask = { ...task("a", "queued", 1), change: null, ...detail };
  const other = task("b", "queued", 2);
  const taken: HqAppTask = {
    ...task("a", "taken", 1),
    change: null,
    takenAt: "2026-11-20T12:02:00Z",
    taker: { kind: "person", userId: "reader", mateProjectId: "mate" },
  };
  let read = () => Promise.resolve<HqAppTasksRead>({ tasks: [queued, other] });
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => read(),
      pressAppTask: async () => ({}),
      appTask: async () => taken,
    }),
    makeId: () => "take",
  });
  const board = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks : null;
  };
  const release = sources.demandApp("hqAppTasks", APP);
  try {
    await until(store, () => board() !== null);
    read = () => {
      earlierStarted.resolve();
      return earlier.promise;
    };
    sources.again("hqAppTasks", APP);
    await earlierStarted.promise;

    await sources.takeTask(APP, "a", "mate", "words");
    const expected = [{ ...taken, ...detail }, other];
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    expect(board()).toEqual(expected);

    read = () => {
      laterStarted.resolve();
      return new Promise(() => {});
    };
    earlier.resolve({ tasks: [queued, other] });
    await laterStarted.promise;
    expect(board()).toEqual(expected);
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | : (Math.max(since, committed(spec)) + Math.floor(since) + 1) / 2; → : Math.max(since, committed(spec)) + 1;
it("AD-ANSWERLATE: The task HQ is asked for after a take or an edit never replaces a Board read that began later and is already there; breaks: a slow answer puts a finished task back at work on the Board", async () => {
  for (const press of ["take", "edit"] as const) {
    const store = makeAccountStore(AtomRegistry.make());
    const queued: HqAppTask = { ...task("a", "queued", 1), change: null };
    const late = Promise.withResolvers<HqAppTask>();
    const asked = Promise.withResolvers<void>();
    let tasks = [queued];
    const sources = makeTaskSourceSettings({
      store,
      api: hqOf({
        appTasks: () => Promise.resolve({ tasks }),
        pressAppTask: async () => ({}),
        editAppTask: async () => ({}) as never,
        appTask: () => {
          asked.resolve();
          return late.promise;
        },
      }),
      makeId: () => press,
    });
    const shown = () => {
      const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
      return fact.kind === "known" ? fact.value.tasks[0]?.title : undefined;
    };
    const release = sources.demandApp("hqAppTasks", APP);
    try {
      await until(store, () => shown() !== undefined);
      const pressed =
        press === "take"
          ? sources.takeTask(APP, "a", "mate", "words")
          : sources.editTask(APP, "a", { brief: "mine", wordsMark: "words" });
      await asked.promise;
      for (let turn = 0; turn < 20; turn++) await Promise.resolve();
      tasks = [{ ...queued, title: "newest" }];
      sources.again("hqAppTasks", APP);
      await until(store, () => shown() === "newest");
      late.resolve({ ...queued, title: "late" });
      await pressed;
      for (let turn = 0; turn < 20; turn++) await Promise.resolve();
      expect(shown()).toBe("newest");
    } finally {
      release();
      sources.close();
      store.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | if (answer.kind === "done") void standAnswered(key, "task-edit", taskId); → if (answer.kind === "done") await standAnswered(key, "task-edit", taskId);
it("AD-EDIT-ANSWERED: An edit ends with HQ's answer, while the task is still being read again; breaks: the fields open again before the save ends, and its end throws away what was typed since", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const asked = Promise.withResolvers<void>();
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => Promise.resolve({ tasks: [task("a", "queued", 1)] }),
      editAppTask: async () => ({}) as never,
      appTask: () => {
        asked.resolve();
        return new Promise(() => {});
      },
    }),
    makeId: () => "edit",
  });
  try {
    let ended: string | undefined;
    void sources.editTask(APP, "a", { brief: "mine", wordsMark: "words" }).then((answer) => {
      ended = answer.kind;
    });
    await asked.promise;
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    expect(ended).toBe("done");
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | (Math.max(since, committed(spec)) + Math.floor(since) + 1) / 2 → Math.max(entry?.started ?? 0, committed(spec)) + 1
it("AD-ANSWERAHEAD: The task HQ is asked for after an edit stands until the Board read begun after it lands, and that read replaces it; breaks: the Board's newer read is thrown away and another task's title stays old until the next change", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const queued: HqAppTask = { ...task("a", "queued", 1), change: null };
  const one = Promise.withResolvers<HqAppTask>();
  const asked = Promise.withResolvers<void>();
  const board = Promise.withResolvers<{ tasks: HqAppTask[] }>();
  const later = Promise.withResolvers<void>();
  let reads = 0;
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => {
        if (++reads === 1) return Promise.resolve({ tasks: [queued] });
        later.resolve();
        return board.promise;
      },
      editAppTask: async () => ({}) as never,
      appTask: () => {
        asked.resolve();
        return one.promise;
      },
    }),
    makeId: () => "edit",
  });
  const shown = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks[0]?.title : undefined;
  };
  const release = sources.demandApp("hqAppTasks", APP);
  try {
    await until(store, () => shown() !== undefined);
    const pressed = sources.editTask(APP, "a", { brief: "mine", wordsMark: "words" });
    await asked.promise;
    for (let turn = 0; turn < 20; turn++) await Promise.resolve();
    sources.again("hqAppTasks", APP);
    await later.promise;
    one.resolve({ ...queued, title: "one" });
    await until(store, () => shown() === "one");
    board.resolve({ tasks: [{ ...queued, title: "newest" }] });
    await pressed;
    for (let turn = 0; turn < 50; turn++) await Promise.resolve();
    expect(shown()).toBe("newest");
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/operations/boardRefusal.ts | if (cause.reason === "ask_changed") return ASK_CHANGED_WORDS; → if (cause.reason === "ask_changed") return undefined;
it("AD-ACCEPT-READ: An Accept says back HQ's mark of the words the person read; where HQ refuses it because they changed, the press says so and the Board is read again with the new words; breaks: an Owner accepts words they never saw, or is refused beside the old ones", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  let held: HqAppTask = { ...task("a", "approval", 1), brief: "old", wordsMark: "m-old" };
  const said: Array<string | undefined> = [];
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => Promise.resolve({ tasks: [held] }),
      pressAppTask: (_app, _task, _verb, request) => {
        said.push("wordsMark" in request ? request.wordsMark : undefined);
        held = { ...held, brief: "new", wordsMark: "m-new" };
        return Promise.reject(
          new HqError({
            kind: "refused",
            code: "conflict",
            reason: "ask_changed",
            status: 409,
            message: "v5",
          }),
        );
      },
    }),
    makeId: () => "accept",
  });
  const brief = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks[0]?.brief : undefined;
  };
  const release = sources.demandApp("hqAppTasks", APP);
  try {
    await until(store, () => brief() === "old");
    await sources.approveTask(APP, "a", "m-old");
    await until(store, () => brief() === "new");
    const action = appTaskWrites.derive(readsOfState(store.state()), { ...APP, taskIds: ["a"] })[
      "a"
    ];
    expect({ said, action }).toEqual({
      said: ["m-old"],
      action: { kind: "failed", verb: "task-approve", words: ASK_CHANGED_WORDS },
    });
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/operations/boardRefusal.ts | `${called} has it now.` → "This task has been taken again."
it("AD-TAKEOVER: A Done or Put back of an earlier take says who has the task now, or what became of it; a person the members do not name, or the reader's own new take, is the task taken again; breaks: the person hears only that the task moved and has to look for who has it", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const source = { kind: "zerops", version: null } as const;
  for (const [scope, row] of [
    [
      membersScope(APP.orgId),
      {
        family: "organizationMembers",
        id: APP.orgId,
        revision: source,
        value: [
          { id: "cu1", userId: "nina", user: { id: "nina", firstName: "Nina" } },
          { id: "cu2", userId: "ola", user: { id: "ola", firstName: "Ola" } },
        ],
      },
    ],
    [
      scopeOf(organizationUserFamily, APP.orgId),
      {
        family: "organizationUser",
        id: APP.orgId,
        revision: source,
        value: { id: "ola" as ZeropsUserId, email: "ola@shop.example" },
      },
    ],
  ] as const) {
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] as const)
      store.dispatch({ kind: "stream", key: scope, event, now: 0 });
    store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-read",
      members: [APP.orgId],
      rows: [row],
    });
  }
  const answers: ReadonlyArray<object> = [
    { reason: "take_over", taker: "nina" },
    { reason: "take_over", taker: "ola" },
    { reason: "take_over", taker: "gone" },
    { reason: "take_over" },
    { reason: "task_not_taken", state: "done" },
    { reason: "task_not_taken", state: "stopped" },
    { reason: "task_not_taken", state: "queued" },
  ];
  let answer: object = {};
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: APP.orgId,
    fetch: () => Promise.resolve(Response.json({ code: "conflict", ...answer }, { status: 409 })),
    accessToken: () => Promise.resolve({ token: "v6", expiresAt: "2099-01-01T00:00:00Z" }),
    openSocket: () => {
      throw new Error("v7");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "session", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  let id = 0;
  const sources = makeTaskSourceSettings({ store, api, makeId: () => `press-${++id}` });
  const words: Array<unknown> = [];
  try {
    for (const next of answers) {
      answer = next;
      const taskId = `a${words.length}`;
      await sources.doneTask(APP, taskId, "1");
      const action = appTaskWrites.derive(readsOfState(store.state()), {
        ...APP,
        taskIds: [taskId],
      })[taskId];
      words.push(action?.kind === "failed" ? action.words : action);
    }
    expect(words).toEqual([
      "Nina has it now.",
      "This task has been taken again.",
      "This task has been taken again.",
      "This task has been taken again.",
      "This task is already done.",
      "This task was stopped.",
      "Nobody has this task taken now.",
    ]);
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/operations/boardRefusal.ts | if (write === "task-edit" && cause.reason === "ask_changed") return EDIT_CHANGED_WORDS; → if (write === "task-edit" && cause.reason === "ask_changed") return ASK_CHANGED_WORDS;
it("AD-EDIT-READ: An edit of a task whose words somebody rewrote meanwhile says that its own weren't saved and what to do with them; breaks: a person who edits is told to read a request again before they accept it", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const held: HqAppTask = { ...task("a", "queued", 1), brief: "new", wordsMark: "m-new" };
  const said: Array<string | undefined> = [];
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => Promise.resolve({ tasks: [held] }),
      editAppTask: (_app, _task, request) => {
        said.push(request.wordsMark);
        return Promise.reject(
          new HqError({
            kind: "refused",
            code: "conflict",
            reason: "ask_changed",
            status: 409,
            message: "v5",
          }),
        );
      },
    }),
    makeId: () => "edit",
  });
  try {
    await sources.editTask(APP, "a", { brief: "mine", wordsMark: "m-old" });
    const action = appTaskWrites.derive(readsOfState(store.state()), { ...APP, taskIds: ["a"] })[
      "a"
    ];
    expect({ said, action }).toEqual({
      said: ["m-old"],
      action: { kind: "failed", verb: "task-edit", words: EDIT_CHANGED_WORDS },
    });
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/projections/hqTaskSources.ts | if (verb === "task-approve" && state !== undefined && state !== "approval") → if (verb === "task-approve" && state === undefined)
it("AD-ACCEPT-ELSEWHERE: A refused Accept stands beside its task no more once another Owner accepted it; breaks: a task in line, or taken, still says its request changed", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  let held: HqAppTask = { ...task("a", "approval", 1), wordsMark: "m-old" };
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => Promise.resolve({ tasks: [held] }),
      pressAppTask: () => {
        held = { ...task("a", "queued", 1) };
        return Promise.reject(
          new HqError({
            kind: "refused",
            code: "conflict",
            reason: "ask_changed",
            status: 409,
            message: "v5",
          }),
        );
      },
    }),
    makeId: () => "accept",
  });
  const state = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks[0]?.state : undefined;
  };
  const release = sources.demandApp("hqAppTasks", APP);
  try {
    await until(store, () => state() === "approval");
    await sources.approveTask(APP, "a", "m-old");
    await until(store, () => state() === "queued");
    expect(
      appTaskWrites.derive(readsOfState(store.state()), { ...APP, taskIds: ["a"] })["a"],
    ).toBeUndefined();
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/families/hqTaskSources.ts | export const hqAppTasksFamily = detail("hqAppTasks", SUFFIX.hqAppTasks, "kept"); → export const hqAppTasksFamily = detail("hqAppTasks", SUFFIX.hqAppTasks);
it("AD136: An application's tasks stay held when the last screen reading them lets them go: a screen that reads them again draws them at once while HQ answers afresh, and that answer replaces them in place", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const first = [task("a", "queued", 1)];
  const fresh = [task("a", "queued", 1), task("b", "queued", 2)];
  const again = Promise.withResolvers<HqAppTasksRead>();
  const asked = Promise.withResolvers<void>();
  let read = () => Promise.resolve<HqAppTasksRead>({ tasks: first });
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({ appTasks: () => read() }),
    makeId: () => "v5",
  });
  const board = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks : null;
  };
  try {
    const release = sources.demandApp("hqAppTasks", APP);
    await until(store, () => board() !== null);
    release();
    await until(store, () => !streamOf(store.state(), settingScope("hqAppTasks", APP)).demanded);
    expect(board()).toEqual(first);

    read = () => {
      asked.resolve();
      return again.promise;
    };
    const releaseAgain = sources.demandApp("hqAppTasks", APP);
    await asked.promise;
    expect(board()).toEqual(first);
    again.resolve({ tasks: fresh });
    await until(store, () => board()?.length === 2);
    expect(board()).toEqual(fresh);
    releaseAgain();
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | again: !current(spec as SettingRead<Family>), → again: true,
it("AD141: An application's Board demanded again at the Board revision its held read was sent at is not read again, and is read again once the revision moves; breaks: each opening of a Mate, its pill handed from the stand-in to the conversation, reads the whole Board two or three times", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const navigate = (revision: number, boardRevision: number) =>
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [
        { scope: hqAppsScope(APP.orgId), generation: 0 },
        { scope: hqAppBoardScope(APP.orgId), generation: 0 },
      ],
      reset: revision === 1,
      rows: [
        {
          family: "hqApp",
          id: APP.appId,
          revision: { kind: "hq", incarnation: "navigation", revision },
          value: { id: APP.appId },
        },
        {
          family: "hqAppBoard",
          id: APP.appId,
          revision: { kind: "hq", incarnation: "navigation", revision },
          value: { id: APP.appId, boardRevision } satisfies HqAppBoardValue,
        },
      ],
      removals: [],
    });
  /** The Board revision the navigation held as each Board read was sent. */
  const sentAt: Array<number | null> = [];
  const moved = Promise.withResolvers<void>();
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: () => {
        const at = boardVersion(store.state(), APP.orgId, APP.appId);
        sentAt.push(at);
        if (at === 18) moved.resolve();
        return Promise.resolve({ tasks: [task("a", "queued", 1)] });
      },
    }),
    makeId: () => "v5",
  });
  const live = () =>
    streamOf(store.state(), settingScope("hqAppTasks", APP)).phase === "live" &&
    readsOfState(store.state()).fact("hqAppTasks", settingId(APP)).kind === "known";
  try {
    navigate(1, 17);
    const standIn = sources.demandApp("hqAppTasks", APP);
    await until(store, live);
    standIn();
    await until(store, () => !live());
    const conversation = sources.demandApp("hqAppTasks", APP);
    await until(store, live);
    navigate(2, 18);
    await moved.promise;
    expect(sentAt).toEqual([17, 18]);
    conversation();
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | return { tasks: entries, ...(unread.length === 0 ? {} : { unread: unread.length }) }; → return { tasks: entries };
it("AD-UNREADTASK: One task of an application this build cannot read leaves the others on its Board and is counted; breaks: the whole Board says its tasks could not be read, or hides that one is missing", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: APP.orgId,
    fetch: () =>
      Promise.resolve(
        Response.json({ tasks: [task("a", "queued", 1), { id: "odd" }, task("b", "queued", 2)] }),
      ),
    accessToken: () => Promise.reject(new Error("v6")),
    openSocket: () => {
      throw new Error("v7");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "v8", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  const sources = makeTaskSourceSettings({ store, api, makeId: () => "v5" });
  const release = sources.demandApp("hqAppTasks", APP);
  const setting = () =>
    taskSourceSetting.derive(readsOfState(store.state()), { family: "hqAppTasks", ...APP }).setting;
  try {
    await until(store, () => setting().state === "known" || setting().state === "failed");
    expect(setting()).toMatchObject({
      state: "known",
      held: [{ id: "a" }, { id: "b" }],
      unread: 1,
    });
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/zerops/hq/client.ts | const HQ_TASK_READ = "with=review&with=approval"; → const HQ_TASK_READ = "with=approval";
it("AD145: A chapter naming a task the Board's read does not hold reads that task's own record once, never the whole Board again, and a done task whose change is still open reads In review; breaks: each chapter of an older task reads the whole Board a second time, or shows Done while its change waits for review", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  /** What HQ was asked, as its paths and queries. */
  const asked: Array<string> = [];
  const old = { ...task("old", "done", 7), endedAt: "2026-11-01T12:00:00Z" };
  // HQ as S20a states it: the detail reads `review` for a done task with an open change only to a
  // reader that says `with=review`; an id the application holds no task for is `task_not_found`.
  const api = makeHqApi({
    reloadRequired: () => {},
    address: "https://hq.invalid",
    orgId: APP.orgId,
    fetch: (input) => {
      const url = new URL(input);
      asked.push(`${url.pathname}${url.search}`);
      if (url.pathname === `/api/apps/${APP.appId}/tasks`)
        return Promise.resolve(Response.json({ tasks: [task("live", "queued", 1)] }));
      if (url.pathname === `/api/apps/${APP.appId}/tasks/old`)
        return Promise.resolve(
          Response.json({
            task: {
              ...old,
              state: url.searchParams.getAll("with").includes("review") ? "review" : "done",
            },
          }),
        );
      return Promise.resolve(
        Response.json({ code: "not_found", reason: "task_not_found" }, { status: 404 }),
      );
    },
    accessToken: () => Promise.reject(new Error("v6")),
    openSocket: () => {
      throw new Error("v7");
    },
    now: () => 0,
    kept: {
      read: () => ({ token: "v8", expiresAtMs: Number.MAX_SAFE_INTEGER }),
      keep: () => {},
      forget: () => {},
    },
  });
  const sources = makeTaskSourceSettings({ store, api, makeId: () => "v5" });
  const fact = <F extends "hqAppTasks" | "hqAppNamedTasks">(family: F) =>
    readsOfState(store.state()).fact(family, settingId(APP));
  const board = sources.demandApp("hqAppTasks", APP);
  const chapters = [sources.wantTask(APP, "old"), sources.wantTask(APP, "gone")];
  try {
    await until(store, () => fact("hqAppTasks").kind === "known");
    const named = sources.demandApp("hqAppNamedTasks", APP);
    await until(store, () => {
      const held = fact("hqAppNamedTasks");
      return held.kind === "known" && held.value.asked.length > 0;
    });
    const held = fact("hqAppNamedTasks");
    expect(held.kind === "known" ? held.value : null).toEqual({
      asked: ["gone", "old"],
      tasks: [{ ...old, state: "review" }],
    });
    expect(asked.filter((path) => path.startsWith(`/api/apps/${APP.appId}/tasks?`))).toHaveLength(
      1,
    );
    expect(asked.filter((path) => path.startsWith(`/api/apps/${APP.appId}/tasks/`)).sort()).toEqual(
      [
        `/api/apps/${APP.appId}/tasks/gone?with=review&with=approval`,
        `/api/apps/${APP.appId}/tasks/old?with=review&with=approval`,
      ],
    );
    named();
  } finally {
    for (const release of chapters) release();
    board();
    sources.close();
    store.close();
  }
});

function scheduleCards() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const list = Promise.withResolvers<readonly HqScheduleView[]>();
  const refusal = { code: "invalid", reason: "time_zone" };
  const words = hqRefusalWords(refusal);
  const rule = { every: "day", at: "09:00", timeZone: "UTC" } as const;
  const made = { name: "B", brief: "Check updates", rule, id: "b", nextAt: "2026-12-28T09:00:00Z" };
  let id = 0;
  const sources = makeTaskSourceSettings({
    store,
    makeId: () => String(++id),
    api: hqOf({
      schedules: () => list.promise,
      makeSchedule: async (_, request) => {
        if (request.rule.timeZone === "Europe/Unknown")
          throw new HqError({ ...refusal, kind: "refused", message: words });
        return {};
      },
    }),
  });
  const key = { family: "hqAppSchedules", ...APP } as const;
  return {
    words,
    list,
    made,
    press: (name: string) =>
      sources.write(
        { ...APP, scheduleCard: name },
        {
          kind: "schedule-make",
          request: {
            card: `schedule:p:t:${name}`,
            name,
            brief: made.brief,
            rule: name === "A" ? { ...rule, timeZone: "Europe/Unknown" } : rule,
          },
        },
      ),
    action: (scheduleCard: string) =>
      registry.get(store.data.project(taskSourceSetting, { ...key, scheduleCard })).action,
    refreshed: () =>
      until(store, () => {
        const { setting } = taskSourceSetting.derive(readsOfState(store.state()), key);
        return setting.state === "failed" || (setting.state === "known" && !setting.checking);
      }),
    close: () => {
      sources.close();
      store.close();
      registry.dispose();
    },
  };
}

// witness: packages/client-runtime/src/data/families/hqTaskSources.ts | [family, settingId(key), key.scheduleCard] → [family, settingId(key)]
it("AD-SCHEDULE: Each schedule card keeps its own answer when another card in the project writes.", async () => {
  for (const order of ["AB", "BA"]) {
    const cards = scheduleCards();
    try {
      for (const name of order) await cards.press(name);
      expect(cards.action("B").kind).toBe("working");
      cards.list.resolve([cards.made]);
      await cards.refreshed();
      expect(cards.action("A")).toEqual({
        kind: "failed",
        verb: "schedule-make",
        words: cards.words,
      });
      expect(cards.action("B")).toEqual({ kind: "done", verb: "schedule-make" });
      expect(cards.action("C").kind).toBe("idle");
    } finally {
      cards.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqSettingsReads.ts | if (failed || (phase === "live" → if ((phase === "live"
it("AD-SCHEDULE-READ: If the list fails after HQ accepts a schedule, the card knows the make succeeded.", async () => {
  const cards = scheduleCards();
  try {
    await cards.press("B");
    const refusal = { code: "app_not_found", reason: undefined };
    cards.list.reject(
      new HqError({ ...refusal, kind: "refused", message: hqRefusalWords(refusal) }),
    );
    await cards.refreshed();
    expect(cards.action("B")).toEqual({ kind: "done", verb: "schedule-make" });
  } finally {
    cards.close();
  }
});

// witness: packages/client-runtime/src/data/operations/executors/hqTaskSources.ts | api.adoptSchedule(appId, write.scheduleId, write.basis) → api.adoptSchedule(appId, appId, write.basis)
it("AD-ADOPT: After adoption, a conflict or a lost answer, a delayed list cannot restore the old offer.", async () => {
  for (const answer of ["accepted", "conflict", "lost"]) {
    const store = makeAccountStore(AtomRegistry.make());
    const earlier = Promise.withResolvers<readonly HqScheduleView[]>();
    const started = Promise.withResolvers<void>();
    const adopted = {
      id: "s",
      name: "Upkeep",
      brief: "Check updates",
      rule: { every: "day", at: "09:00", timeZone: "UTC" },
      nextAt: "2027-01-04T09:00:00Z",
      may: [],
    } as const;
    const before = { ...adopted, nextAt: null, may: [{ act: "adopt", basis: "1" }] } as const;
    let sent: readonly string[] | undefined;
    const sources = makeTaskSourceSettings({
      store,
      makeId: () => "request",
      api: hqOf({
        schedules: async () => {
          if (sent) return [adopted];
          started.resolve();
          return earlier.promise;
        },
        adoptSchedule: async (...args) => {
          sent = args;
          if (answer === "conflict")
            throw new HqError({
              kind: "refused",
              status: 409,
              code: "conflict",
              reason: "schedule_changed",
              message: "Changed",
            });
          if (answer === "lost")
            throw new HqError({ kind: "uncertain", code: "network", message: "Lost" });
          return adopted;
        },
      }),
    });
    const family = "hqAppSchedules";
    const release = sources.demandApp(family, APP);
    try {
      await started.promise;
      const after = answer === "accepted" ? sources.schedulesAfterDecision(APP) : 0;
      await sources.write(APP, {
        kind: "schedule-adopt",
        scheduleId: before.id,
        basis: before.may[0].basis,
      });
      expect(sent).toEqual([APP.appId, before.id, "1"]);
      earlier.resolve([before]);
      await until(store, () => streamOf(store.state(), settingScope(family, APP)).phase === "live");
      const { setting } = taskSourceSetting.derive(readsOfState(store.state()), { family, ...APP });
      expect(setting).toMatchObject({ state: "known", held: [adopted] });
      expect(setting.state === "known" && setting.sequence).toBeGreaterThan(after);
    } finally {
      release();
      sources.close();
      store.close();
    }
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | spec.family === "hqAppWebhooks" → spec.family === "hqAppSchedules"
it("AD-SOURCEOPEN: Entering Task sources reads a replacement webhook even while another view holds the old list.", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const hook = {
    id: "a",
    name: "Alerts",
    url: "https://example.test/a",
    createdAt: "2026-12-30T14:05:00.000Z",
  };
  let current = hook;
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({ webhooks: async () => [current] }),
    makeId: () => "request",
  });
  const family = "hqAppWebhooks";
  const live = () => streamOf(store.state(), settingScope(family, APP)).phase === "live";
  const release = sources.demandApp(family, APP);
  try {
    await until(store, live);
    current = { ...hook, id: "b", url: "https://example.test/b" };
    const leave = sources.demandApp(family, APP);
    await until(store, live);
    expect(readsOfState(store.state()).fact(family, settingId(APP))).toMatchObject({
      value: [current],
    });
    leave();
  } finally {
    release();
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/reducer.ts | case "hqAppTasks": → case "hqAppTasks": return null;
it("AD-BOARD-ACCESS: A role change keeps the open Board and named tasks without prices until HQ answers or denies access", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const queued = { ...task("v3", "queued", 1), spentUsd: 9 };
  const old = { ...task("v4", "done", 2), spentUsd: 8 };
  const refresh = Promise.withResolvers<HqAppTasksRead>();
  refresh.promise.catch(() => {});
  let changed = false;
  const sources = makeTaskSourceSettings({
    store,
    makeId: () => "v5",
    api: hqOf({
      appTasks: async () => (changed ? refresh.promise : { tasks: [queued] }),
      appTask: async () => old,
    }),
  });
  const fact = (family: "hqAppTasks" | "hqAppNamedTasks") =>
    readsOfState(store.state()).fact(family, settingId(APP));
  try {
    sources.demandApp("hqAppTasks", APP);
    await until(store, () => fact("hqAppTasks").kind === "known");
    sources.wantTask(APP, old.id);
    sources.demandApp("hqAppNamedTasks", APP);
    await until(store, () => fact("hqAppNamedTasks").kind === "known");
    changed = true;
    store.dispatch({ kind: "forget-hq-prices", orgId: APP.orgId });
    sources.accessChanged();
    expect(fact("hqAppTasks")).toMatchObject({
      kind: "known",
      value: { tasks: [{ ...queued, spentUsd: null }] },
    });
    expect(fact("hqAppNamedTasks")).toMatchObject({
      kind: "known",
      value: { asked: [old.id], tasks: [{ ...old, spentUsd: null }] },
    });
    refresh.reject(new HqError({ kind: "refused", code: "forbidden", status: 403, message: "v6" }));
    await until(
      store,
      () => streamOf(store.state(), settingScope("hqAppTasks", APP)).phase === "refused",
    );
    expect(fact("hqAppTasks").kind).toBe("withheld");
  } finally {
    sources.close();
    store.close();
  }
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | if (latest.kind === "known" && latest.value.requestId === requestId) → if (latest.kind === "known" && latest.value.requestId === requestId && change.kind === "schedule-make")
it("AD-SOURCERETURN: A completed adoption or webhook deletion stays done after the last reader leaves and returns.", async () => {
  const results = [];
  for (const family of ["hqAppSchedules", "hqAppWebhooks"] as const) {
    const store = makeAccountStore(AtomRegistry.make());
    const schedule = {
      id: "s",
      name: "Updates",
      brief: "Check updates",
      rule: { every: "day", at: "09:00", timeZone: "UTC" },
      nextAt: null,
    } as const;
    const sources = makeTaskSourceSettings({
      store,
      makeId: () => "request",
      api: hqOf({
        schedules: async () => [schedule],
        adoptSchedule: async () => schedule,
        webhooks: async () => [],
        deleteWebhook: async () => undefined,
      }),
    });
    const read = () => taskSourceSetting.derive(readsOfState(store.state()), { family, ...APP });
    const live = () => streamOf(store.state(), settingScope(family, APP)).phase === "live";
    let release = sources.demandApp(family, APP);
    try {
      await until(store, live);
      await sources.write(
        APP,
        family === "hqAppSchedules"
          ? { kind: "schedule-adopt", scheduleId: "s", basis: "1" }
          : { kind: "webhook-delete", webhookId: "hook" },
      );
      await until(store, live);
      expect(read().action.kind).toBe("done");
      release();
      await until(store, () => !store.state().facts.has(`${family}:${settingId(APP)}`));
      release = sources.demandApp(family, APP);
      await until(store, live);
      results.push(read().action.kind);
    } finally {
      release();
      sources.close();
      store.close();
    }
  }
  expect(results).toEqual(["done", "done"]);
});

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | if (closed || asked !== access || task === null) return; → if (closed || task === null) return;
it("AD-PUT-ACCESS: A task read after a Take across a role change does not put its price on the Board", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const queued = task("a", "queued", 1);
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<HqAppTask>();
  let read = () => Promise.resolve<HqAppTasksRead>({ tasks: [queued] });
  const sources = makeTaskSourceSettings({
    store,
    makeId: () => "take",
    api: hqOf({
      appTasks: () => read(),
      pressAppTask: async () => ({}),
      appTask: () => {
        asked.resolve();
        return answer.promise;
      },
    }),
  });
  const board = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.tasks : null;
  };
  const release = sources.demandApp("hqAppTasks", APP);
  try {
    await until(store, () => board() !== null);
    read = () => new Promise(() => {});
    await sources.takeTask(APP, "a", "mate", "words");
    await asked.promise;
    sources.accessChanged();
    answer.resolve({ ...task("a", "taken", 1), spentUsd: 9 });
    for (let turn = 0; turn < 10; turn++) await Promise.resolve();
    expect(board()).toEqual([queued]);
  } finally {
    release();
    sources.close();
    store.close();
  }
});
