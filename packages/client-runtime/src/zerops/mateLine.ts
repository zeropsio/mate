import type { FlowPullRequest } from "./projectFlow.ts";
import { CHECKING_WORD, WORK_STATE_WORDS } from "./phaseWords.ts";
import { standingRow } from "./standingTable.ts";
import { waitingHead } from "./waitingHead.ts";

type MateStanding = Pick<FlowPullRequest, "standing" | "may" | "asks" | "next">;

const urgency = [
  ["failed", ({ standing }) => standing?.draft?.kind === "failed"],
  [
    "ready",
    ({ standing }) => standing?.draft?.kind === "ready" && standing.change?.kind !== "newer-work",
  ],
  ["mergeable", ({ standing, asks }) => standing?.change?.kind === "mergeable" && asks === true],
  ["conflict", ({ standing }) => standing?.change?.kind === "conflict"],
  ["blocked", ({ standing }) => standing?.draft?.kind === "blocked"],
  [
    "newer-work",
    (item) => item.standing?.change?.kind === "newer-work" && item.standing.draft?.kind === "ready",
  ],
  ["accepting", ({ standing }) => standing?.draft?.kind === "accepting"],
  ["rebuilding", ({ standing }) => standing?.change?.kind === "rebuilding"],
  ["merging", ({ standing }) => standing?.change?.kind === "merging"],
] as const satisfies ReadonlyArray<readonly [string, (change: MateStanding) => boolean]>;

const failureUrgency = [
  ["rule-stopped", ({ standing }) => standing?.draft?.kind === "rule-stopped"],
  ["not-merged", ({ standing }) => standing?.change?.kind === "not-merged"],
  ["rebuild-failed", ({ standing }) => standing?.change?.kind === "rebuild-failed"],
] as const satisfies ReadonlyArray<readonly [string, (change: MateStanding) => boolean]>;

type Waiting =
  | { readonly key: "waits-for-person"; readonly userId: string }
  | { readonly key: "waits-for-checks" | "waits-for-github-review" | "waits-for-merge" };

type Standing<T> = T & {
  readonly count: number;
  readonly asks: boolean;
  readonly waitingWords?: string;
};

type MarkedStanding = Standing<{ readonly key: (typeof urgency)[number][0] } | Waiting>;

export type MateLineStanding = (
  | MarkedStanding
  | Standing<{
      readonly key: (typeof failureUrgency)[number][0];
      readonly dotStanding: MarkedStanding | undefined;
    }>
) & {
  /** When the leading standing is quiet, the highest one HQ asks this reader to act on. */
  readonly askedStanding?: MarkedStanding;
};

function waitingFor({ standing, next }: MateStanding): Waiting | undefined {
  const change = standing?.change;
  if (change?.kind === "github-wait") {
    return { key: change.reason === "checks" ? "waits-for-checks" : "waits-for-github-review" };
  }
  if (change?.kind !== "mergeable") return undefined;
  const who = next?.move === "merge" ? next.who : undefined;
  const userId = Array.isArray(who) && who.length === 1 ? who[0] : undefined;
  return userId === undefined ? { key: "waits-for-merge" } : { key: "waits-for-person", userId };
}

function firstStanding<Key extends string>(
  changes: ReadonlyArray<MateStanding>,
  order: ReadonlyArray<readonly [Key, (change: MateStanding) => boolean]>,
): Standing<{ readonly key: Key }> | undefined {
  for (const [key, matches] of order) {
    const selected = changes.filter(matches);
    if (selected.length > 0) {
      return { key, count: selected.length, asks: selected.some((change) => change.asks === true) };
    }
  }
}

function markedStanding(answers: ReadonlyArray<MateStanding>): MarkedStanding | undefined {
  const standing = firstStanding(answers, urgency);
  if (standing !== undefined) return standing;
  const mergeable = answers.filter(
    ({ standing, may }) => standing?.change?.kind === "mergeable" && may?.includes("merge"),
  );
  if (mergeable.length > 0) return { key: "mergeable", count: mergeable.length, asks: false };
  const waits = answers.flatMap((change) => waitingFor(change) ?? []);
  const [first] = waits;
  if (first === undefined) return undefined;
  return { ...first, count: waits.filter((wait) => wait.key === first.key).length, asks: false };
}

/** The card and menu use HQ's standing for this reader. The menu keeps its existing dot. */
export function mostUrgentStanding(
  changes: ReadonlyArray<MateStanding>,
  quiet = false,
): MateLineStanding | undefined {
  if (quiet) return undefined;
  const answers = changes.filter((change) => standingRow(change) !== undefined);
  const dotStanding = markedStanding(answers);
  const asking = answers.filter((change) => change.asks === true);
  const waiting =
    asking.length > 1
      ? {
          waitingWords: waitingHead(
            asking.map((change) => ({
              kind: standingRow(change)?.workKind ?? "other",
              asks: true,
              busy: false,
            })),
          ).words,
        }
      : {};
  if (dotStanding?.key === "failed" && dotStanding.asks) return { ...dotStanding, ...waiting };
  const failure = firstStanding(asking, failureUrgency);
  if (failure !== undefined) return { ...failure, ...waiting, dotStanding };
  if (dotStanding === undefined) return undefined;
  if (dotStanding.asks) return { ...dotStanding, ...waiting };
  const askedStanding = firstStanding(asking, urgency);
  return askedStanding === undefined
    ? dotStanding
    : { ...dotStanding, askedStanding: { ...askedStanding, ...waiting } };
}

const needsADot = new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]);

/** A failure line keeps the dot of the standing it speaks ahead of. */
export function mateDot(line: MateLineStanding | undefined, unseen: boolean) {
  const standing = line !== undefined && "dotStanding" in line ? line.dotStanding : line;
  if (standing?.key === "failed") return "failed";
  if (standing?.asks === true && needsADot.has(standing.key)) return "attention";
  return unseen ? "unread" : undefined;
}

/** The menu and the application overview say the same standing in the same words. */
export function mateLineWords(standing: MateLineStanding, person?: string): string {
  if (standing.waitingWords !== undefined) return standing.waitingWords;
  switch (standing.key) {
    case "failed":
      return "Did not pass on the Preview";
    case "rule-stopped":
      return "Automatic accept stopped";
    case "not-merged":
      return "Was not merged";
    case "rebuild-failed":
      return "Did not pass on the current main";
    case "ready":
      return standing.count === 1 ? "Ready" : `Ready · ${String(standing.count)}`;
    case "mergeable":
      return standing.count === 1
        ? WORK_STATE_WORDS.checked
        : `${WORK_STATE_WORDS.checked} · ${String(standing.count)}`;
    case "conflict":
      return "Conflicts with main";
    case "blocked":
      return standing.asks ? "Needs you" : "Draft blocked";
    case "newer-work":
      return "Has newer work";
    case "accepting":
    case "rebuilding":
      return CHECKING_WORD;
    case "merging":
      return "Merging";
    case "waits-for-person":
      return `Waits for ${person ?? "a merger"}`;
    case "waits-for-merge":
      return "Waits for a merger";
    case "waits-for-checks":
      return "Waits for GitHub’s checks";
    case "waits-for-github-review":
      return "Waits for a review on GitHub";
  }
}
