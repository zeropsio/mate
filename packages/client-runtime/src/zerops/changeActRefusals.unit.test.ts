import { expect, it } from "vite-plus/test";
import { hqRefusalWords } from "./hq/refusals.ts";
import { mergeReasonWords } from "./mergeRefusal.ts";

/**
 * Every refusal HQ answers a person's press on a change with (`mate-hq spec/changes.md`, the person
 * change presses and their common refusals) is said in words, never as HQ's bare code: the card and
 * the change sheet say it after "HQ refused the request:".
 */
const said = (code: string, reason: string | undefined) => {
  const words = hqRefusalWords({ code, reason });
  expect(words).not.toContain(reason ?? code);
  return words;
};

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | revision_moved: "It changed since you opened it, so nothing was done. Look at it again.", → revision_moved_unsaid: "It changed since you opened it, so nothing was done. Look at it again.",
it("ZV-ACT-REVISIONMOVED: A change press HQ refuses with conflict (revision_moved) is said in its words; breaks: the card says HQ refused the request with HQ's bare code revision_moved", () => {
  expect(said("conflict", "revision_moved")).toBe(
    "It changed since you opened it, so nothing was done. Look at it again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | not_your_change: "Only the change's author, or its own Mate, can do this.", → not_your_change_unsaid: "Only the change's author, or its own Mate, can do this.",
it("ZV-ACT-NOTYOURCHANGE: A change press HQ refuses with forbidden (not_your_change) is said in its words; breaks: the card says HQ refused the request with HQ's bare code not_your_change", () => {
  expect(said("forbidden", "not_your_change")).toBe(
    "Only the change's author, or its own Mate, can do this.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mode_not_allowed: "This project no longer offers that mode.", → mode_not_allowed_unsaid: "This project no longer offers that mode.",
it("ZV-ACT-MODENOTALLOWED: A change press HQ refuses with forbidden (mode_not_allowed) is said in its words; breaks: the card says HQ refused the request with HQ's bare code mode_not_allowed", () => {
  expect(said("forbidden", "mode_not_allowed")).toBe("This project no longer offers that mode.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | revision_not_ready: "There is nothing new to build: its Preview already matches this version.", → revision_not_ready_unsaid: "There is nothing new to build: its Preview already matches this version.",
it("ZV-ACT-REVISIONNOTREADY: A change press HQ refuses with conflict (revision_not_ready) is said in its words; breaks: the card says HQ refused the request with HQ's bare code revision_not_ready", () => {
  expect(said("conflict", "revision_not_ready")).toBe(
    "There is nothing new to build: its Preview already matches this version.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | change_not_open: "This change is merged or closed already.", → change_not_open_unsaid: "This change is merged or closed already.",
it("ZV-ACT-CHANGENOTOPEN: A change press HQ refuses with conflict (change_not_open) is said in its words; breaks: the card says HQ refused the request with HQ's bare code change_not_open", () => {
  expect(said("conflict", "change_not_open")).toBe("This change is merged or closed already.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | acceptance_open: "It is accepted already, and its Preview is on its way.", → acceptance_open_unsaid: "It is accepted already, and its Preview is on its way.",
it("ZV-ACT-ACCEPTANCEOPEN: A change press HQ refuses with conflict (acceptance_open) is said in its words; breaks: the card says HQ refused the request with HQ's bare code acceptance_open", () => {
  expect(said("conflict", "acceptance_open")).toBe(
    "It is accepted already, and its Preview is on its way.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | build_open: "Its Preview is building already. Wait for it to finish.", → build_open_unsaid: "Its Preview is building already. Wait for it to finish.",
it("ZV-ACT-BUILDOPEN: A change press HQ refuses with conflict (build_open) is said in its words; breaks: the card says HQ refused the request with HQ's bare code build_open", () => {
  expect(said("conflict", "build_open")).toBe(
    "Its Preview is building already. Wait for it to finish.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | change_merging: "It is being merged right now.", → change_merging_unsaid: "It is being merged right now.",
it("ZV-ACT-CHANGEMERGING: A change press HQ refuses with conflict (change_merging) is said in its words; breaks: the card says HQ refused the request with HQ's bare code change_merging", () => {
  expect(said("conflict", "change_merging")).toBe("It is being merged right now.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mate_gone: "Its Mate is gone, so nothing can build it.", → mate_gone_unsaid: "Its Mate is gone, so nothing can build it.",
it("ZV-ACT-MATEGONE: A change press HQ refuses with conflict (mate_gone) is said in its words; breaks: the card says HQ refused the request with HQ's bare code mate_gone", () => {
  expect(said("conflict", "mate_gone")).toBe("Its Mate is gone, so nothing can build it.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | base_not_accepted: "Its base has not been accepted. Accept that change first.", → base_not_accepted_unsaid: "Its base has not been accepted. Accept that change first.",
it("ZV-ACT-BASENOTACCEPTED: A change press HQ refuses with conflict (base_not_accepted) is said in its words; breaks: the card says HQ refused the request with HQ's bare code base_not_accepted", () => {
  expect(said("conflict", "base_not_accepted")).toBe(
    "Its base has not been accepted. Accept that change first.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | base_dropped: "Its base was dropped, so it cannot go on.", → base_dropped_unsaid: "Its base was dropped, so it cannot go on.",
it("ZV-ACT-BASEDROPPED: A change press HQ refuses with conflict (base_dropped) is said in its words; breaks: the card says HQ refused the request with HQ's bare code base_dropped", () => {
  expect(said("conflict", "base_dropped")).toBe("Its base was dropped, so it cannot go on.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | holds_other_work: "It holds work from other changes. Settle those first.", → holds_other_work_unsaid: "It holds work from other changes. Settle those first.",
it("ZV-ACT-HOLDSOTHERWORK: A change press HQ refuses with conflict (holds_other_work) is said in its words; breaks: the card says HQ refused the request with HQ's bare code holds_other_work", () => {
  expect(said("conflict", "holds_other_work")).toBe(
    "It holds work from other changes. Settle those first.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | held_by_combination: "Its work is held in a combined change. Accept that change instead.", → held_by_combination_unsaid: "Its work is held in a combined change. Accept that change instead.",
it("ZV-ACT-HELDBYCOMBINATION: A change press HQ refuses with conflict (held_by_combination) is said in its words; breaks: the card says HQ refused the request with HQ's bare code held_by_combination", () => {
  expect(said("conflict", "held_by_combination")).toBe(
    "Its work is held in a combined change. Accept that change instead.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mate_needs_update: "Its Mate needs an update before it can take this change.", → mate_needs_update_unsaid: "Its Mate needs an update before it can take this change.",
it("ZV-ACT-MATENEEDSUPDATE: A change press HQ refuses with conflict (mate_needs_update) is said in its words; breaks: the card says HQ refused the request with HQ's bare code mate_needs_update", () => {
  expect(said("conflict", "mate_needs_update")).toBe(
    "Its Mate needs an update before it can take this change.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | not_author_or_admin: "Only its author or an admin can stop this.", → not_author_or_admin_unsaid: "Only its author or an admin can stop this.",
it("ZV-ACT-NOTAUTHORORADMIN: A change press HQ refuses with forbidden (not_author_or_admin) is said in its words; breaks: the card says HQ refused the request with HQ's bare code not_author_or_admin", () => {
  expect(said("forbidden", "not_author_or_admin")).toBe(
    "Only its author or an admin can stop this.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | build_not_found: "That Preview build is gone.", → build_not_found_unsaid: "That Preview build is gone.",
it("ZV-ACT-BUILDNOTFOUND: A change press HQ refuses with build_not_found is said in its words; breaks: the card says HQ refused the request with HQ's bare code build_not_found", () => {
  expect(said("build_not_found", undefined)).toBe("That Preview build is gone.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | build_not_passed: "Its Preview build has not passed.", → build_not_passed_unsaid: "Its Preview build has not passed.",
it("ZV-ACT-BUILDNOTPASSED: A change press HQ refuses with conflict (build_not_passed) is said in its words; breaks: the card says HQ refused the request with HQ's bare code build_not_passed", () => {
  expect(said("conflict", "build_not_passed")).toBe("Its Preview build has not passed.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | conflict: "It no longer merges cleanly.", → conflict_unsaid: "It no longer merges cleanly.",
it("ZV-ACT-CONFLICT: A change press HQ refuses with conflict (conflict) is said in its words; breaks: the card says HQ refused the request with HQ's bare code conflict", () => {
  expect(said("conflict", "conflict")).toBe("It no longer merges cleanly.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | empty: "There is nothing in it the merged code doesn't already have.", → empty_unsaid: "There is nothing in it the merged code doesn't already have.",
it("ZV-ACT-EMPTY: A change press HQ refuses with conflict (empty) is said in its words; breaks: the card says HQ refused the request with HQ's bare code empty", () => {
  expect(said("conflict", "empty")).toBe(
    "There is nothing in it the merged code doesn't already have.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | already_merged: "It is merged already.", → already_merged_unsaid: "It is merged already.",
it("ZV-ACT-ALREADYMERGED: A change press HQ refuses with conflict (already_merged) is said in its words; breaks: the card says HQ refused the request with HQ's bare code already_merged", () => {
  expect(said("conflict", "already_merged")).toBe("It is merged already.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | unrelated: "It shares no history with the merged code.", → unrelated_unsaid: "It shares no history with the merged code.",
it("ZV-ACT-UNRELATED: A change press HQ refuses with conflict (unrelated) is said in its words; breaks: the card says HQ refused the request with HQ's bare code unrelated", () => {
  expect(said("conflict", "unrelated")).toBe("It shares no history with the merged code.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | no_change: "Nothing was pushed to it yet.", → no_change_unsaid: "Nothing was pushed to it yet.",
it("ZV-ACT-NOCHANGE: A change press HQ refuses with conflict (no_change) is said in its words; breaks: the card says HQ refused the request with HQ's bare code no_change", () => {
  expect(said("conflict", "no_change")).toBe("Nothing was pushed to it yet.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | head_moved: "Its Mate pushed to it since you opened it. Review it again.", → head_moved_unsaid: "Its Mate pushed to it since you opened it. Review it again.",
it("ZV-ACT-HEADMOVED: A change press HQ refuses with conflict (head_moved) is said in its words; breaks: the card says HQ refused the request with HQ's bare code head_moved", () => {
  expect(said("conflict", "head_moved")).toBe(
    "Its Mate pushed to it since you opened it. Review it again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | main_moved: "Other changes merged since its Preview was built. Update its Preview first.", → main_moved_unsaid: "Other changes merged since its Preview was built. Update its Preview first.",
it("ZV-ACT-MAINMOVED: A change press HQ refuses with conflict (main_moved) is said in its words; breaks: the card says HQ refused the request with HQ's bare code main_moved", () => {
  expect(said("conflict", "main_moved")).toBe(
    "Other changes merged since its Preview was built. Update its Preview first.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_disconnected: "GitHub is disconnected, so nothing was merged.", → github_disconnected_unsaid: "GitHub is disconnected, so nothing was merged.",
it("ZV-ACT-GITHUBDISCONNECTED: A change press HQ refuses with conflict (github_disconnected) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_disconnected", () => {
  expect(said("conflict", "github_disconnected")).toBe(
    "GitHub is disconnected, so nothing was merged.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_no_pull: "Its pull request on GitHub isn't open yet. Try again in a minute.", → github_no_pull_unsaid: "Its pull request on GitHub isn't open yet. Try again in a minute.",
it("ZV-ACT-GITHUBNOPULL: A change press HQ refuses with conflict (github_no_pull) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_no_pull", () => {
  expect(said("conflict", "github_no_pull")).toBe(
    "Its pull request on GitHub isn't open yet. Try again in a minute.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_branch_not_in_step: "Its branch on GitHub is not at the accepted version.", → github_branch_not_in_step_unsaid: "Its branch on GitHub is not at the accepted version.",
it("ZV-ACT-GITHUBBRANCHNOTINSTEP: A change press HQ refuses with conflict (github_branch_not_in_step) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_branch_not_in_step", () => {
  expect(said("conflict", "github_branch_not_in_step")).toBe(
    "Its branch on GitHub is not at the accepted version.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_closed: "Its pull request was closed on GitHub.", → github_closed_unsaid: "Its pull request was closed on GitHub.",
it("ZV-ACT-GITHUBCLOSED: A change press HQ refuses with conflict (github_closed) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_closed", () => {
  expect(said("conflict", "github_closed")).toBe("Its pull request was closed on GitHub.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_wrong_base: → github_wrong_base_unsaid:
it("ZV-ACT-GITHUBWRONGBASE: A change press HQ refuses with conflict (github_wrong_base) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_wrong_base", () => {
  expect(said("conflict", "github_wrong_base")).toBe(
    "Its pull request on GitHub now merges into another branch, not the repository's default one, so Mate won't merge it. See the pull request on GitHub.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_checks_required: "GitHub's required checks have not passed.", → github_checks_required_unsaid: "GitHub's required checks have not passed.",
it("ZV-ACT-GITHUBCHECKSREQUIRED: A change press HQ refuses with conflict (github_checks_required) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_checks_required", () => {
  expect(said("conflict", "github_checks_required")).toBe(
    "GitHub's required checks have not passed.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_check_failed: "GitHub's checks failed.", → github_check_failed_unsaid: "GitHub's checks failed.",
it("ZV-ACT-GITHUBCHECKFAILED: A change press HQ refuses with conflict (github_check_failed) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_check_failed", () => {
  expect(said("conflict", "github_check_failed")).toBe("GitHub's checks failed.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_review_required: "GitHub needs an approving review.", → github_review_required_unsaid: "GitHub needs an approving review.",
it("ZV-ACT-GITHUBREVIEWREQUIRED: A change press HQ refuses with conflict (github_review_required) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_review_required", () => {
  expect(said("conflict", "github_review_required")).toBe("GitHub needs an approving review.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_blocked: → github_blocked_unsaid:
it("ZV-ACT-GITHUBBLOCKED: A change press HQ refuses with conflict (github_blocked) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_blocked", () => {
  expect(said("conflict", "github_blocked")).toBe(
    "GitHub won't merge its pull request yet: the repository's rules or required checks hold it back. See its pull request on GitHub.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_refused: "GitHub refused to merge its pull request. See its pull request on GitHub.", → github_refused_unsaid: "GitHub refused to merge its pull request. See its pull request on GitHub.",
it("ZV-ACT-GITHUBREFUSED: A change press HQ refuses with conflict (github_refused) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_refused", () => {
  expect(said("conflict", "github_refused")).toBe(
    "GitHub refused to merge its pull request. See its pull request on GitHub.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | github_unreachable: "GitHub did not answer, so nothing was merged. Try again.", → github_unreachable_unsaid: "GitHub did not answer, so nothing was merged. Try again.",
it("ZV-ACT-GITHUBUNREACHABLE: A change press HQ refuses with conflict (github_unreachable) is said in its words; breaks: the card says HQ refused the request with HQ's bare code github_unreachable", () => {
  expect(said("conflict", "github_unreachable")).toBe(
    "GitHub did not answer, so nothing was merged. Try again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | base_first: "Its base has to merge first.", → base_first_unsaid: "Its base has to merge first.",
it("ZV-ACT-BASEFIRST: A change press HQ refuses with conflict (base_first) is said in its words; breaks: the card says HQ refused the request with HQ's bare code base_first", () => {
  expect(said("conflict", "base_first")).toBe("Its base has to merge first.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | held_work_dropped: "It holds work from a change that was dropped.", → held_work_dropped_unsaid: "It holds work from a change that was dropped.",
it("ZV-ACT-HELDWORKDROPPED: A change press HQ refuses with conflict (held_work_dropped) is said in its words; breaks: the card says HQ refused the request with HQ's bare code held_work_dropped", () => {
  expect(said("conflict", "held_work_dropped")).toBe(
    "It holds work from a change that was dropped.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | recipe_validation_invalid: → recipe_validation_invalid_unsaid:
it("ZV-ACT-RECIPEVALIDATIONINVALID: A change press HQ refuses with conflict (recipe_validation_invalid) is said in its words; breaks: the card says HQ refused the request with HQ's bare code recipe_validation_invalid", () => {
  expect(said("conflict", "recipe_validation_invalid")).toBe(
    "The project's setup files have a mistake, so nothing was merged. Ask its Mate to correct them.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | recipe_validation_unavailable: → recipe_validation_unavailable_unsaid:
it("ZV-ACT-RECIPEVALIDATIONUNAVAILABLE: A change press HQ refuses with conflict (recipe_validation_unavailable) is said in its words; breaks: the card says HQ refused the request with HQ's bare code recipe_validation_unavailable", () => {
  expect(said("conflict", "recipe_validation_unavailable")).toBe(
    "Zerops did not answer, so the project's setup files couldn't be checked and nothing was merged. Try again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | too_large: "It is too large for Mate to take.", → too_large_unsaid: "It is too large for Mate to take.",
it("ZV-ACT-TOOLARGE: A change press HQ refuses with too_large is said in its words; breaks: the card says HQ refused the request with HQ's bare code too_large", () => {
  expect(said("too_large", undefined)).toBe("It is too large for Mate to take.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | not_author_or_merger: "Only its author or a person who merges can do this.", → not_author_or_merger_unsaid: "Only its author or a person who merges can do this.",
it("ZV-ACT-NOTAUTHORORMERGER: A change press HQ refuses with forbidden (not_author_or_merger) is said in its words; breaks: the card says HQ refused the request with HQ's bare code not_author_or_merger", () => {
  expect(said("forbidden", "not_author_or_merger")).toBe(
    "Only its author or a person who merges can do this.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | automatic_merge_not_waiting: "It is no longer waiting to merge automatically.", → automatic_merge_not_waiting_unsaid: "It is no longer waiting to merge automatically.",
it("ZV-ACT-AUTOMATICMERGENOTWAITING: A change press HQ refuses with conflict (automatic_merge_not_waiting) is said in its words; breaks: the card says HQ refused the request with HQ's bare code automatic_merge_not_waiting", () => {
  expect(said("conflict", "automatic_merge_not_waiting")).toBe(
    "It is no longer waiting to merge automatically.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | not_your_mate: "Only the person who owns its Mate can do this.", → not_your_mate_unsaid: "Only the person who owns its Mate can do this.",
it("ZV-ACT-NOTYOURMATE: A change press HQ refuses with forbidden (not_your_mate) is said in its words; breaks: the card says HQ refused the request with HQ's bare code not_your_mate", () => {
  expect(said("forbidden", "not_your_mate")).toBe("Only the person who owns its Mate can do this.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | rule_not_stopped: "Its automatic merge has not stopped, so there is nothing to try again.", → rule_not_stopped_unsaid: "Its automatic merge has not stopped, so there is nothing to try again.",
it("ZV-ACT-RULENOTSTOPPED: A change press HQ refuses with conflict (rule_not_stopped) is said in its words; breaks: the card says HQ refused the request with HQ's bare code rule_not_stopped", () => {
  expect(said("conflict", "rule_not_stopped")).toBe(
    "Its automatic merge has not stopped, so there is nothing to try again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | recipient_cannot_merge: "Somebody you asked cannot merge it. Ask someone else.", → recipient_cannot_merge_unsaid: "Somebody you asked cannot merge it. Ask someone else.",
it("ZV-ACT-RECIPIENTCANNOTMERGE: A change press HQ refuses with conflict (recipient_cannot_merge) is said in its words; breaks: the card says HQ refused the request with HQ's bare code recipient_cannot_merge", () => {
  expect(said("conflict", "recipient_cannot_merge")).toBe(
    "Somebody you asked cannot merge it. Ask someone else.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | conflict_not_current: "It no longer conflicts with the merged code.", → conflict_not_current_unsaid: "It no longer conflicts with the merged code.",
it("ZV-ACT-CONFLICTNOTCURRENT: A change press HQ refuses with conflict (conflict_not_current) is said in its words; breaks: the card says HQ refused the request with HQ's bare code conflict_not_current", () => {
  expect(said("conflict", "conflict_not_current")).toBe(
    "It no longer conflicts with the merged code.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mate_unavailable: "Its Mate is not available right now. Try again later.", → mate_unavailable_unsaid: "Its Mate is not available right now. Try again later.",
it("ZV-ACT-MATEUNAVAILABLE: A change press HQ refuses with conflict (mate_unavailable) is said in its words; breaks: the card says HQ refused the request with HQ's bare code mate_unavailable", () => {
  expect(said("conflict", "mate_unavailable")).toBe(
    "Its Mate is not available right now. Try again later.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | notice_kept: "Its Mate has been asked already.", → notice_kept_unsaid: "Its Mate has been asked already.",
it("ZV-ACT-NOTICEKEPT: A change press HQ refuses with conflict (notice_kept) is said in its words; breaks: the card says HQ refused the request with HQ's bare code notice_kept", () => {
  expect(said("conflict", "notice_kept")).toBe("Its Mate has been asked already.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | draft_not_ready: "The Draft is not ready yet.", → draft_not_ready_unsaid: "The Draft is not ready yet.",
it("ZV-ACT-DRAFTNOTREADY: A change press HQ refuses with conflict (draft_not_ready) is said in its words; breaks: the card says HQ refused the request with HQ's bare code draft_not_ready", () => {
  expect(said("conflict", "draft_not_ready")).toBe("The Draft is not ready yet.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | not_task_stopper: → not_task_stopper_unsaid:
it("ZV-ACT-NOTTASKSTOPPER: A change press HQ refuses with forbidden (not_task_stopper) is said in its words; breaks: the card says HQ refused the request with HQ's bare code not_task_stopper", () => {
  expect(said("forbidden", "not_task_stopper")).toBe(
    "Only the person who put this task on the Board, the person who took it, or an owner or admin stops it.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | task_not_taken_or_assigned: "This change has no active task to end.", → task_not_taken_or_assigned_unsaid: "This change has no active task to end.",
it("ZV-ACT-TASKNOTTAKENORASSIGNED: A change press HQ refuses with conflict (task_not_taken_or_assigned) is said in its words; breaks: the card says HQ refused the request with HQ's bare code task_not_taken_or_assigned", () => {
  expect(said("conflict", "task_not_taken_or_assigned")).toBe(
    "This change has no active task to end.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | session_required: "Your sign-in ran out. Sign in again.", → session_required_unsaid: "Your sign-in ran out. Sign in again.",
it("ZV-ACT-SESSIONREQUIRED: A change press HQ refuses with session_required is said in its words; breaks: the card says HQ refused the request with HQ's bare code session_required", () => {
  expect(said("session_required", undefined)).toBe("Your sign-in ran out. Sign in again.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | repo_unavailable: "The repository couldn't be reached. Try again.", → repo_unavailable_unsaid: "The repository couldn't be reached. Try again.",
it("ZV-ACT-REPOUNAVAILABLE: A change press HQ refuses with repo_unavailable is said in its words; breaks: the card says HQ refused the request with HQ's bare code repo_unavailable", () => {
  expect(said("repo_unavailable", undefined)).toBe(
    "The repository couldn't be reached. Try again.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | still_judging: "Mate is still checking this change. Try again in a moment.", → still_judging_unsaid: "Mate is still checking this change. Try again in a moment.",
it("ZV-ACT-STILLJUDGING: A change press or a Merge attempt HQ refuses while it judges the change (still_judging) is said in its words; breaks: the card says it was refused for a reason this version cannot name", () => {
  const words = "Mate is still checking this change. Try again in a moment.";
  expect([said("conflict", "still_judging"), mergeReasonWords("still_judging")]).toEqual([
    words,
    words,
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | changes_not_waiting: → changes_not_waiting_unsaid:
it("ZV-ACT-RELEASEASK: A release ask HQ refuses because its changes went live, or because nothing is offered, is said in words; breaks: the card says HQ refused the request with HQ's bare code changes_not_waiting", () => {
  expect(said("conflict", "changes_not_waiting")).toBe(
    "These changes no longer wait for a release: they are live or were dropped.",
  );
  expect(said("conflict", "release_not_offered")).toBe("There is nothing to release right now.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | ask_not_needed: "You can do this yourself, so there is nobody to ask.", → ask_not_needed_unsaid: "You can do this yourself, so there is nobody to ask.",
it("ZV-ACT-ASKNOTNEEDED: A change press HQ refuses with conflict (ask_not_needed) is said in its words; breaks: the card says HQ refused the request with HQ's bare code ask_not_needed", () => {
  expect(said("conflict", "ask_not_needed")).toBe(
    "You can do this yourself, so there is nobody to ask.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | invalid: "This request couldn't be read, so nothing was done.", → invalid_unsaid: "This request couldn't be read, so nothing was done.",
it("ZV-ACT-INVALID: A change press HQ refuses with invalid is said in its words; breaks: the card says HQ refused the request with HQ's bare code invalid", () => {
  expect(said("invalid", undefined)).toBe("This request couldn't be read, so nothing was done.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | app_not_found: "This project is gone, or you can no longer reach it.", → app_not_found_unsaid: "This project is gone, or you can no longer reach it.",
it("ZV-ACT-APPNOTFOUND: A change press HQ refuses with app_not_found is said in its words; breaks: the card says HQ refused the request with HQ's bare code app_not_found", () => {
  expect(said("app_not_found", undefined)).toBe(
    "This project is gone, or you can no longer reach it.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | change_not_found: "This change is gone, or you can no longer reach it.", → change_not_found_unsaid: "This change is gone, or you can no longer reach it.",
it("ZV-ACT-CHANGENOTFOUND: A change press HQ refuses with change_not_found is said in its words; breaks: the card says HQ refused the request with HQ's bare code change_not_found", () => {
  expect(said("change_not_found", undefined)).toBe(
    "This change is gone, or you can no longer reach it.",
  );
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | return refusal.unworded ?? HQ_REFUSED_UNWORDED; → return refusal.unworded ?? `HQ refused this (${refusal.reason ?? refusal.code}).`;
it("ZV-ACT-UNWORDED: A code or reason this build has no words for (a newer HQ's) is said as one sentence that names no code, or as the words its caller gives; breaks: the card says HQ refused this (acceptance_open)", () => {
  expect(said("conflict", "a_reason_from_a_newer_hq")).toBe(
    "This was refused for a reason this version of Mate cannot name yet.",
  );
  expect(
    hqRefusalWords({ code: "conflict", reason: "a_newer_reason", unworded: "HQ said so." }),
  ).toBe("HQ said so.");
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts |   stage_follows: "The merged app already stays up to date, so there is nothing to update.", →   stage_follows_unsaid: "The merged app already stays up to date, so there is nothing to update.",
it("ZV-ACT-STAGE: A Hold or Update of a Mate's main preview HQ refuses (mate_cannot_hold_stage, stage_follows) is said in its words; breaks: the Mate's menu says HQ refused the request with HQ's bare code", () => {
  expect([said("conflict", "mate_cannot_hold_stage"), said("conflict", "stage_follows")]).toEqual([
    "This Mate's computer can't keep its merged app as it is yet: update the Mate, then try again.",
    "The merged app already stays up to date, so there is nothing to update.",
  ]);
});
