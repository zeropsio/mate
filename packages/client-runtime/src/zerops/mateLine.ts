import { displayChangeTitle, type FlowPullRequest } from "./projectFlow.ts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { workReference, type HqWorkAsk } from "@t3tools/shared/hqWork";
import type { HqMate } from "./hq/client.ts";
import { knownWorkState } from "./phaseWords.ts";
import { workOperationText, workStep, type WorkStepRow } from "./work/workStep.ts";
import { standingRow } from "./standingTable.ts";

/** A change standing as HQ answers this reader. */
type MateStanding = Pick<FlowPullRequest, "standing" | "may" | "asks" | "next">;

const urgency = [
  ["failed", ({ standing }) => standing?.draft?.kind === "failed"],
  [
    "ready",
    ({ standing }) => standing?.draft?.kind === "ready" && standing.change?.kind !== "newer-work",
  ],
  [
    "mergeable",
    ({ standing, may }) =>
      standing?.change?.kind === "mergeable" && may?.includes("merge") === true,
  ],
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
  readonly repo?: string | undefined;
  readonly number?: number | undefined;
}

type Waiting =
  | { readonly key: "waits-for-person"; readonly userId: string }
  | { readonly key: "waits-for-checks" | "waits-for-github-review" | "waits-for-merge" };

export type MateLineStanding = (
  | Waiting
  | {
      readonly key:
        | (typeof urgency)[number][0]
        | (typeof failureUrgency)[number][0]
        | "work"
        | "work-failed";
    }
) &
  Named & {
    readonly asks: boolean;
    readonly state?: string;
    readonly liveTag?: string;
    readonly row?: WorkStepRow;
    readonly failure?: string;
  };

function waitingFor(item: MateStanding): Waiting | undefined {
  const change = item.standing?.change;
  if (change?.kind === "github-wait")
    return { key: change.reason === "checks" ? "waits-for-checks" : "waits-for-github-review" };
  if (change?.kind !== "mergeable") return undefined;
  const who = item.next?.move === "merge" ? item.next.who : undefined;
  const userId = Array.isArray(who) && who.length === 1 ? who[0] : undefined;
  return userId === undefined ? { key: "waits-for-merge" } : { key: "waits-for-person", userId };
}

function lineOf(
  item: MateStanding & Named,
  state: string | undefined,
  asks: boolean,
  liveTag?: string | null,
  ask?: HqWorkAsk | null,
): MateLineStanding {
  const { title, repo, number } = item;
  const who = item.next?.move === "merge" ? item.next.who : undefined;
  const row: WorkStepRow = {
    state: knownWorkState(state),
    ask,
    changeEvidence: { ...item, asks },
    askedOf: Array.isArray(who) && who.length === 1 ? who[0] : undefined,
    liveTag: liveTag ?? undefined,
  };
  const name = { title, repo, number, row };
  if (state === "merged" || state === "live" || state === "ended")
    return { key: "work", ...name, state, asks, ...(liveTag == null ? {} : { liveTag }) };
  const failure = failureUrgency.find(([, matches]) => matches(item))?.[0];
  const mark = urgency.find(([, matches]) => matches(item))?.[0];
  return {
    ...(failure !== undefined || mark !== undefined
      ? { key: failure ?? mark! }
      : (waitingFor(item) ?? { key: "work" })),
    ...name,
    ...(state === undefined ? {} : { state }),
    asks,
  };
}

/** Wording for an already named change from HQ's pre-Work navigation. */
export function legacyChangeLine(change: HqNavigationChange): MateLineStanding | undefined {
  if (standingRow(change) === undefined) return undefined;
  return lineOf({ ...change, title: displayChangeTitle(change) }, change.work?.state, change.asks);
}

/** The row and dot speak about the same Work key selected by HQ. */
export function currentWorkLine(
  mate: Pick<HqMate, "work" | "legacyWorkLine"> | null | undefined,
  changes: ReadonlyArray<HqNavigationChange>,
  asks: Readonly<Record<string, HqWorkAsk>> | undefined,
): MateLineStanding | undefined {
  const work = mate?.work;
  if (work === undefined) return mate?.legacyWorkLine;
  if (work === null) return undefined;
  const ref = workReference(work.key).change;
  if (ref === null) return undefined;
  const change = changes.find(({ repo, number }) => repo === ref.repo && number === ref.number);
  const title = work.title ?? (change === undefined ? undefined : displayChangeTitle(change));
  if (title === undefined) return undefined;
  const asked = asks !== undefined && Object.hasOwn(asks, work.key);
  return lineOf(
    { ...change, ...ref, title, standing: work.standing ?? undefined },
    work.state,
    asked,
    work.liveTag,
    asks?.[work.key] ?? null,
  );
}

/** Use the failure from the Work row HQ selected, including work with no change. */
export function mateLineWithFailure(
  line: MateLineStanding | undefined,
  failure: string | undefined,
  title = line?.title,
): MateLineStanding | undefined {
  if (failure === undefined || title === undefined) return line;
  return {
    ...line,
    key: "work-failed",
    title,
    asks: line?.asks ?? false,
    failure,
  };
}

const broken = new Set<MateLineStanding["key"]>([
  "work-failed",
  "failed",
  ...failureUrgency.map(([key]) => key),
]);

/** A standing of a Draft or change that broke: what to do next is decided after seeing why. */
export function standingBroke(standing: Pick<MateLineStanding, "key">): boolean {
  return broken.has(standing.key);
}

/** Ink for the selected Work, or an unread dot. */
export function mateDot(line: MateLineStanding | undefined, unseen: boolean) {
  if (line !== undefined && standingBroke(line)) return "failed";
  if (line?.asks === true) return "attention";
  return unseen ? "unread" : undefined;
}

/** The menu and application overview pair the same Work wording with its title. */
export function mateLineWords(standing: MateLineStanding, person?: string): string {
  const fact =
    standing.failure === undefined
      ? workStep(
          {
            ...standing.row,
            askedOfName: person,
          },
          {},
          { mateName: "Its Mate", person: () => undefined },
        ).word
      : workOperationText(standing.failure, { failed: true })?.word;
  return !fact ? standing.title : `${fact} · ${standing.title}`;
}
