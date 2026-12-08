import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import {
  hqAppsScope,
  placementsScope,
  type HqAppValue,
  type PlacementValue,
} from "../families/hqNavigation.ts";
import { settingId, settingScope } from "../families/hqTaskSources.ts";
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

// witness: packages/client-runtime/src/data/adapters/hqTaskBoardRefresh.ts | return app.value.boardRevision ?? 0; → return (app.value.boardRevision ?? 0) + (app.value.intake?.waiting ?? 0);
it("AD127: Navigation refreshes the Board only when HQ advances the application's Board revision", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const projectId = "mate";
  const app = {
    id: APP.appId,
    changes: [],
    intake: { repo: "web", label: "work", waiting: 0 },
  } satisfies HqAppValue;
  const placement = {
    projectId,
    appId: APP.appId,
    mate: { automated: true, task: null },
  } satisfies PlacementValue;
  const publish = (revision: number, app: HqAppValue, placement: PlacementValue) => {
    const source = { kind: "hq", incarnation: "navigation", revision } as const;
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [
        { scope: hqAppsScope(APP.orgId), generation: 0 },
        { scope: placementsScope(APP.orgId), generation: 0 },
      ],
      reset: revision === 1,
      rows: [
        { family: "hqApp", id: APP.appId, revision: source, value: app },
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
    changes: [
      {
        repo: "web",
        number: 7,
        mateProjectId: projectId,
        title: "Update checkout",
        state: "open",
        hasHead: true,
        updatedAt: "2026-11-20T12:00:00Z",
        standing: { draft: { kind: "ready" }, change: null },
        may: [],
        asks: false,
      },
    ],
  } satisfies HqAppValue;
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

// witness: packages/client-runtime/src/data/adapters/hqTaskSources.ts | (intent.write.kind === "task-take" && before.state !== "queued") → (intent.write.kind === "task-take" && before.state !== "held")
it("AD120: A Take receipt replaces its queued task on the Board, preserving needs and history and surviving a Board read begun before the receipt.", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  const earlier = Promise.withResolvers<ReadonlyArray<HqAppTask>>();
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
  let read = () => Promise.resolve<ReadonlyArray<HqAppTask>>([queued, other]);
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({ appTasks: () => read(), takeAppTask: async () => taken }),
    makeId: () => "take",
  });
  const board = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value : null;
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

    await sources.takeTask(APP, "a", "mate");
    const expected = [{ ...taken, ...detail }, other];
    expect(board()).toEqual(expected);

    read = () => {
      laterStarted.resolve();
      return new Promise(() => {});
    };
    earlier.resolve([queued, other]);
    await laterStarted.promise;
    expect(board()).toEqual(expected);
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
  const again = Promise.withResolvers<ReadonlyArray<HqAppTask>>();
  const asked = Promise.withResolvers<void>();
  let read = () => Promise.resolve<ReadonlyArray<HqAppTask>>(first);
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({ appTasks: () => read() }),
    makeId: () => "v5",
  });
  const board = () => {
    const fact = readsOfState(store.state()).fact("hqAppTasks", '["v1","v2"]');
    return fact.kind === "known" ? fact.value : null;
  };
  try {
    const release = sources.demandApp("hqAppTasks", APP);
    await until(store, () => board() !== null);
    release();
    expect(board()).toEqual(first);

    read = () => {
      asked.resolve();
      return again.promise;
    };
    const releaseAgain = sources.demandApp("hqAppTasks", APP);
    await asked.promise;
    expect(board()).toEqual(first);
    again.resolve(fresh);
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
      scopes: [{ scope: hqAppsScope(APP.orgId), generation: 0 }],
      reset: revision === 1,
      rows: [
        {
          family: "hqApp",
          id: APP.appId,
          revision: { kind: "hq", incarnation: "navigation", revision },
          value: { id: APP.appId, changes: [], boardRevision } satisfies HqAppValue,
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
        return Promise.resolve([task("a", "queued", 1)]);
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
