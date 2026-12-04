/**
 * The Board's reader-specific asks, from HQ navigation. The menu and the Board share their keys.
 *
 * @module data/projections/boardWaits
 */
import { changeWorkKey, workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";

import { appWorkRecordId } from "../families/hqAppWork.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { legacyNavigationWork } from "./hqNavigation.ts";
import { zeropsViewerId } from "./zeropsPeople.ts";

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
        readonly ask?: HqWorkAsk;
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
  viewer: string,
): Extract<BoardAsk, { kind: "release-failed" }> | undefined {
  for (const environment of app.environments ?? []) {
    if (environment.tier !== "production" || !("release" in environment)) continue;
    const release = environment.release;
    // Historical releases can stand ended without ever having a delivery plan.
    if (release == null || !release.planned || !release.ended || release.landed !== false) continue;
    if (release.requestedBy !== viewer) continue;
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

/** The Board's own waits, independent of the application's Work asks and their display details. */
export function boardWaitsOf(app: HqAppValue, appId: string, viewer: string | undefined) {
  const appName = app.name ?? "Unknown";
  return {
    asksYou: (app.asksYou ?? []).map((task): BoardWait => ({
      appId: task.appId,
      appName,
      taskId: task.taskId,
      title: task.title,
      at: task.askedAt,
    })),
    heldBroken: (app.heldBroken ?? []).map((task): BoardWait => ({
      appId: task.appId,
      appName,
      taskId: task.taskId,
      title: task.title,
      at: task.brokenAt,
    })),
    failed: viewer === undefined ? undefined : failedRelease(app, appId, viewer),
  };
}

export const boardWaits: Projection<string, BoardWaitsRead> = {
  name: "boardWaits",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const asksYou: Array<BoardWait> = [];
    const heldBroken: Array<BoardWait> = [];
    const items: Array<BoardAsk> = [];
    const viewer = zeropsViewerId(read, orgId);
    for (const id of read.members(hqAppsScope(orgId)).ids) {
      const fact = read.fact("hqApp", id);
      if (fact.kind !== "known") continue;
      const app = fact.value;
      const appName = app.name ?? "Unknown";
      const board = boardWaitsOf(app, id, viewer);
      const answers = new Map<string, BoardWait>();
      for (const task of board.asksYou) {
        const ask = app.asks?.[`t:${task.taskId}`];
        if (app.asks !== undefined && ask?.kind !== "answer") continue;
        const answer = ask === undefined ? task : { ...task, at: ask.since };
        asksYou.push(answer);
        answers.set(task.taskId, answer);
      }
      heldBroken.push(...board.heldBroken);
      const changes = new Map(
        app.changes?.map((change) => [changeWorkKey(change.repo, change.number), change]),
      );
      const tasks = new Map(
        [...(app.asksYou ?? []), ...(app.heldBroken ?? [])].map((task) => [
          task.taskId,
          task.title,
        ]),
      );
      const asks = app.asks ?? legacyNavigationWork(app).asks;
      const keys = new Set(Object.keys(asks));
      if (app.asks === undefined)
        for (const { taskId } of app.heldBroken ?? []) keys.add(`t:${taskId}`);
      for (const key of [...keys].sort(
        (left, right) => Number(right.startsWith("t:")) - Number(left.startsWith("t:")),
      )) {
        const { change, task } = workReference(key);
        const base = { key, appId: id, appName };
        const fact = read.fact("hqAppWork", appWorkRecordId(id, `work:${key}`));
        const title =
          fact.kind === "known" && fact.value.kind === "row" ? fact.value.value?.title : undefined;
        if (change !== null) {
          const record = changes.get(key);
          const ask = asks[key];
          items.push({
            ...base,
            kind: "change",
            change,
            title: title ?? record?.title ?? "Work details unavailable",
            mateProjectId: record?.mateProjectId,
            ...(ask === undefined ? {} : { ask }),
          });
        } else if (task !== null) {
          const answer = answers.get(task);
          items.push({
            ...base,
            kind: "task",
            taskId: task,
            title: title ?? tasks.get(task) ?? "Task",
            ...(answer === undefined ? {} : { answer }),
          });
        }
      }
      if (board.failed !== undefined) items.push(board.failed);
    }
    return items.length + asksYou.length + heldBroken.length === 0
      ? NO_BOARD_WAITS
      : { asksYou, heldBroken, items };
  },
  equals: sameValue,
};
