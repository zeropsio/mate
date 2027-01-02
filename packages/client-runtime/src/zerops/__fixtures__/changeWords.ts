import type { ChangeAdditions, ChangeOffer } from "@t3tools/shared/hqChangeSaid";
import type { ChangeContext } from "../changeWords.ts";
import { checkWords } from "../work/checkWords.ts";

// These are hand examples, not recordings.
export interface Example {
  readonly word: string;
  readonly facts: NonNullable<ChangeAdditions["said"]>["facts"];
  readonly acts?: readonly Exclude<ChangeOffer["act"], "review">[];
  readonly next?: ChangeAdditions["next"];
  readonly work?: ChangeAdditions["mateWork"];
  readonly edge?: Partial<ChangeContext>;
  readonly since?: string;
  readonly label?: boolean;
  readonly expected: string;
}

const since = "2026-12-30T12:00:00Z";
const mine = { who: ["a"], move: "review" } as const;
const other = { who: ["b"], move: "review" } as const;
const draft = { side: "draft" };
const change = { side: "change" };
const setup = { side: "setup" };
const repos = ["api"];
const landed = ["ui"];
const checks = ["CI"];

function selected(
  origin: "accept" | "rebuild",
  word: string,
  reason: string,
): Partial<ChangeContext> {
  const says = {
    word,
    label: "Check",
    line: "Check.",
    moving: false,
    tone: "info",
    since: null,
    seen: null,
  } as const;
  const check = checkWords(
    { id: "b", origin, check: { says, reason, total: null, done: null } },
    { mate: "Mate" },
  );
  return check ? { check } : {};
}

export const examples: readonly Example[] = [
  {
    word: "newer-not-ready",
    facts: draft,
    expected: "Waits for Mate. Its newer version isn’t ready yet.",
  },
  {
    word: "mergeable",
    facts: change,
    acts: ["merge"],
    expected: "A new condition applies.",
  },
  { word: "asked-of-you", facts: { ...change, by: "b" }, expected: "b asks you to merge." },
  {
    word: "not-merged",
    facts: { ...change, reason: "check failed" },
    expected: "A new condition applies.",
  },
  {
    word: "not-merged",
    facts: { ...change, reason: "not now" },
    expected: "A new condition applies.",
  },
  {
    word: "not-merged",
    facts: { ...change, reason: "turned off" },
    expected: "A new condition applies.",
  },
  {
    word: "setup-mergeable",
    facts: setup,
    acts: ["merge"],
    expected: "It doesn’t merge by itself.",
  },
  { word: "making", facts: draft, label: true, expected: "Mate hasn’t finished it yet" },
  {
    word: "pushed-to",
    facts: { ...draft, by: "b" },
    expected: "First Mate takes in b’s push.",
  },
  {
    word: "left-by-mate",
    facts: { ...draft, reason: "gone" },
    acts: ["drop"],
    expected: "A new condition applies.",
  },
  {
    word: "mate-old",
    facts: draft,
    expected: "Update Mate first.",
  },
  {
    word: "ready",
    facts: draft,
    acts: ["accept"],
    expected: "A new condition applies.",
  },
  {
    word: "ready",
    facts: draft,
    next: { who: ["b"], move: "accept" },
    expected: "b looks at it.",
  },
  {
    word: "ready-after-failure",
    facts: draft,
    acts: ["accept"],
    expected: "A new condition applies.",
  },
  {
    word: "ready-stopped",
    facts: draft,
    acts: ["accept"],
    expected: "A new condition applies.",
  },
  {
    word: "ready-stopped",
    facts: draft,
    next: { who: ["b"], move: "accept" },
    edge: selected("accept", "stopped", ""),
    expected: "Check. b looks at it.",
  },
  {
    word: "not-checked",
    facts: draft,
    edge: selected("accept", "not_checked", "not_taken"),
    expected: "Mate didn’t take it in two hours.",
  },
  {
    word: "accept-undone",
    facts: { ...draft, by: "a" },
    expected: "Changed after Accept.",
  },
  {
    word: "clash-mate",
    facts: draft,
    expected: "Mate is fixing a clash. Accept comes after that.",
  },
  {
    word: "clash-mate-away",
    facts: draft,
    expected: "Mate is offline. It fixes the clash once it’s back.",
  },
  {
    word: "clash-people",
    facts: { ...draft, repos },
    next: mine,
    acts: ["accept", "send-back"],
    expected: "Clashes with merged code.",
  },
  {
    word: "judging",
    facts: draft,
    expected: "A new condition applies.",
  },
  {
    word: "ready-mate-old",
    facts: draft,
    expected: "Update Mate first.",
  },
  {
    word: "in-combination",
    facts: { ...draft, related: 2 },
    expected: "Part of #2.",
  },
  {
    word: "base-not-accepted",
    facts: { ...draft, related: 2, reason: "base_not_accepted" },
    expected: "Waits for #2.",
  },
  {
    word: "base-dropped",
    facts: { ...draft, related: 2, reason: "base_dropped" },
    expected: "Still holds the dropped #2.",
  },
  {
    word: "holds-other-work",
    facts: { ...draft, related: 2, reason: "holds_other_work" },
    edge: { canKeep: true, canRemove: true },
    expected: "Also holds #2.",
  },
  {
    word: "checking",
    facts: draft,
    label: true,
    edge: selected("accept", "checking", "taken"),
    expected: "Checking",
  },
  {
    word: "checking",
    facts: draft,
    edge: selected("accept", "mate_offline", "queued"),
    expected: "Mate is offline · checks it once it is back",
  },
  {
    word: "checking",
    facts: draft,
    edge: selected("accept", "retrying", "unavailable"),
    expected: "Check.",
  },
  { word: "waits-check", facts: draft, expected: "A new condition applies." },
  {
    word: "ready",
    facts: draft,
    acts: ["accept"],
    expected: "A new condition applies.",
  },
  {
    word: "left-by-mate",
    facts: { ...draft, reason: "unavailable" },
    expected: "A new condition applies.",
  },
  {
    word: "failed-mate",
    facts: draft,
    expected: "Mate is fixing it.",
  },
  {
    word: "failed-people",
    facts: draft,
    next: mine,
    acts: ["accept", "send-back"],
    expected: "Wait.",
  },
  {
    word: "rule-stopped",
    facts: draft,
    acts: ["try-again"],
    expected: "Wait.",
  },
  {
    word: "mergeable-others",
    facts: change,
    acts: ["ask"],
    edge: { candidates: ["b", "c"] },
    expected: "Its check passed.",
  },
  {
    word: "asked-by-you",
    facts: { ...change, by: "b" },
    since,
    expected: "Waits for b.",
  },
  {
    word: "ask-declined",
    facts: { ...change, by: "b" },
    since,
    acts: ["ask"],
    expected: "b said not now.",
  },
  {
    word: "nobody-merges",
    facts: change,
    expected: "A new condition applies.",
  },
  { word: "merging-itself", facts: change, expected: "A new condition applies." },
  { word: "judging", facts: change, expected: "A new condition applies." },
  {
    word: "unchecked",
    facts: change,
    acts: ["rebuild"],
    expected: "Nobody checked it yet.",
  },
  {
    word: "nothing-left",
    facts: change,
    acts: ["drop"],
    expected: "All of it is in the merged code already.",
  },
  {
    word: "unrelated",
    facts: { ...change, repos },
    acts: ["send-back"],
    expected: "It doesn’t start from main. Ask Mate to make it again.",
  },
  { word: "review", facts: change, expected: "A new condition applies." },
  { word: "older-version", facts: change, expected: "A new condition applies." },
  {
    word: "merging-itself",
    facts: change,
    edge: selected("accept", "skipped", "force"),
    expected: "It was accepted without a check.",
  },
  {
    word: "github-checks",
    facts: { ...change, reason: "no_evidence" },
    expected: "A new condition applies.",
  },
  {
    word: "mergeable-others",
    facts: { ...change, reason: "incomplete" },
    expected: "A new condition applies.",
  },
  { word: "in-combination", facts: { ...change, related: 2 }, expected: "Part of #2." },
  { word: "judging", facts: change, expected: "A new condition applies." },
  {
    word: "waits-base",
    facts: { ...change, related: 2 },
    expected: "Waits for #2.",
  },
  {
    word: "waits-base-merges",
    facts: { ...change, related: 2 },
    expected: "Merges by itself after #2.",
  },
  {
    word: "base-dropped",
    facts: { ...change, related: 2, reason: "base_dropped" },
    expected: "Still holds the dropped #2.",
  },
  {
    word: "base-not-accepted",
    facts: { ...change, related: 2, reason: "base_not_accepted" },
    expected: "Waits for #2.",
  },
  {
    word: "not-merged",
    facts: { ...change, reason: "held_work_dropped" },
    expected: "A new condition applies.",
  },
  {
    word: "github-checks",
    facts: { ...change, checks },
    expected: "Waits for “CI” on GitHub.",
  },
  {
    word: "github-checks-mate",
    facts: { ...change, checks },
    edge: { continuingMerge: true },
    expected: "Mate is fixing it. It merges once “CI” passes.",
  },
  {
    word: "github-optional-mate",
    facts: { ...change, checks },
    acts: ["merge"],
    expected: "Mate is fixing it. “CI” failed on GitHub. It isn’t required.",
  },
  {
    word: "github-optional-mate",
    facts: { ...change, checks },
    expected: "Mate is fixing it. “CI” failed on GitHub. It isn’t required.",
  },
  {
    word: "github-checks-people",
    facts: { ...change, checks },
    next: mine,
    acts: ["send-back"],
    expected: "“CI” failed on GitHub.",
  },
  {
    word: "github-checks-people",
    facts: { ...change, checks },
    next: other,
    expected: "“CI” failed on GitHub. b looks at it.",
  },
  { word: "github-review", facts: change, expected: "A new condition applies." },
  {
    word: "github-changes",
    facts: change,
    next: mine,
    acts: ["send-back"],
    expected: "GitHub asks for changes.",
  },
  {
    word: "github-changes",
    facts: change,
    next: other,
    expected: "GitHub asks for changes. b looks at it.",
  },
  { word: "sending", facts: change, expected: "A new condition applies." },
  {
    word: "github-refused",
    facts: change,
    edge: { canCheckRepository: true },
    expected: "Fix it on GitHub.",
  },
  {
    word: "github-ahead-mate",
    facts: change,
    expected: "Mate takes in a push. It came from GitHub.",
  },
  {
    word: "github-ahead-people",
    facts: change,
    next: mine,
    expected: "Mate isn’t there to take in a push on GitHub.",
  },
  {
    word: "github-wrong-base",
    facts: { ...change, repos },
    next: mine,
    expected: "Set its base to main on GitHub in api.",
  },
  {
    word: "github-off",
    facts: { ...change, repos: ["api", "ui"], reason: "archived" },
    next: { who: "structure-writers", move: "unarchive", why: "repository" },
    edge: { repositoryAct: "unarchive" },
    expected: "api is archived on GitHub.",
  },
  {
    word: "not-merged",
    facts: { ...change, reason: "github_refused" },
    edge: { mergeRefusal: { reason: "github_refused", cause: { step: "hq" } } },
    expected: "Something failed on Mate's side.",
  },
  {
    word: "not-merged",
    facts: { ...change, reason: "github_refused" },
    expected: "A new condition applies.",
  },
  {
    word: "github-off",
    facts: { ...change, repos },
    next: { who: "structure-writers", move: "reconnect" },
    edge: { repositoryAct: "reconnect" },
    expected: "Wait.",
  },
  {
    word: "github-ahead-people",
    facts: { ...change, reason: "mate_old" },
    label: true,
    expected: "Mate needs an update",
  },
  {
    word: "unrelated",
    facts: { ...change, repos, reason: "unrelated_history" },
    expected: "Its code in api shares no history with main.",
  },
  {
    word: "clash-mate",
    facts: change,
    expected: "Mate is fixing a clash. Then it’s checked again.",
  },
  {
    word: "clash-asks",
    facts: change,
    work: { at: "asking", asks: "a", seen: null },
    expected: "Mate asks you. It’s about the clash.",
  },
  {
    word: "clash-mate-away",
    facts: change,
    expected: "Mate is offline. It fixes the clash once it’s back.",
  },
  {
    word: "clash-people",
    facts: { ...change, repos },
    next: mine,
    acts: ["send-back", "drop"],
    expected: "Clashes with merged code.",
  },
  {
    word: "clash-handed",
    facts: change,
    acts: ["send-back", "drop"],
    expected: "Clashes with merged code.",
  },
  {
    word: "main-moved",
    facts: { ...change, repos },
    acts: ["rebuild"],
    expected: "Behind merged code.",
  },
  {
    word: "main-moved-waits",
    facts: change,
    expected: "A new condition applies.",
  },
  {
    word: "main-moved-mate-old",
    facts: change,
    expected: "Update Mate first.",
  },
  {
    word: "rechecking",
    facts: change,
    label: true,
    edge: selected("rebuild", "checking_again", "taken"),
    expected: "Checking again",
  },
  {
    word: "rechecking",
    facts: change,
    edge: selected("rebuild", "mate_offline", "queued"),
    expected: "Mate is offline · checks it once it is back",
  },
  {
    word: "recheck-failed-mate",
    facts: change,
    expected: "Mate is fixing it.",
  },
  {
    word: "recheck-failed-people",
    facts: change,
    next: mine,
    acts: ["rebuild", "send-back"],
    expected: "Wait.",
  },
  {
    word: "never-checked",
    facts: change,
    acts: ["rebuild"],
    expected: "Not on the Preview yet.",
  },
  {
    word: "newer-work",
    facts: change,
    edge: { selectedVersion: 2 },
    expected: "A newer version waits.",
  },
  {
    word: "newer-work",
    facts: change,
    acts: ["accept", "drop"],
    expected: "A newer version waits.",
  },
  {
    word: "not-checked",
    facts: change,
    edge: selected("rebuild", "not_checked", "no_report"),
    expected: "Mate stopped reporting.",
  },
  { word: "rechecking", facts: change, expected: "A new condition applies." },
  { word: "merging", facts: { ...change, repos }, expected: "Merging api…" },
  {
    word: "merging-part",
    facts: { ...change, repos, landed },
    expected: "ui merged, api is next.",
  },
  { word: "merging-asked", facts: { ...change, repos }, since, expected: "Merging api…" },
  {
    word: "merge-not-known",
    facts: { ...change, repos },
    expected: "The merge of api hasn’t been confirmed yet.",
  },
  {
    word: "not-merged",
    facts: { ...change, landed, reason: "too_large" },
    expected: "ui merged, the rest didn’t.",
  },
  {
    word: "no-right",
    facts: { ...change, by: "b", reason: "no right" },
    expected: "Didn’t merge. b wasn’t allowed to.",
  },
  {
    word: "newer-not-ready",
    facts: change,
    expected: "Waits for Mate. Its newer version isn’t ready yet.",
  },
  { word: "review", facts: change, expected: "A new condition applies." },
  { word: "merged", facts: { ...change, by: "b" }, since, expected: "Merged by b 2 minutes ago." },
  { word: "merged-outside", facts: change, since, expected: "Merged on GitHub 2 minutes ago." },
  { word: "merged-with", facts: { ...change, related: 2 }, expected: "Merged with #2." },
  {
    word: "dropped",
    facts: { ...change, by: "b" },
    since,
    expected: "b dropped it 2 minutes ago. Its code is kept.",
  },
  {
    word: "dropped-by-mate",
    facts: change,
    since,
    expected: "Mate closed it 2 minutes ago. Its code is kept.",
  },
  {
    word: "dropped-outside",
    facts: change,
    since,
    expected: "Closed on GitHub 2 minutes ago. Its code is kept.",
  },
  {
    word: "dropped-part",
    facts: { ...change, landed },
    expected: "ui merged before the drop. The rest is kept.",
  },
  { word: "dropped", facts: change, expected: "A new condition applies." },
  { word: "filling", facts: setup, expected: "A new condition applies." },
  {
    word: "judging",
    facts: setup,
    expected: "A new condition applies.",
  },
  {
    word: "refused-mate",
    facts: { ...setup, reason: "recipe_validation_invalid" },
    expected: "Mate is fixing it. The setup files are invalid.",
  },
  {
    word: "refused-people",
    facts: { ...setup, reason: "recipe_validation_invalid" },
    next: mine,
    expected: "The setup files are invalid.",
  },
  {
    word: "nobody-merges",
    facts: setup,
    expected: "A new condition applies.",
  },
  {
    word: "waits-setup",
    facts: { ...setup, related: 2 },
    expected: "Merges by itself after #2.",
  },
  {
    word: "waits-setup",
    facts: setup,
    expected: "A new condition applies.",
  },
  { word: "merged", facts: setup, expected: "A new condition applies." },
];
