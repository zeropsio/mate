/**
 * The Board's reader-specific asks, from HQ navigation. The menu and the Board share their keys.
 *
 * @module data/projections/boardWaits
 */
import { changeWorkKey, workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";

import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import {
  hqAppsScope,
  placementsScope,
  type HqAppValue,
  type PlacementValue,
} from "../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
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
        readonly ask: HqWorkAsk;
      }
    | {
        readonly kind: "task";
        readonly taskId: string;
        readonly answer?: BoardWait;
      }
    | { readonly kind: "release-failed"; readonly tag: string }
  );

export const NO_BOARD_WAITS: BoardWaitsRead = { asksYou: [], heldBroken: [], items: [] };

/** A Mate's current Work as navigation carries it (`project:<id>.mate.work`). */
export type CurrentWork = NonNullable<NonNullable<PlacementValue["mate"]>["work"]>;

/**
 * Each placed Mate's current Work by its Work row's id (`appWorkRecordId`), with the Mate: HQ's
 * selected `app-work` row as navigation carries it for every application, so what waits is named
 * and placed without holding any application's Work.
 */
export function currentWorkOf(
  read: ProjectionReads,
  orgId: string,
): ReadonlyMap<string, { readonly projectId: string; readonly work: CurrentWork }> {
  const current = new Map<string, { readonly projectId: string; readonly work: CurrentWork }>();
  for (const projectId of read.members(placementsScope(orgId)).ids) {
    const placement = read.fact("placement", projectId);
    if (placement.kind !== "known") continue;
    const { appId, mate } = placement.value;
    if (appId == null || mate?.work == null) continue;
    current.set(appWorkRecordId(appId, `work:${mate.work.key}`), { projectId, work: mate.work });
  }
  return current;
}

/**
 * The application's last release to Production when it ended without landing: the one answer to
 * "did the last release fail", whoever reads it (`projectRelease.failed`); the Board's wait is it,
 * asked of whoever pressed it.
 */
export function lastReleaseFailed(app: HqAppValue) {
  for (const environment of app.environments ?? []) {
    if (environment.tier !== "production" || !("release" in environment)) continue;
    const release = environment.release;
    // Historical releases can stand ended without ever having a delivery plan.
    if (release == null || !release.planned || !release.ended || release.landed !== false) continue;
    return release;
  }
}

function failedRelease(
  app: HqAppValue,
  id: string,
  viewer: string,
): Extract<BoardAsk, { kind: "release-failed" }> | undefined {
  const release = lastReleaseFailed(app);
  if (release !== undefined && release.requestedBy === viewer)
    return {
      kind: "release-failed",
      key: `release:${release.tag}`,
      appId: app.id ?? id,
      appName: app.name ?? "Unknown",
      title: "Release failed",
      tag: release.tag,
    };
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
    const current = currentWorkOf(read, orgId);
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
      const asks = app.asks ?? {};
      // Its Work rows only while the open application's surfaces hold them: a released scope's
      // kept rows go stale; navigation's current Work names the rest.
      const held = read.stream(hqAppWorkScope(orgId, id)).demanded;
      for (const [key, ask] of Object.entries(asks).sort(
        ([left], [right]) => Number(right.startsWith("t:")) - Number(left.startsWith("t:")),
      )) {
        const { change, task } = workReference(key);
        const base = { key, appId: id, appName };
        const rowId = appWorkRecordId(id, `work:${key}`);
        const fact = held ? read.fact("hqAppWork", rowId) : undefined;
        const title =
          (fact?.kind === "known" && fact.value.kind === "row"
            ? fact.value.value?.title
            : undefined) ?? current.get(rowId)?.work.title;
        if (change !== null) {
          const record = changes.get(key);
          items.push({
            ...base,
            kind: "change",
            change,
            title: title ?? record?.title ?? "Work details unavailable",
            mateProjectId: record?.mateProjectId,
            ask,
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
