/**
 * The Board's reader-specific asks, from HQ navigation. The menu and the Board share their keys.
 *
 * @module data/projections/boardWaits
 */
import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";

import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { legacyNavigationWork } from "./hqNavigation.ts";

/** One Board task waiting on the reader, with its application's name. */
export interface BoardWait {
  readonly appId: string;
  /** Its application's name, as the menu calls the project. */
  readonly appName: string;
  readonly taskId: string;
  readonly title: string;
  /**
   * When it came to wait on the reader — the task's last question (`askedAt`), or its last need's
   * break (`brokenAt`): the revision a snooze of it holds.
   */
  readonly at: string;
}

export interface BoardWaitsRead {
  readonly asksYou: ReadonlyArray<BoardWait>;
  readonly heldBroken: ReadonlyArray<BoardWait>;
  readonly items: ReadonlyArray<BoardAsk>;
}

interface BoardAskBase {
  readonly appId: string;
  readonly appName: string;
  readonly key: string;
  readonly title: string;
}

export type BoardAsk = BoardAskBase &
  (
    | {
        readonly kind: "change";
        readonly change: { readonly repo: string; readonly number: number };
        readonly mateProjectId: string | undefined;
      }
    | {
        readonly kind: "task";
        readonly taskId: string;
        readonly answer?: BoardWait;
      }
    | { readonly kind: "release-failed"; readonly tag: string }
  );

export const NO_BOARD_WAITS: BoardWaitsRead = { asksYou: [], heldBroken: [], items: [] };

function failedRelease(
  app: HqAppValue,
  id: string,
  viewer: string | undefined,
): BoardAsk | undefined {
  if (viewer === undefined) return undefined;
  for (const environment of app.environments ?? []) {
    if (environment.tier !== "production" || !("release" in environment)) continue;
    const release = environment.release;
    if (release == null || !release.ended || release.landed !== false) continue;
    const presser = environment.jobs.find(
      (job) => job.cause === "release" && job.ref === release.tag && job.requestedBy !== null,
    )?.requestedBy;
    if (presser === viewer)
      return {
        kind: "release-failed",
        key: `release:${release.tag}`,
        appId: app.id ?? id,
        appName: app.name ?? "Unknown",
        title: "Release failed",
        tag: release.tag,
      };
  }
}

export const boardWaits: Projection<string, BoardWaitsRead> = {
  name: "boardWaits",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const asksYou: Array<BoardWait> = [];
    const heldBroken: Array<BoardWait> = [];
    const items: Array<BoardAsk> = [];
    const user = read.fact("organizationUser", orgId);
    for (const id of read.members(hqAppsScope(orgId)).ids) {
      const fact = read.fact("hqApp", id);
      if (fact.kind !== "known") continue;
      const app = fact.value;
      const appName = app.name ?? "Unknown";
      const answers = new Map<string, BoardWait>();
      for (const task of app.asksYou ?? []) {
        const ask = app.asks?.[`t:${task.taskId}`];
        if (app.asks !== undefined && ask?.kind !== "answer") continue;
        const answer: BoardWait = {
          appId: task.appId,
          appName,
          taskId: task.taskId,
          title: task.title,
          at: ask?.since ?? task.askedAt,
        };
        asksYou.push(answer);
        answers.set(task.taskId, answer);
      }
      for (const task of app.heldBroken ?? [])
        heldBroken.push({
          appId: task.appId,
          appName,
          taskId: task.taskId,
          title: task.title,
          at: task.brokenAt,
        });
      const changes = new Map(
        app.changes?.map((change) => [changeWorkKey(change.repo, change.number), change]),
      );
      const tasks = new Map(
        [...(app.asksYou ?? []), ...(app.heldBroken ?? [])].map((task) => [
          task.taskId,
          task.title,
        ]),
      );
      const keys = new Set(Object.keys(app.asks ?? legacyNavigationWork(app).asks));
      if (app.asks === undefined)
        for (const { taskId } of app.heldBroken ?? []) keys.add(`t:${taskId}`);
      for (const key of [...keys].sort(
        (left, right) => Number(right.startsWith("t:")) - Number(left.startsWith("t:")),
      )) {
        const { change, task } = workReference(key);
        const base = { key, appId: id, appName };
        if (change !== null) {
          const record = changes.get(key);
          items.push({
            ...base,
            kind: "change",
            change,
            title: record?.title ?? `Change #${change.number}`,
            mateProjectId: record?.mateProjectId,
          });
        } else if (task !== null) {
          const answer = answers.get(task);
          items.push({
            ...base,
            kind: "task",
            taskId: task,
            title: tasks.get(task) ?? "Task",
            ...(answer === undefined ? {} : { answer }),
          });
        }
      }
      // A rollout can be attributed once the signed-in reader's identity arrives.
      if (user.kind === "known") {
        const failure = failedRelease(app, id, user.value.id);
        if (failure !== undefined) items.push(failure);
      }
    }
    return items.length + asksYou.length + heldBroken.length === 0
      ? NO_BOARD_WAITS
      : { asksYou, heldBroken, items };
  },
  equals: sameValue,
};
