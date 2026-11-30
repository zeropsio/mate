/**
 * How a release's row reads among the others on its production's list: what it is titled by, and
 * whether a failure of it is over. Pure: no React.
 */
import { RELEASE_DIDNT_GO_LIVE } from "@t3tools/client-runtime/zerops/flow";
import type { FlowReleaseRow, Moved } from "@t3tools/client-runtime/zerops";

import { changeTitle } from "@t3tools/client-runtime/zerops/projectFlow";
import { releaseRowTone } from "./ZeropsProjectRow.logic";

/**
 * The repositories a release carried changes of, from every one HQ compared for it: one it moved
 * no commit in is none of what the release carried, and its opened row does not list it.
 */
export const reposCarried = (moved: ReadonlyArray<Moved>): ReadonlyArray<Moved> =>
  moved.filter((read) => read.commits.length > 0);

type Listed = Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "history">;

/** A failure that is over, as its row says it: the pill's words, quiet. */
export const DIDNT_GO_LIVE_QUIET = RELEASE_DIDNT_GO_LIVE.toLocaleLowerCase();

const changeKey = (change: { readonly repo: string; readonly number: number }) =>
  `${change.repo}#${String(change.number)}`;

/** Whether the release didn't go through: its deploy failed, or HQ refused it. */
const failed = (release: Listed) => releaseRowTone(release) !== "ok";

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
