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
  too_large: () => "Too large. Merge main into its branch and push.",
  head_moved: () => "Its branch moved on GitHub before the merge.",
  github_disconnected: () => "GitHub is disconnected.",
  github_no_pull: () => "It has no pull request on GitHub.",
  github_branch_not_in_step: () => "GitHub holds another version of it.",
  github_closed: () => "Its pull request is closed on GitHub.",
  github_wrong_base: () => "Its pull request doesn’t go into main.",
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
  recipe_validation_invalid: () => "Ask its Mate to fix the setup files.",
  recipe_validation_unavailable: () => "Zerops couldn’t check its setup files.",
};

/** Why GitHub's app gave no token (HQ's protocol, Merge: `cause.access`). */
const accessWords: Readonly<Record<string, string>> = {
  not_installed: "Your GitHub app isn’t installed on the repository.",
  replaced: "Your GitHub app no longer reaches the repository.",
  suspended: "Your GitHub app is suspended on GitHub.",
  needs_owner_seal: "Your GitHub app waits for an owner to confirm it.",
  ambiguous: "Several GitHub apps reach this repository.",
  app_gone: "The GitHub app behind the repository is gone.",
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

const quotes = ({ step, status, message }: NonNullable<HqMergeRefusal["cause"]>) =>
  step === "github" && status !== undefined && message !== undefined && message !== "";

/** GitHub's own words for a refused merge, as long as it made them: they stand whole under ours. */
export function refusalQuote({ cause }: HqMergeRefusal): string | undefined {
  return cause && quotes(cause)
    ? `GitHub said “${cause.message}” (HTTP ${String(cause.status)}).`
    : undefined;
}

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
        return reason === "github_refused" ? "It gave no reason." : undefined;
      return quotes(cause) ? undefined : `GitHub answered HTTP ${String(cause.status)}.`;
    }
    default:
      return undefined;
  }
}

/**
 * HQ's specific merge refusal in plain words, naming the changes it lists, then the words of the
 * outside step that refused it; undefined for a reason this client does not know.
 */
export function explainRefusal(
  refusal: HqMergeRefusal | undefined,
  titleOf: TitleOf,
): string | undefined {
  // A remote, token or HQ cause stopped the merge before GitHub was asked: GitHub refused nothing.
  const beforeGitHub =
    refusal?.reason === "github_refused" &&
    (refusal.cause?.step === "remote" ||
      refusal.cause?.step === "token" ||
      refusal.cause?.step === "hq");
  if (beforeGitHub && refusal.cause) return causeWords(refusal.reason, refusal.cause);
  const words = refusal === undefined ? undefined : wordsOf(refusal.reason);
  if (refusal === undefined || words === undefined) return undefined;
  const numbers = refusal.changes ?? [];
  const changes = listWords(
    numbers.map((number) =>
      changeReference(number, numbers.length > 1 ? () => undefined : titleOf),
    ),
  );
  const cause = refusal.cause === undefined ? undefined : causeWords(refusal.reason, refusal.cause);
  return [words(changes === "" ? "another change" : changes, numbers.length > 1), cause]
    .filter(Boolean)
    .join(" ");
}

/** Repositories named in one line: `api`, `api and web`. */
export const repoListWords = (repos: ReadonlyArray<string>): string => listWords(repos);
