/**
 * Whether a merged Draft's main's previews run it, and the note that wakes the conversation that
 * handed the Draft over once they settle: pure, over HQ's word on the change and its repositories
 * and zcp's runs.
 *
 * @module draftMerged.logic
 */
import type { HqRun, MateChange } from "@t3tools/shared/hqChanges";
import { runsMainSince } from "@t3tools/shared/hqChanges";
import type { HqMateState } from "@t3tools/shared/mateLink";

/** How long after its merge a Draft's conversation waits for main's previews before it is told anyway. */
export const MAIN_PREVIEW_BOUND_MS = 30 * 60_000;

/** A merged Draft as its wake reads it: its number, title and its merge in each repository. */
export interface MergedDraft {
  readonly number: number;
  readonly title: string;
  readonly merges: ReadonlyMap<string, string>;
}

/** The Draft `number` as HQ's changes name it once merged; none while unmerged or with no merge named. */
export const mergedDraftOf = (
  changes: ReadonlyArray<MateChange>,
  number: number,
): MergedDraft | undefined => {
  const change = changes.find((candidate) => candidate.number === number);
  if (change === undefined || change.state !== "merged") return undefined;
  const merges = new Map<string, string>();
  for (const { repo, mergedSha } of change.repos) {
    if (mergedSha !== null) merges.set(repo, mergedSha);
  }
  return merges.size === 0 ? undefined : { number, title: change.title, merges };
};

/** Each repository's `main` head as HQ records it, by name. */
export const mainHeadsOf = (repos: HqMateState["repos"]): ReadonlyMap<string, string | null> =>
  new Map(repos.map((repo) => [repo.name, repo.mainHead]));

/**
 * The repositories whose main's preview the Mate holds off `main` (`stageHead` named and not
 * `main`'s head): a merged Draft's wake waits on none of them, as they never run the merge.
 */
const heldStagesOf = (repos: HqMateState["repos"]): ReadonlySet<string> =>
  new Set(
    repos.flatMap((repo) =>
      repo.stageHead !== undefined && repo.stageHead !== repo.mainHead ? [repo.name] : [],
    ),
  );

/** The merged Draft with only the merges of repositories whose main's preview follows `main`. */
export const followedMergesOf = (draft: MergedDraft, repos: HqMateState["repos"]): MergedDraft => {
  const held = heldStagesOf(repos);
  if (held.size === 0) return draft;
  return { ...draft, merges: new Map([...draft.merges].filter(([repo]) => !held.has(repo))) };
};

/**
 * Where a merged Draft's main's previews stand: each one of its repositories runs `main` since its
 * merge (`runs`), one failed building the Draft's own merge (`failed`), its repositories have none
 * (`none`), or they are still on their way (`waiting`), while zcp's runs could not be read too.
 * A row runs the Draft when the commit of its active version holds it ({@link runsMainSince}), a
 * failed row included: a later merge's failed build leaves it serving the Draft. It failed the
 * Draft only where zcp names the Draft's merge as its failed version's commit (`failedCommit`), so
 * a later merge's failure is never told as the Draft's.
 */
export type MainPreviewVerdict =
  | { readonly kind: "runs"; readonly hosts: ReadonlyArray<string> }
  | { readonly kind: "failed"; readonly hosts: ReadonlyArray<string> }
  | { readonly kind: "none" }
  | {
      readonly kind: "waiting";
      /** The commits rows run that neither the merge nor HQ's main head is: HQ may name them now. */
      readonly unnamed: ReadonlyArray<string>;
    };

export const mainPreviewVerdict = (
  draft: MergedDraft,
  mainHeads: ReadonlyMap<string, string | null>,
  runs: ReadonlyArray<HqRun> | undefined,
): MainPreviewVerdict => {
  // Runs zcp could not tell are no word on them: never `none`.
  if (runs === undefined) return { kind: "waiting", unnamed: [] };
  const mains = runs.filter((run) => run.slot === "main" && draft.merges.has(run.repo));
  if (mains.length === 0) return { kind: "none" };
  const since = (run: HqRun) =>
    runsMainSince(run, [draft.merges.get(run.repo), mainHeads.get(run.repo)]);
  const ran = mains.filter(
    (run) =>
      (run.state === "running" || run.state === "asleep" || run.state === "failed") &&
      since(run) === true,
  );
  const failed = mains.filter(
    (run) =>
      run.state === "failed" &&
      since(run) !== true &&
      run.failedCommit === draft.merges.get(run.repo),
  );
  if (ran.length + failed.length === mains.length) {
    return failed.length === 0
      ? { kind: "runs", hosts: ran.map((run) => run.host) }
      : { kind: "failed", hosts: failed.map((run) => run.host) };
  }
  return {
    kind: "waiting",
    unnamed: mains.flatMap((run) =>
      run.commit !== null && since(run) === false ? [run.commit] : [],
    ),
  };
};

/** Its echo ("I promised nothing") is noise to the person, so a note asks to mention only what was done. */
const IF_PROMISED =
  "do now whatever you told the person you would do once it merged, and mention it only if there was something";

/** The person knows these services as main's preview; Stage is the project's shared environment. */
const mainPreview = (hosts: string) =>
  `main's preview (${hosts}; call it main's preview to the person, never Stage or a hostname)`;

const named = (draft: MergedDraft) => `#${String(draft.number)} "${draft.title}"`;

const hostsLine = (hosts: ReadonlyArray<string>) =>
  hosts.length === 1 ? hosts[0]! : `${hosts.slice(0, -1).join(", ")} and ${hosts.at(-1)!}`;

/** The note the Draft's conversation is woken with once its main's previews settled; none before. */
export const settledNote = (
  draft: MergedDraft,
  verdict: MainPreviewVerdict,
): string | undefined => {
  switch (verdict.kind) {
    case "runs": {
      const hosts = hostsLine(verdict.hosts);
      return `${named(draft)} merged, and ${mainPreview(hosts)} now runs it. Request the change's main routes there, one of each kind of page, and ${IF_PROMISED}; then tell the person in one short line how they answered, saying only what you saw.`;
    }
    case "failed":
      return `${named(draft)} merged, but ${mainPreview(hostsLine(verdict.hosts))} failed to build it. Find out why and tell the person in one short line what failed and what you will do.`;
    case "none":
      return `${named(draft)} merged; no service runs its repository's main. Do now whatever you told the person you would do once it merged, and tell them in one short line that it merged and anything you did.`;
    case "waiting":
      return undefined;
  }
};

/** The note the Draft's conversation is woken with once {@link MAIN_PREVIEW_BOUND_MS} passed unsettled. */
export const boundNote = (draft: MergedDraft): string =>
  `${named(draft)} merged; Mate did not see main's preview run it within 30 minutes. Check main's preview before you say it is done, and tell the person in one short line where it stands.`;
