import type { FlowPullRequest } from "./projectFlow.ts";
import { standingRow } from "./standingTable.ts";

type MateStanding = Pick<
  FlowPullRequest,
  "standing" | "may" | "asks" | "asked" | "mergeCandidates"
>;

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

function waitingFor({ standing, asked, mergeCandidates }: MateStanding): Waiting | undefined {
  const change = standing?.change;
  if (change?.kind === "github-wait") {
    return { key: change.reason === "checks" ? "waits-for-checks" : "waits-for-github-review" };
  }
  if (change?.kind !== "mergeable") return undefined;
  const userId = asked?.userId ?? (mergeCandidates?.length === 1 ? mergeCandidates[0] : undefined);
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
  if (dotStanding?.key === "failed" && dotStanding.asks) return dotStanding;
  const asking = answers.filter((change) => change.asks === true);
  const failure = firstStanding(asking, failureUrgency);
  if (failure !== undefined) return { ...failure, dotStanding };
  if (dotStanding?.asks !== false) return dotStanding;
  const askedStanding = firstStanding(asking, urgency);
  return askedStanding === undefined ? dotStanding : { ...dotStanding, askedStanding };
}

const needsADot = new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]);

/** The selected standing has the first claim on the dot, then an unseen reply. */
export function mateDot(standing: MateLineStanding | undefined, unseen: boolean) {
  if (standing?.key === "failed") return "failed";
  if (standing?.asks === true && needsADot.has(standing.key)) return "attention";
  return unseen ? "unread" : undefined;
}
