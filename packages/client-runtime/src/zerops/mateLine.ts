import { CHECKING_WORD, WORK_STATE_WORDS } from "./phaseWords.ts";
import { displayChangeTitle, type FlowPullRequest } from "./projectFlow.ts";
import { standingRow } from "./standingTable.ts";

/** A change as HQ answers this reader, with what names it (`displayChangeTitle`) and where it is. */
type MateStanding = Pick<FlowPullRequest, "standing" | "may" | "asks" | "next"> &
  Parameters<typeof displayChangeTitle>[0] & { readonly repo: string; readonly number: number };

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

/** The change a standing names: its title, and its repository and number, which open it. */
interface Named {
  readonly title: string;
  readonly repo: string;
  readonly number: number;
}

function named(change: MateStanding): Named {
  return { title: displayChangeTitle(change), repo: change.repo, number: change.number };
}

type Waiting = (
  | { readonly key: "waits-for-person"; readonly userId: string }
  | { readonly key: "waits-for-checks" | "waits-for-github-review" | "waits-for-merge" }
) &
  Named;

/** The first change in a standing is the one its line names. */
type Standing<T> = T & { readonly asks: boolean } & Named;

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

function waitingFor(item: MateStanding): Waiting | undefined {
  const { standing, next } = item;
  const change = standing?.change;
  if (change?.kind === "github-wait") {
    const key = change.reason === "checks" ? "waits-for-checks" : "waits-for-github-review";
    return { key, ...named(item) };
  }
  if (change?.kind !== "mergeable") return undefined;
  const who = next?.move === "merge" ? next.who : undefined;
  const userId = Array.isArray(who) && who.length === 1 ? who[0] : undefined;
  return userId === undefined
    ? { key: "waits-for-merge", ...named(item) }
    : { key: "waits-for-person", userId, ...named(item) };
}

function firstStanding<Key extends string>(
  changes: ReadonlyArray<MateStanding>,
  order: ReadonlyArray<readonly [Key, (change: MateStanding) => boolean]>,
): Standing<{ readonly key: Key }> | undefined {
  for (const [key, matches] of order) {
    const selected = changes.filter(matches);
    const [first] = selected;
    if (first !== undefined) {
      const asks = selected.some((change) => change.asks === true);
      return { key, asks, ...named(first) };
    }
  }
}

function markedStanding(answers: ReadonlyArray<MateStanding>): MarkedStanding | undefined {
  const standing = firstStanding(answers, urgency);
  if (standing !== undefined) return standing;
  const mergeable = answers.find(
    ({ standing, may }) => standing?.change?.kind === "mergeable" && may?.includes("merge"),
  );
  if (mergeable !== undefined) {
    return { key: "mergeable", asks: false, ...named(mergeable) };
  }
  for (const change of answers) {
    const wait = waitingFor(change);
    if (wait !== undefined) return { ...wait, asks: false };
  }
  return undefined;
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
  if (dotStanding?.key === "failed" && dotStanding.asks) return dotStanding;
  const failure = firstStanding(asking, failureUrgency);
  if (failure !== undefined) return { ...failure, dotStanding };
  if (dotStanding === undefined) return undefined;
  if (dotStanding.asks) return dotStanding;
  const askedStanding = firstStanding(asking, urgency);
  return askedStanding === undefined ? dotStanding : { ...dotStanding, askedStanding };
}

/**
 * The standing a Mate's line says where a change of its asks the reader: the leading one where it
 * asks, else the highest one HQ asks them to act on; none where nothing asks them.
 */
export function askingStanding(line: MateLineStanding | undefined): MateLineStanding | undefined {
  const waiting = line?.askedStanding ?? line;
  return waiting?.asks === true ? waiting : undefined;
}

const broken = new Set<MateLineStanding["key"]>(["failed", ...failureUrgency.map(([key]) => key)]);

/** A standing of a Draft or change that broke: what to do next is decided after seeing why. */
export function standingBroke(standing: Pick<MateLineStanding, "key">): boolean {
  return broken.has(standing.key);
}

const needsADot = new Set(["ready", "mergeable", "conflict", "blocked", "newer-work"]);

/** A failure line keeps the dot of the standing it speaks ahead of. */
export function mateDot(line: MateLineStanding | undefined, unseen: boolean) {
  const standing = line !== undefined && "dotStanding" in line ? line.dotStanding : line;
  if (standing?.key === "failed") return "failed";
  if (standing?.asks === true && needsADot.has(standing.key)) return "attention";
  return unseen ? "unread" : undefined;
}

/**
 * What a standing says that the Mate's change mark and dot cannot draw: a failure's reason, what
 * it waits on or what moves it. Absent where it only waits on the reader: the mark draws that, and
 * how many.
 */
function standingFact(standing: MateLineStanding, person?: string): string | undefined {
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
      return standing.asks ? undefined : "Ready";
    case "mergeable":
      return standing.asks ? undefined : WORK_STATE_WORDS.checked;
    case "conflict":
      return "Conflicts with main";
    case "blocked":
      return "Draft blocked";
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

/**
 * The menu and the application overview say the same standing in the same words: the change's
 * title, after what the mark cannot draw of it.
 */
export function mateLineWords(standing: MateLineStanding, person?: string): string {
  const fact = standingFact(standing, person);
  return fact === undefined ? standing.title : `${fact} · ${standing.title}`;
}
