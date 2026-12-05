/**
 * What a release carried, as its row says it: the commits HQ compares from the release before it
 * to its own, per repository it moved (`carriedReads`, `movedCommits`).
 *
 * A release lists one whole sha per service and nothing else, so a row built from it alone can
 * say `api 3f9c1b2` and not what that is; the comparison answers the rest.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module releaseCarried
 */

import type { FlowReleaseRow } from "./release.ts";
import { changeTitle } from "./projectFlow.ts";
import { historyLine } from "./groupHistory.ts";
import { shortCommit } from "./release.ts";
import { movedCount, type Moved } from "./releaseCompare.ts";

/** A release row's two lines: what it carried, over who, when and the shas. */
interface ReleaseDescription {
  readonly primary: string;
  readonly secondary: string;
}

/**
 * What a release row says it carried: the newest commit's subject, the service it moved only
 * where it moved more than one repository, and how many more commits came with it — HQ's count,
 * past what it listed; under it, who wrote that commit and how long ago, then the per-service
 * shas the row said before (`line`).
 *
 * `undefined` where nothing carried is known — the row keeps its shas alone. The author goes
 * through {@link historyLine}, so a Mate's change is its name here exactly as it is in the
 * history.
 */
export function releaseDescription(
  carried: ReadonlyArray<Moved>,
  /** `FlowReleaseRow.line`: the per-service shas. */
  line: string,
  now: number,
  names?: {
    readonly mateNames?: ReadonlyMap<string, string> | undefined;
    readonly groupName?: string | undefined;
  },
): ReleaseDescription | undefined {
  const [lead] = carried;
  const head = lead?.commits[0];
  if (lead === undefined || head === undefined) return undefined;
  const { count, atLeast } = movedCount(carried);
  const more = count - 1;
  const primary =
    (carried.length > 1 ? `${lead.services[0] ?? lead.repository}: ` : "") +
    head.subject +
    (more > 0 ? `, +${String(more)}${atLeast ? "+" : ""} more` : "");
  const byline = historyLine(
    {
      sha: head.sha,
      shortSha: shortCommit(head.sha),
      subject: head.subject,
      author: head.authorName,
      at: head.at,
      change: head.change,
      deployedTo: [],
      tags: [],
    },
    now,
    names,
  );
  return { primary, secondary: byline === undefined ? line : `${byline} · ${line}` };
}

/** What a release row's chevron does, for a screen reader. */
export function releaseCarriedToggleLabel(tag: string, open: boolean): string {
  return `${open ? "Hide" : "Show"} what ${tag} carried`;
}

/** A roll back's row: the release it went back to, over its shas. */
export function rolledBackDescription(tag: string, line: string): ReleaseDescription {
  return { primary: `Rolled back to ${tag}`, secondary: line };
}

/**
 * The repositories a release carried changes of, from every one HQ compared for it: one it moved
 * no commit in is none of what the release carried, and its opened row does not list it.
 */
export const reposCarried = (moved: ReadonlyArray<Moved>): ReadonlyArray<Moved> =>
  moved.filter((read) => read.commits.length > 0);

type Listed = Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "history">;

const changeKey = (change: { readonly repo: string; readonly number: number }) =>
  `${change.repo}#${String(change.number)}`;

/** Whether the release didn't go through: its deploy failed, or HQ refused it. */
const failed = (release: Listed) =>
  release.standing !== "live" &&
  (release.standing === "deploy-failed" || release.verdict !== "approved");

/**
 * Whether a release's failure is over: it didn't go live, and a newer release is live. It is then
 * history, said quietly; only a failure with nothing live after it keeps its pill. `every` is the
 * production's releases, newest first.
 */
export function releaseFailureIsOver(release: Listed, every: ReadonlyArray<Listed>): boolean {
  if (!failed(release)) return false;
  const at = every.findIndex((each) => each.tag === release.tag);
  const live = every.findIndex((each) => each.standing === "live");
  return at !== -1 && live !== -1 && live < at;
}

/** What a release is titled by among the others. */
type ReleaseTitle =
  /** It carries exactly the changes of the release before it, which didn't go live. */
  | { readonly kind: "again"; readonly of: string; readonly text: string }
  /** The name of its sole change or the count of changes it carried. */
  | { readonly kind: "change"; readonly text: string };

/**
 * A release's title among the others, from the changes each row already lists (`history.changes`):
 * one that carries exactly the changes of the release before it, which didn't go live, is those
 * changes released again and says so, so three releases of one change never read as three changes.
 * Otherwise it names one change or counts the group. `every` is the production's releases, newest first.
 */
export function releaseTitle(
  release: Listed,
  every: ReadonlyArray<Listed>,
): ReleaseTitle | undefined {
  const changes = release.history?.changes;
  if (changes === undefined || changes[0] === undefined) return undefined;
  const at = every.findIndex((each) => each.tag === release.tag);
  const before = at === -1 ? undefined : every[at + 1];
  const carried = new Set(changes.map(changeKey));
  if (
    before !== undefined &&
    failed(before) &&
    before.history !== undefined &&
    before.history.changes.length === carried.size &&
    before.history.changes.every((change) => carried.has(changeKey(change)))
  )
    return {
      kind: "again",
      of: before.tag,
      text: `Same changes as ${before.tag}, released again`,
    };
  const title = changes.length === 1 ? changeTitle(changes[0].title) : `${changes.length} changes`;
  return { kind: "change", text: title };
}
