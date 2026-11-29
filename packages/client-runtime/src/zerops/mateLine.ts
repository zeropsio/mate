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

type Waiting =
  | { readonly key: "waits-for-person"; readonly userId: string }
  | { readonly key: "waits-for-checks" | "waits-for-github-review" | "waits-for-merge" };

export type MateLineStanding = ({ readonly key: (typeof urgency)[number][0] } | Waiting) & {
  readonly count: number;
  readonly asks: boolean;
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

/** The card and menu use HQ's standing for this reader, with the overview's waits said once. */
export function mostUrgentStanding(
  changes: ReadonlyArray<MateStanding>,
  quiet = false,
): MateLineStanding | undefined {
  if (quiet) return undefined;
  const answers = changes.filter((change) => standingRow(change) !== undefined);
  for (const [key, matches] of urgency) {
    const selected = answers.filter(matches);
    if (selected.length > 0) {
      return { key, count: selected.length, asks: selected.some((change) => change.asks === true) };
    }
  }
  const waits = answers.flatMap((change) => waitingFor(change) ?? []);
  const [first] = waits;
  if (first === undefined) return undefined;
  return { ...first, count: waits.filter((wait) => wait.key === first.key).length, asks: false };
}

const needsADot = new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]);

/** The selected standing has the first claim on the dot, then an unseen reply. */
export function mateDot(standing: MateLineStanding | undefined, unseen: boolean) {
  if (standing?.key === "failed") return "failed";
  if (standing?.asks === true && needsADot.has(standing.key)) return "attention";
  return unseen ? "unread" : undefined;
}
