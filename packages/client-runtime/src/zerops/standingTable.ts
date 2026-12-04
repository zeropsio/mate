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
  HqPreview,
  HqReadyNote,
} from "@t3tools/shared/hqChanges";
import { mateTaskSourceLabel } from "@t3tools/contracts";
import { HqWorkAskKind } from "@t3tools/shared/hqWork";
import * as Schema from "effect/Schema";

import { blockingHolds } from "./baseNote.ts";
import { mergeRefusalWords } from "./mergeRefusal.ts";

type AskStanding = { readonly kind: "question" | "running" };

type PreviewBuildEvidence = Pick<
  NonNullable<HqChange["previewBuild"]>,
  "state" | "reason" | "alreadyBuilt"
>;

type StandingAnswer = {
  readonly standing?: HqChangeStanding | AskStanding | undefined;
  readonly may?: ReadonlyArray<HqChangeOffer> | undefined;
  readonly asks?: boolean | undefined;
  readonly previewBuild?: PreviewBuildEvidence | undefined;
  readonly base?: HqChange["base"] | undefined;
  readonly holds?: HqChange["holds"] | undefined;
  readonly task?: HqChange["task"];
  readonly acceptedVersion?:
    | Pick<NonNullable<HqChange["acceptedVersion"]>, "number" | "byRule">
    | undefined;
  readonly state?: HqChange["state"] | undefined;
  readonly mergeRefusal?: HqChange["mergeRefusal"] | undefined;
};

type ItemStanding = HqDraftStanding | HqAcceptedChangeStanding | AskStanding;

const withoutTone = new Set<ItemStanding["kind"]>(["working", "merged", "dropped", "unknown"]);

export const GITHUB_DISCONNECTED = "GitHub disconnected";
export const RECONNECT_GITHUB = "Reconnect GitHub";
export const WAIT_FOR_GITHUB_RECONNECT = "Waits for an Owner or Admin to reconnect GitHub";

const blockedPhrases = {
  "base not accepted": "blocked-base-not-accepted",
  "base dropped": "blocked-base-dropped",
  "holds other work": "blocked-holds-other-work",
  [GITHUB_DISCONNECTED]: "blocked-github-disconnected",
} as const satisfies Record<Extract<ItemStanding, { kind: "blocked" }>["reason"], string>;

const readyPhrases = {
  "first version": "ready-first-version",
  "built while working": "ready-built-while-working",
  "after failure": "ready-after-failure",
  stopped: "ready-stopped",
  "could not build": "ready-could-not-build",
} as const satisfies Record<HqReadyNote, string>;

const notMergedPhrases = {
  conflict: "not-merged-conflict",
  refused: "not-merged-refused",
  "check failed": "not-merged-check-failed",
  "no right": "not-merged-no-right",
  "turned off": "not-merged-turned-off",
  "not now": "not-merged-not-now",
} as const satisfies Record<HqNotMergedReason, string>;

function isNotMergedReason(reason: string): reason is HqNotMergedReason {
  return Object.hasOwn(notMergedPhrases, reason);
}

const mergedPhrases = {
  "in Mate": "merged-in-mate",
  "on GitHub": "merged-on-github",
  "as part of": "merged-as-part-of",
} as const satisfies Record<
  Extract<HqAcceptedChangeStanding, { kind: "merged" }>["reason"],
  string
>;

const droppedPhrases = {
  "in Mate": "dropped-in-mate",
  "on GitHub": "dropped-on-github",
} as const satisfies Record<
  Extract<HqAcceptedChangeStanding, { kind: "dropped" }>["reason"],
  string
>;

const previewPhrases = {
  birth: "preview-birth",
  version: "preview-version",
  work: "preview-work",
  unpassed: "preview-unpassed",
  unknown: "unknown",
} as const satisfies Record<HqPreview["kind"], string>;

function itemPhrase(standing: ItemStanding, build: PreviewBuildEvidence | undefined) {
  switch (standing.kind) {
    case "accepting":
      if (standing.reason === "waiting") return `accepting-waiting-${standing.wait}` as const;
      if (standing.reason === "building" && build?.alreadyBuilt === true)
        return "accepting-already-built";
      return `accepting-${standing.reason}` as const;
    case "blocked":
      return blockedPhrases[standing.reason];
    case "ready": {
      const { note } = standing;
      if (note === undefined) return "ready";
      return Object.hasOwn(readyPhrases, note)
        ? readyPhrases[note as keyof typeof readyPhrases]
        : "ready";
    }
    case "merged":
      return mergedPhrases[standing.reason];
    case "dropped":
      return droppedPhrases[standing.reason];
    case "merging":
      return `merging-${standing.reason}` as const;
    case "sending":
      return `sending-${standing.reason}` as const;
    case "github-wait":
      return `github-wait-${standing.reason}` as const;
    case "merge-waits":
      return `merge-waits-${standing.reason}` as const;
    case "not-merged":
      return isNotMergedReason(standing.reason) ? notMergedPhrases[standing.reason] : "not-merged";
    case "mergeable":
      // HQ's ordered notes can apply together alongside this phrase.
      return "mergeable";
    case "rebuild-failed":
      // On the change side HQ supplies the latest build of the latest Accepted version.
      return build?.state === "unavailable" && build.reason === "not on the Preview before go-live"
        ? "preview-not-yet"
        : "rebuild-failed";
    case "working":
    case "failed":
    case "rule-stopped":
    case "rebuilding":
    case "conflict":
    case "base-dropped":
    case "base-first":
    case "newer-work":
    case "question":
    case "running":
    case "unknown":
      return standing.kind;
  }
  return standing satisfies never;
}

export type StandingPhraseKey =
  | ReturnType<typeof itemPhrase>
  | (typeof previewPhrases)[HqPreview["kind"]];

const notMergedWords: Readonly<Partial<Record<StandingPhraseKey, string>>> = {
  "not-merged-conflict": "It conflicts with main.",
  "not-merged-refused": "The merge was refused.",
  "not-merged-check-failed": "GitHub's checks failed.",
  "not-merged-no-right": "The merge limit no longer allows it.",
  "not-merged-turned-off": "Automatic steps were turned off.",
  "not-merged-not-now": "The automatic merge was stopped.",
};

/** HQ's specific refusal where it names one this client can say; else the standing's own reason. */
export const notMergedReasonWords = (
  key: StandingPhraseKey,
  refusal: HqChange["mergeRefusal"],
  titleOf: (number: number) => string | undefined,
) => mergeRefusalWords(refusal, titleOf) ?? notMergedWords[key];

function itemNote(item: ItemStanding | null, acceptedVersion: StandingAnswer["acceptedVersion"]) {
  if (item?.kind === "accepting" && item.note === "then merges") return "then-merges";
  if (item?.kind === "mergeable" && acceptedVersion?.byRule === true) return "accepted-by-rule";
  if (item?.kind === "merged" && item.note === "by rule") return "merged-by-rule";
  return undefined;
}

export const MERGED_AUTOMATICALLY = "Merged automatically";

function hasAcceptedVersion(value: Pick<StandingAnswer, "standing" | "acceptedVersion">) {
  const { standing } = value;
  return (
    value.acceptedVersion !== undefined ||
    (standing !== undefined && "change" in standing && standing.change !== null)
  );
}

export const ACCEPTANCE_MODE_WORDS = {
  "accepted-by-your-setting": "Accepted by your setting",
  "accepted-by-rule": "Accepted by rule",
} as const;

/** A personal setting belongs to its author. An authorless Mate works by rule. */
export function acceptanceMode(
  authorId: string | null | undefined,
  viewerId: string | undefined,
): keyof typeof ACCEPTANCE_MODE_WORDS | undefined {
  if (authorId === null) return "accepted-by-rule";
  if (authorId !== undefined && authorId === viewerId) return "accepted-by-your-setting";
  return undefined;
}

function changeTaskSourceWords(source: NonNullable<HqChange["task"]>["source"]) {
  if (source.kind === "unknown") return undefined;
  return source.kind === "github-issue"
    ? `GitHub issue #${source.number}`
    : mateTaskSourceLabel(source);
}

export interface StandingRow {
  readonly phraseKey: StandingPhraseKey | null;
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
export function changeNumberLabel(number: number, row: StandingRow | undefined): string {
  const label = `#${number}`;
  if (row === undefined) return label;
  return `${row.workKind === "draft" ? "Draft" : "Change"} ${label}`;
}

export type ChangeBaseRepair =
  | {
      readonly kind:
        | "keep-base-work"
        | "take-out-base-work"
        | "build-on-held-work"
        | "take-out-held-work"
        | "bring-base-in";
      readonly number: number | undefined;
    }
  /** HQ's offers on a refused merge: a new revision from main that keeps or removes the work of the changes it names. */
  | { readonly kind: "keep-work" | "remove-work"; readonly numbers: ReadonlyArray<number> };

export type ChangeBasePress =
  | { readonly kind: "view-base"; readonly number: number }
  | ChangeBaseRepair;

const NOT_MERGED_PHRASES: ReadonlySet<StandingPhraseKey | null> = new Set([
  "not-merged",
  ...Object.values(notMergedPhrases),
]);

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
  phrase: StandingPhraseKey | null,
  { base, holds, mergeRefusal }: StandingAnswer,
  mayAskMate: boolean,
): ReadonlyArray<ChangeBasePress> {
  const offered = NOT_MERGED_PHRASES.has(phrase) ? offeredRepairs(mergeRefusal) : [];
  if (offered.length > 0) return offered;
  const number = base?.number;
  const view: ReadonlyArray<ChangeBasePress> =
    phrase === "base-first" && number !== undefined ? [{ kind: "view-base", number }] : [];
  if (!mayAskMate) return view;
  switch (phrase) {
    case "blocked-base-dropped":
    case "base-dropped":
      return [
        { kind: "keep-base-work", number },
        { kind: "take-out-base-work", number },
      ];
    case "blocked-holds-other-work": {
      const [held] = blockingHolds(holds);
      return held === undefined
        ? []
        : [
            { kind: "build-on-held-work", number: held },
            { kind: "take-out-held-work", number: held },
          ];
    }
    case "blocked-base-not-accepted":
    case "merged-as-part-of":
    case "merged-in-mate":
    case "merged-on-github":
    case "dropped-in-mate":
    case "dropped-on-github":
    case "unknown":
    case null:
      return [];
    default:
      return base?.behind === true ? [...view, { kind: "bring-base-in", number }] : view;
  }
}

const ENDED_PHRASES: ReadonlySet<string> = new Set([
  ...Object.values(mergedPhrases),
  ...Object.values(droppedPhrases),
]);

/** Whether a row's phrase says its change ended: merged, or dropped in Mate or on GitHub. */
export function standingEnded(row: Pick<StandingRow, "phraseKey"> | undefined): boolean {
  return row?.phraseKey != null && ENDED_PHRASES.has(row.phraseKey);
}

/** The presses that are a reader's next move on a change: never a look, a drop or Not now. */
const READER_MOVES = [
  "accept",
  "accept-merge",
  "try-again",
  "stop",
  "rebuild",
  "merge",
  "ask",
  "take-back",
  "ask-mate",
] as const satisfies ReadonlyArray<HqChangePress>;
export type ReaderMove = (typeof READER_MOVES)[number];

function isReaderMove(move: string): move is ReaderMove {
  return (READER_MOVES as ReadonlyArray<string>).includes(move);
}

/** HQ's ask on a reconnect is the reader's structure permission for this change. */
export function changeReconnect(change: {
  readonly next?: HqChangeNext | null | undefined;
  readonly asks?: boolean | undefined;
}) {
  if (change.next?.who !== "structure-writers" || change.next.move !== "reconnect")
    return undefined;
  return change.asks === true ? "reconnect" : "wait";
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
  if (move === "reconnect") return undefined;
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

const isWorkAsk = Schema.is(HqWorkAskKind);

/** Older named reads can tell the reader's ask using the same closed set as app-work. */
export function namedWorkAskKind(
  change: Parameters<typeof readerMove>[0] | undefined,
  userId?: string,
): typeof HqWorkAskKind.Type | undefined {
  if (change?.asks !== true) return undefined;
  const move = change.next?.move;
  if (move !== undefined) return isWorkAsk(move) ? move : undefined;
  const offered = readerMove(change, userId);
  if (offered !== undefined) return isWorkAsk(offered) ? offered : undefined;
  return change.may?.includes("review") === true ? "review" : undefined;
}

/** A disconnected change takes the row before its open Draft, following HQ's next move. */
export function standingRow(
  value: StandingAnswer | HqPreview | null | undefined,
  mayAskMate = false,
): StandingRow | undefined {
  if (value === null || value === undefined) return undefined;
  // A flow can carry both standing and its own kind (code or recipe).
  if (!("standing" in value)) {
    if (!("kind" in value) || !Object.prototype.hasOwnProperty.call(previewPhrases, value.kind))
      return undefined;
    return {
      phraseKey: previewPhrases[value.kind],
      tone: value.kind === "unknown" ? "none" : "quiet",
      presses: [],
      draft: false,
    };
  }

  const { standing, may: offers, asks, previewBuild, task } = value;
  if (standing === undefined || offers === undefined || asks === undefined) return undefined;
  const may = offers.filter((offer) => offer !== "end-task");
  const draft = "draft" in standing && standing.draft !== null;
  const accepted = hasAcceptedVersion(value);
  const item =
    "draft" in standing
      ? standing.change?.kind === "blocked"
        ? standing.change
        : (standing.draft ?? standing.change)
      : standing;
  // Closed before it was ever accepted: dropped, whether its Mate or a person dropped it.
  const droppedDraft = item === null && value.state === "closed" && !accepted;
  const kind = item?.kind;
  const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet";
  const note = itemNote(item, value.acceptedVersion);
  const notice = item !== null && "notice" in item ? item.notice : undefined;
  const source = kind === "mergeable" && task ? changeTaskSourceWords(task.source) : undefined;

  // The HQ decoder clears may when either standing is unknown.
  const phraseKey = droppedDraft
    ? "dropped-in-mate"
    : item === null
      ? null
      : itemPhrase(item, previewBuild);
  const companions = basePresses(phraseKey, value, mayAskMate && may.length > 0);
  return {
    ...(note === undefined ? {} : { noteKey: note }),
    ...(notice === undefined ? {} : { notice }),
    ...(source === undefined ? {} : { taskWords: `task from ${source}` }),
    phraseKey,
    tone,
    presses: may,
    draft,
    workKind: !accepted && (draft || droppedDraft) ? "draft" : "change",
    ...(companions.length === 0 ? {} : { basePresses: companions }),
  };
}
