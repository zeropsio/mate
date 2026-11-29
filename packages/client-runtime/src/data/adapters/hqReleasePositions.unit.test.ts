import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { ReleasePosition } from "@t3tools/shared/hqRelease";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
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

// witness: packages/client-runtime/src/data/adapters/hqTaskBoardRefresh.ts | if (task.state !== "merged") continue; → if (task.state === "queued") continue;
it("AD101: Where an application's merged tasks stand in production is asked of HQ for exactly the changes its tasks' read says merged, and asked again when another of its tasks merges; breaks: a task under way is asked about, or a task that just merged never learns where its change stands", async () => {
  const store = makeAccountStore(AtomRegistry.make());
  let tasks: ReadonlyArray<HqAppTask> = [task("a", "merged", 1), task("b", "working", 2)];
  const asked: Array<ReadonlyArray<string>> = [];
  const sources = makeTaskSourceSettings({
    store,
    api: hqOf({
      appTasks: async () => tasks,
      releasePositions: async (_appId, changes) => {
        asked.push(changes.map(({ repo, number }) => `${repo}:${String(number)}`));
        return changes.map(({ repo, number }): ReleasePosition => ({
          repo,
          number,
          stage: false,
          production: [],
        }));
      },
    }),
    makeId: () => "v-request",
  });
  const positions = () => {
    const fact = readsOfState(store.state()).fact("hqAppReleasePositions", '["v1","v2"]');
    return fact.kind === "known" ? fact.value.asked : null;
  };
  const releaseTasks = sources.demandApp("hqAppTasks", APP);
  const releasePositions = sources.demandApp("hqAppReleasePositions", APP);
  try {
    await until(store, () => (positions()?.length ?? 0) > 0);
    // Only the merged task's change: the one at work is not asked about.
    expect(asked).toEqual([["v4:1"]]);
    tasks = [task("a", "merged", 1), task("b", "merged", 2)];
    sources.again("hqAppTasks", APP);
    await until(store, () => positions()?.length === 2);
    expect({ asked, held: positions() }).toEqual({
      asked: [["v4:1"], ["v4:1", "v4:2"]],
      held: ["v4:1", "v4:2"],
    });
  } finally {
    releasePositions();
    releaseTasks();
    sources.close();
  }
});
