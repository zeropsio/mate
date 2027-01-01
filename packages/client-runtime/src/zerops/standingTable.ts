import type {
  HqAcceptedChangeStanding,
  HqChange,
  HqChangeNotice,
  HqChangeNext,
  HqChangePress,
  HqChangeOffer,
  HqChangeStanding,
  HqDraftStanding,
  HqNotMergedReason,
} from "@t3tools/shared/hqChanges";
import { GITHUB_REPAIR_MOVES } from "@t3tools/shared/hqWork";
import { mateTaskSourceLabel } from "@t3tools/contracts";

import { blockingHolds } from "./baseNote.ts";
import { mergeRefusalWords } from "./mergeRefusal.ts";

type StandingAnswer = {
  readonly standing?: HqChangeStanding | undefined;
  readonly may?: ReadonlyArray<HqChangeOffer> | undefined;
  readonly asks?: boolean | undefined;
  readonly base?: HqChange["base"] | undefined;
  readonly holds?: HqChange["holds"] | undefined;
  readonly task?: HqChange["task"];
  readonly acceptedVersion?:
    | Pick<NonNullable<HqChange["acceptedVersion"]>, "number" | "byRule">
    | undefined;
  readonly state?: HqChange["state"] | undefined;
  readonly acceptWish?: HqChange["acceptWish"] | undefined;
  readonly mergeRefusal?: HqChange["mergeRefusal"] | undefined;
};

type ItemStanding = HqDraftStanding | HqAcceptedChangeStanding;

const withoutTone = new Set<ItemStanding["kind"]>(["working", "merged", "dropped", "unknown"]);

export const GITHUB_DISCONNECTED = "GitHub disconnected";
export const RECONNECT_GITHUB = "Reconnect GitHub";
export const DISCONNECT_GITHUB = "Disconnect GitHub";
export const UNARCHIVE_ON_GITHUB = "Unarchive on GitHub";

/** HQ's moves that free a change its GitHub remote holds, by what GitHub last told of it. */
export type GithubFreeMove = (typeof GITHUB_REPAIR_MOVES)[number];

/** The move HQ names to free a change its GitHub remote holds; none for any other. */
export function githubFreeMove(move: string | undefined): GithubFreeMove | undefined {
  return GITHUB_REPAIR_MOVES.find((kind) => kind === move);
}

/** Who a held change waits for where the reader may not free it, by HQ's move. */
export const WAIT_FOR_GITHUB: Readonly<Record<GithubFreeMove, string>> = {
  install: "Waits for an Owner or Admin to install the GitHub app",
  "accept-installation": "Waits for an Owner or Admin to accept the GitHub installation",
  "resume-installation": "Waits for an Owner or Admin to resume the GitHub installation",
  check: "Waits for an Owner or Admin to check the GitHub connection",
  reconnect: "Waits for an Owner or Admin to reconnect GitHub",
  disconnect: "Waits for an Owner or Admin to disconnect GitHub",
  unarchive: "Waits for an Owner or Admin to unarchive it on GitHub or disconnect it",
};

const notMergedWords: Readonly<Record<HqNotMergedReason, string>> = {
  // The ended Merge's, no clash of now: HQ's standing names that one itself (`conflict`).
  conflict: "It conflicted with the merged code.",
  refused: "The merge was refused.",
  "check failed": "GitHub's checks failed.",
  "no right": "The merge limit no longer allows it.",
  "turned off": "Automatic steps were turned off.",
  "not now": "The automatic merge was stopped.",
};

/** HQ's specific refusal where it names one this client can say; else HQ's not-merged reason. */
export const notMergedReasonWords = (
  reason: string,
  refusal: HqChange["mergeRefusal"],
  titleOf: (number: number) => string | undefined,
) =>
  mergeRefusalWords(refusal, titleOf) ??
  (Object.hasOwn(notMergedWords, reason) ? notMergedWords[reason as HqNotMergedReason] : undefined);

/**
 * What follows by itself once a running Accept's build passes. HQ's `acceptWish` says it of a
 * person's Accept whatever the Draft's note says (a clash with main takes the note's place); by a
 * rule's Accept the note alone does.
 */
export function acceptGoesOn(
  item: ItemStanding | null | undefined,
  acceptWish: string | undefined,
): "merges" | "live" | undefined {
  // An update of an accepted version carries its waiting merge too, which only HQ's wish says.
  if (item?.kind !== "accepting" && item?.kind !== "rebuilding") return undefined;
  const note = item.kind === "accepting" ? item.note : undefined;
  if (acceptWish === "live" || note === "then puts live") return "live";
  if (acceptWish === "merge" || note === "then merges") return "merges";
  return undefined;
}

function itemNote(
  item: ItemStanding | null,
  { acceptedVersion, acceptWish }: Pick<StandingAnswer, "acceptedVersion" | "acceptWish">,
) {
  if (acceptGoesOn(item, acceptWish) !== undefined) return "then-merges";
  if (item?.kind === "mergeable" && acceptedVersion?.byRule === true) return "accepted-by-rule";
  if (item?.kind === "merged" && item.note === "by rule") return "merged-by-rule";
  return undefined;
}

export const MERGED_AUTOMATICALLY = "Merged automatically";

function hasAcceptedVersion(value: Pick<StandingAnswer, "standing" | "acceptedVersion">) {
  return value.acceptedVersion !== undefined || (value.standing?.change ?? null) !== null;
}

export const ACCEPTANCE_MODE_WORDS = {
  "accepted-by-rule": "Accepted by rule",
} as const;

/** Only an automated Mate's authorless Draft is accepted without a person's press: by rule. */
export function acceptanceMode(
  authorId: string | null | undefined,
): keyof typeof ACCEPTANCE_MODE_WORDS | undefined {
  return authorId === null ? "accepted-by-rule" : undefined;
}

function changeTaskSourceWords(source: NonNullable<HqChange["task"]>["source"]) {
  if (source.kind === "unknown") return undefined;
  return source.kind === "github-issue"
    ? `GitHub issue #${source.number}`
    : mateTaskSourceLabel(source);
}

/**
 * HQ's answer on a change as one displayed standing reads it: the reader's tone and presses, the
 * numbered work behind it and the base repairs it offers. Where the change stands is its step's
 * cell (`workStep`); this holds no word of its own.
 */
export interface StandingFacts {
  readonly noteKey?: Exclude<ReturnType<typeof itemNote>, undefined>;
  readonly notice?: HqChangeNotice;
  readonly taskWords?: string;
  readonly tone: "asks" | "quiet" | "none";
  readonly presses: ReadonlyArray<HqChangePress>;
  readonly draft: boolean;
  /** The numbered work behind the displayed standing, where the row represents work. */
  readonly workKind?: "draft" | "change";
  readonly basePresses?: ReadonlyArray<ChangeBasePress>;
}

/** A numbered reference uses the displayed standing. A link alone supplies only its number. */
export function changeNumberLabel(number: number, row: StandingFacts | undefined): string {
  const label = `#${number}`;
  if (row === undefined) return label;
  return `${row.workKind === "draft" ? "Draft" : "Change"} ${label}`;
}

export type ChangeBaseRepair =
  | {
      readonly kind: "keep-base-work" | "take-out-base-work" | "bring-base-in";
      readonly number: number | undefined;
    }
  /** HQ's offers on a refused merge: a new revision from main that keeps or removes the work of the changes it names. */
  | { readonly kind: "keep-work" | "remove-work"; readonly numbers: ReadonlyArray<number> }
  /** A Draft holding other Drafts' work it was not started from: kept as one with all of them, or rebuilt without them. */
  | {
      readonly kind: "keep-held-work" | "take-out-held-work";
      readonly numbers: ReadonlyArray<number>;
    };

export type ChangeBasePress =
  | { readonly kind: "view-base"; readonly number: number }
  | ChangeBaseRepair;

/** The recoveries HQ offers for a refused merge, each naming every change HQ lists. */
function offeredRepairs(refusal: StandingAnswer["mergeRefusal"]): ReadonlyArray<ChangeBasePress> {
  const numbers = refusal?.changes ?? [];
  if (numbers.length === 0) return [];
  const offers = refusal?.offers ?? [];
  return [
    ...(offers.includes("keep_work") ? [{ kind: "keep-work" as const, numbers }] : []),
    ...(offers.includes("remove_work") ? [{ kind: "remove-work" as const, numbers }] : []),
  ];
}

function basePresses(
  item: ItemStanding | null,
  { base, holds, mergeRefusal }: StandingAnswer,
  mayAskMate: boolean,
): ReadonlyArray<ChangeBasePress> {
  if (item === null) return [];
  const offered = item.kind === "not-merged" ? offeredRepairs(mergeRefusal) : [];
  if (offered.length > 0) return offered;
  const number = base?.number;
  const view: ReadonlyArray<ChangeBasePress> =
    item.kind === "base-first" && number !== undefined ? [{ kind: "view-base", number }] : [];
  if (!mayAskMate) return view;
  const reason = item.kind === "blocked" ? item.reason : undefined;
  if (item.kind === "base-dropped" || reason === "base dropped")
    return [
      { kind: "keep-base-work", number },
      { kind: "take-out-base-work", number },
    ];
  switch (reason ?? item.kind) {
    case "holds other work": {
      const held = blockingHolds(holds);
      return held.length === 0
        ? []
        : [
            { kind: "keep-held-work", numbers: held },
            { kind: "take-out-held-work", numbers: held },
          ];
    }
    case "base not accepted":
    case "merged":
    case "dropped":
    case "unknown":
      return [];
    default:
      return base?.behind === true ? [...view, { kind: "bring-base-in", number }] : view;
  }
}

/** The presses that are a reader's next move on a change: never a look, a drop or Not now. */
const READER_MOVES = [
  "accept",
  "accept-merge",
  "try-again",
  "stop",
  "rebuild",
  "rebuild-merge",
  "merge",
  "ask",
  "take-back",
] as const satisfies ReadonlyArray<HqChangePress>;
export type ReaderMove = (typeof READER_MOVES)[number];

function isReaderMove(move: string): move is ReaderMove {
  return (READER_MOVES as ReadonlyArray<string>).includes(move);
}

/**
 * HQ's ask to free a change its GitHub remote holds is the
 * reader's structure permission for this change: the move, and whether the reader may make it.
 */
export function changeGithubFree(change: {
  readonly next?: HqChangeNext | null | undefined;
  readonly asks?: boolean | undefined;
}): { readonly move: GithubFreeMove; readonly mine: boolean } | undefined {
  const move = githubFreeMove(change.next?.move);
  if (change.next?.who !== "structure-writers" || move === undefined) return undefined;
  return { move, mine: change.asks === true };
}

/**
 * What the reader does next on a change, said after where it stands: the press HQ names them for
 * next; else, where the change asks them, the first press they may make that moves it on.
 */
export function readerMove(
  change: {
    readonly next?: HqChangeNext | null | undefined;
    readonly may?: ReadonlyArray<HqChangeOffer> | undefined;
    readonly asks?: boolean | undefined;
  },
  userId: string | undefined,
): ReaderMove | undefined {
  const who = change.next?.who;
  const move = change.next?.move;
  if (githubFreeMove(move) !== undefined) return undefined;
  if (
    userId !== undefined &&
    typeof who === "object" &&
    who !== null &&
    who.includes(userId) &&
    move !== undefined &&
    isReaderMove(move)
  )
    return move;
  if (change.asks !== true) return undefined;
  return change.may?.find(isReaderMove);
}

/** A disconnected change takes the row before its open Draft, following HQ's next move. */
export function standingFacts(
  value: StandingAnswer | null | undefined,
  mayAskMate = false,
): StandingFacts | undefined {
  if (value === null || value === undefined) return undefined;
  const { standing, may: offers, asks, task } = value;
  if (standing === undefined || offers === undefined || asks === undefined) return undefined;
  const may = offers.filter((offer) => offer !== "end-task");
  const draft = standing.draft != null;
  const accepted = hasAcceptedVersion(value);
  const item =
    standing.change?.kind === "blocked"
      ? standing.change
      : (standing.draft ?? standing.change ?? null);
  // Closed before it was ever accepted: dropped, whether its Mate or a person dropped it.
  const droppedDraft = item === null && value.state === "closed" && !accepted;
  const kind = item?.kind;
  const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet";
  const note = itemNote(item, value);
  const notice = item !== null && "notice" in item ? item.notice : undefined;
  const source = kind === "mergeable" && task ? changeTaskSourceWords(task.source) : undefined;
  // The HQ decoder clears may when either standing is unknown.
  const companions = basePresses(item, value, mayAskMate && may.length > 0);
  return {
    ...(note === undefined ? {} : { noteKey: note }),
    ...(notice === undefined ? {} : { notice }),
    ...(source === undefined ? {} : { taskWords: `task from ${source}` }),
    tone,
    presses: may,
    draft,
    workKind: !accepted && (draft || droppedDraft) ? "draft" : "change",
    ...(companions.length === 0 ? {} : { basePresses: companions }),
  };
}
