import { listWords } from "@t3tools/shared/listWords";
import type { HqMergeRefusal } from "@t3tools/shared/hqChanges";

import { changeReference } from "./baseNote.ts";
import { knownRefusalWords } from "./hq/refusals.ts";

type TitleOf = (number: number) => string | undefined;

/**
 * HQ's merge reasons (its protocol, Merge) this table words of the change as it stands; every other
 * one is said as the press's own refusal says it (`hq/refusals.ts`).
 */
const reasonWords: Readonly<Record<string, (changes: string, many: boolean) => string>> = {
  change_not_open: () => "The change is no longer open.",
  // Recorded on an attempt, it is a race: other work reached `main` between its claim and its merge.
  main_moved: () => "Other work merged while it was merging.",
  build_not_passed: () => "Its Preview build has not passed.",
  conflict: () => "It conflicted with the merged code.",
  empty: () => "It adds nothing to the merged code.",
  already_merged: () => "It is merged already.",
  unrelated: () => "It shares no history with the merged code.",
  no_change: () => "It has nothing to merge.",
  too_large: () => "It is too large for Mate to merge. Merge main into the branch and push.",
  head_moved: () => "Its branch moved on GitHub before the merge.",
  github_disconnected: () => "GitHub is disconnected.",
  github_no_pull: () => "It has no pull request on GitHub.",
  github_branch_not_in_step: () => "Its branch on GitHub is not at the accepted version.",
  github_closed: () => "Its pull request is closed on GitHub.",
  github_wrong_base: () => "Its pull request on GitHub targets another branch than main.",
  github_checks_required: () => "GitHub's required checks have not passed.",
  github_check_failed: () => "GitHub's checks failed.",
  github_review_required: () => "GitHub needs an approving review.",
  github_blocked: () => "GitHub's branch rules blocked the merge.",
  github_refused: () => "GitHub refused the merge.",
  github_unreachable: () => "GitHub did not answer.",
  base_first: () => "Its base has to merge first.",
  base_not_accepted: () => "Its base has not been accepted.",
  base_dropped: (changes) => `Its base ${changes} was dropped.`,
  held_work_dropped: (changes, many) =>
    `It holds work from ${changes}, which ${many ? "were" : "was"} dropped.`,
  holds_other_work: () => "It holds work from other changes.",
  // Another repository of the same Merge may have landed, so neither says that nothing was merged.
  recipe_validation_invalid: () =>
    "The project's setup files have a mistake. Ask its Mate to correct them.",
  recipe_validation_unavailable: () =>
    "Zerops did not answer, so the project's setup files couldn't be checked.",
};

/** Why GitHub's app gave no token (HQ's protocol, Merge: `cause.access`). */
const accessWords: Readonly<Record<string, string>> = {
  not_installed: "Your organization's GitHub app is not installed on the repository.",
  replaced: "Your organization's GitHub app no longer reaches the repository.",
  suspended: "Your organization's GitHub app is suspended on GitHub.",
  needs_owner_seal: "Your organization's GitHub app waits for an owner to confirm it.",
  ambiguous: "Several of your organization's GitHub apps reach the repository.",
  app_gone: "The GitHub app the repository was connected through is gone.",
};

/** One HQ merge reason in words: this table's, else those a refused press says it with. */
const wordsOf = (reason: string): ((changes: string, many: boolean) => string) | undefined => {
  const said = own(reasonWords, reason);
  if (said !== undefined) return said;
  const refused = knownRefusalWords({ code: "conflict", reason });
  return refused === undefined ? undefined : () => refused;
};

const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

function causeWords(
  reason: string,
  cause: NonNullable<HqMergeRefusal["cause"]>,
): string | undefined {
  switch (cause.step) {
    case "remote":
      return "The repository's link to GitHub can't be read.";
    case "token":
      return cause.access === undefined
        ? "GitHub gave no token."
        : (own(accessWords, cause.access) ?? `GitHub gave no token (${cause.access}).`);
    case "hq":
      // HQ's message names its own step ("the history check on the box failed"), which tells a person nothing.
      return "Something failed on Mate's side.";
    case "github": {
      // Without a status the message is HQ's own ("the pull read got no answer"), not GitHub's.
      if (cause.status === undefined && reason === "github_disconnected") return cause.message;
      if (cause.status === undefined)
        return reason === "github_refused" ? "It gave no reason that can be read." : undefined;
      const status = `HTTP ${String(cause.status)}`;
      return cause.message === undefined || cause.message === ""
        ? `GitHub answered ${status}.`
        : `GitHub said “${cause.message}” (${status}).`;
    }
    default:
      return undefined;
  }
}

/**
 * HQ's specific merge refusal in plain words, naming the changes it lists, then the words of the
 * outside step that refused it; undefined for a reason this client does not know.
 */
export function mergeRefusalWords(
  refusal: HqMergeRefusal | undefined,
  titleOf: TitleOf,
): string | undefined {
  // A remote, token or HQ cause stopped the merge before GitHub was asked: GitHub refused nothing.
  const beforeGitHub =
    refusal?.reason === "github_refused" &&
    (refusal.cause?.step === "remote" ||
      refusal.cause?.step === "token" ||
      refusal.cause?.step === "hq");
  const words = beforeGitHub
    ? () => "The merge never reached GitHub."
    : refusal === undefined
      ? undefined
      : wordsOf(refusal.reason);
  if (refusal === undefined || words === undefined) return undefined;
  const numbers = refusal.changes ?? [];
  const changes = listWords(numbers.map((number) => changeReference(number, titleOf)));
  const cause = refusal.cause === undefined ? undefined : causeWords(refusal.reason, refusal.cause);
  return [words(changes === "" ? "another change" : changes, numbers.length > 1), cause]
    .filter(Boolean)
    .join(" ");
}

/** One HQ merge reason in plain words; undefined for a reason this client does not know. */
export const mergeReasonWords = (reason: string): string | undefined =>
  wordsOf(reason)?.("another change", false);

/**
 * Where a Merge across several repositories stopped (HQ's protocol, Merge): the repository that
 * refused, those already in their `main` (a repository's `mergedSha` stays across attempts), those
 * the attempt never tried behind the refusal (`not_run`), and those whose merge HQ has not learned
 * (`unknown`); the merged ones stay merged until the next Merge takes the rest.
 */
export function mergedInWords(
  refused: string | undefined,
  repos: ReadonlyArray<{ readonly repo: string; readonly mergedSha?: string | null | undefined }>,
  merge:
    | { readonly repos: ReadonlyArray<{ readonly repo: string; readonly state: string }> }
    | undefined,
): {
  readonly refusedIn?: string;
  readonly mergedIn?: ReadonlyArray<string>;
  readonly notTriedIn?: ReadonlyArray<string>;
  readonly unknownIn?: ReadonlyArray<string>;
} {
  const stateOf = (repo: string) => merge?.repos.find((entry) => entry.repo === repo)?.state;
  const merged = ({ repo, mergedSha }: (typeof repos)[number]) =>
    (mergedSha ?? null) !== null || stateOf(repo) === "merged";
  const mergedIn = repos.filter(merged).map(({ repo }) => repo);
  const inState = (state: string) =>
    repos
      .filter((entry) => !merged(entry) && entry.repo !== refused && stateOf(entry.repo) === state)
      .map(({ repo }) => repo);
  const notTriedIn = inState("not_run");
  const unknownIn = inState("unknown");
  return {
    ...(refused === undefined ? {} : { refusedIn: refused }),
    ...(mergedIn.length === 0 ? {} : { mergedIn }),
    ...(notTriedIn.length === 0 ? {} : { notTriedIn }),
    ...(unknownIn.length === 0 ? {} : { unknownIn }),
  };
}

/** Repositories named in one line: `api`, `api and web`. */
export const repoListWords = (repos: ReadonlyArray<string>): string => listWords(repos);
