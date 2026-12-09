/**
 * Where an automated Mate's task stands, in one vocabulary for every surface that says it — the
 * task conversation's session band, the project's Automation board, the menu row, Usage: the
 * same word for the same state, and the same dot beside it. Time means one thing too: how long
 * the task worked (`workedWords`, never the wall time since it came), and for one that ended,
 * when it ended (`endedWords`).
 */
import { DEFAULT_HOSTED_APP_URL } from "@t3tools/shared/connectAuth";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { workReference } from "@t3tools/shared/hqWork";
import { formatUsd } from "@t3tools/shared/usageFormat";

import { knownWorkState, pullRequestName, type WorkState } from "../phaseWords.ts";
import { taskWorkStep, taskWorkWord, type TaskStatus } from "./taskWork.ts";

export type { TaskStatus };

/** Where a merged task's change stands in production, as HQ's Work says it (`taskReleaseStanding`). */
export type ReleaseStanding = "live" | "waiting" | "final" | "merged";

/**
 * The change that is a task's work, as HQ's verdict names it (`work.key`): its open change, else
 * its merged one, else, once the task ended, the last it closed. A task still held whose every
 * change closed unmerged is its own work again, and has none. An HQ that answers no verdict: the
 * change it lists.
 */
export function taskWorkChange(
  task: Pick<HqAppTask, "change" | "changes" | "work">,
): NonNullable<HqAppTask["change"]> | null {
  const listed = task.change ?? task.changes?.at(-1) ?? null;
  return task.work === undefined ? listed : workReference(task.work.key).change;
}

/** Where a task's work stands, by HQ's Work verdict on its own record; none while it says none. */
export function taskWorkStanding(
  task: Pick<HqAppTask, "work"> | null | undefined,
): WorkState | undefined {
  return knownWorkState(task?.work?.state);
}

export function taskStatusWords(
  status: TaskStatus,
  standing?: Parameters<typeof taskWorkStep>[1],
  mateName?: string,
): string {
  return taskWorkWord(taskWorkStep(status, standing, mateName));
}

/** A task not over yet: HQ can stop it, and it is on the board's At work or Queued. */
export const isLiveStatus = (status: TaskStatus): boolean =>
  status === "held" ||
  status === "queued" ||
  status === "taken" ||
  status === "starting" ||
  status === "working" ||
  status === "waiting" ||
  status === "stopping";

/** Whether a person's Stop applies: live, and no stop taken yet. */
export const isStoppableStatus = (status: TaskStatus): boolean =>
  isLiveStatus(status) && status !== "stopping";

/**
 * A merged task's status once HQ said where its change stands (`taskReleaseStanding`): live in a
 * production, waiting for a release, final where its application has no production Mate delivers
 * to, or merged with nothing more said. `undefined` while HQ has
 * not been asked; every other status stands as it is.
 */
export function releasedStatus(
  status: TaskStatus,
  standing: ReleaseStanding | undefined,
): TaskStatus | undefined {
  if (status !== "merged") return status;
  switch (standing) {
    case undefined:
      return undefined;
    case "live":
      return "live";
    case "waiting":
      return "unreleased";
    case "final":
      return "final";
    case "merged":
      return "merged";
  }
}

/** How long a task worked, at the minute its Mate reports it: "<1m", "12m", "1h 04m". */
export function workedWords(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${String(minutes)}m`;
  return `${String(Math.floor(minutes / 60))}h ${String(minutes % 60).padStart(2, "0")}m`;
}

/** When a task ended, as of `nowMs`: "just now", "4m ago", "3h ago", "2d ago"; null unknown. */
export function endedWords(endedAt: string | null, nowMs: number): string | null {
  const at = endedAt === null ? Number.NaN : Date.parse(endedAt);
  if (!Number.isFinite(at)) return null;
  const minutes = Math.max(0, Math.floor((nowMs - at) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${String(minutes)}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h ago`;
  return `${String(Math.floor(hours / 24))}d ago`;
}

/** "4m", "3h", "2d": an age as the board's numbers column shows it. */
export function shortAge(fromIso: string | null, nowMs: number): string {
  const from = fromIso === null ? Number.NaN : Date.parse(fromIso);
  if (!Number.isFinite(from)) return "—";
  const minutes = Math.max(0, Math.floor((nowMs - from) / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${String(minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${String(hours)}h`;
  return `${String(Math.floor(hours / 24))}d`;
}

/** A cost as the board says it, in spend's money words (`formatUsd`); "—" where its Mate reported none. */
export function costWords(usd: number | null | undefined): string {
  return usd == null ? "—" : formatUsd(usd);
}

/** A pull request on GitHub as every sheet links it out: GitHub's name for it, and its page. */
export type PullRequestLink = { readonly label: string; readonly href: string } | null;

/** A pull request on GitHub as every sheet links it out: GitHub's name for it, and its page. */
export const pullRequestLink = (
  pullRequest: { readonly number: number; readonly url: string } | null,
): PullRequestLink =>
  pullRequest === null ? null : { label: pullRequestName(pullRequest), href: pullRequest.url };

/** A conversation in Mate, in the environment of the Mate it is in. */
export interface TakenConversationAt {
  readonly environmentId: string;
  readonly conversationId: string;
}

/** Where a task's link opens inside Mate: its path, where it was made for Mate's own address. */
export function taskRoute(link: string | null): string | null {
  if (link === null || !link.startsWith(`${DEFAULT_HOSTED_APP_URL}/`)) return null;
  return link.slice(DEFAULT_HOSTED_APP_URL.length);
}

/**
 * Where a task's conversation opens inside Mate, as an in-app path. A task a person took opens at
 * its card (`?task=`): in the conversation of their Mate it was taken into, where this page holds
 * it; else where HQ's link leads, their Mate (`/mate/<project>`), whose main conversation every Take
 * goes into and which hands the card on to it. Every other task opens where HQ's link leads
 * (`taskRoute`).
 */
export function taskConversationRoute(
  task: Pick<HqAppTask, "id" | "link" | "taker">,
  carried: TakenConversationAt | undefined,
): string | null {
  if (task.taker?.kind !== "person") return taskRoute(task.link);
  if (carried !== undefined) return takenConversationRoute(task.id, carried);
  const route = taskRoute(task.link);
  return route === null ? null : `${route}?task=${encodeURIComponent(task.id)}`;
}

/** A taken task's card in the conversation of the Mate it was taken into, where this page holds it. */
export function takenConversationRoute(taskId: string, carried: TakenConversationAt): string {
  return `/${encodeURIComponent(carried.environmentId)}/${encodeURIComponent(carried.conversationId)}?task=${encodeURIComponent(taskId)}`;
}
