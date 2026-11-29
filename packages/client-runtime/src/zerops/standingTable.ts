import type {
  HqAcceptedChangeStanding,
  HqChange,
  HqChangePress,
  HqChangeStanding,
  HqDraftStanding,
  HqNotMergedReason,
  HqPreview,
} from "@t3tools/shared/hqChanges";

type AskStanding = { readonly kind: "question" | "running" };

type PreviewBuildEvidence = Pick<NonNullable<HqChange["previewBuild"]>, "state" | "reason">;

type StandingAnswer = {
  readonly standing?: HqChangeStanding | AskStanding | undefined;
  readonly may?: ReadonlyArray<HqChangePress> | undefined;
  readonly asks?: boolean | undefined;
  readonly previewBuild?: PreviewBuildEvidence | undefined;
};

type ItemStanding = HqDraftStanding | HqAcceptedChangeStanding | AskStanding;

const withoutTone = new Set<ItemStanding["kind"]>(["working", "merged", "dropped", "unknown"]);

const blockedPhrases = {
  "not your Mate": "blocked-not-your-mate",
  "base not accepted": "blocked-base-not-accepted",
  "base dropped": "blocked-base-dropped",
  "holds other work": "blocked-holds-other-work",
} as const satisfies Record<Extract<HqDraftStanding, { kind: "blocked" }>["reason"], string>;

const readyPhrases = {
  "first version": "ready-first-version",
  "built while working": "ready-built-while-working",
  "after failure": "ready-after-failure",
  stopped: "ready-stopped",
  "could not build": "ready-could-not-build",
} as const satisfies Record<
  NonNullable<Extract<HqDraftStanding, { kind: "ready" }>["note"]>,
  string
>;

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
      return standing.reason === "waiting"
        ? (`accepting-waiting-${standing.wait}` as const)
        : (`accepting-${standing.reason}` as const);
    case "blocked":
      return blockedPhrases[standing.reason];
    case "ready":
      return standing.note === undefined ? "ready" : readyPhrases[standing.note];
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

export const notMergedReasonWords = (key: StandingPhraseKey) => notMergedWords[key];

function itemNote(item: ItemStanding | null) {
  if (item?.kind === "accepting" && item.note === "then merges") return "then-merges";
  if (item?.kind === "mergeable" && item.notes?.includes("accepted by rule"))
    return "accepted-by-rule";
  if (item?.kind === "merged" && item.note === "by rule") return "merged-by-rule";
  return undefined;
}

export interface StandingRow {
  readonly phraseKey: StandingPhraseKey | null;
  readonly noteKey?: Exclude<ReturnType<typeof itemNote>, undefined>;
  readonly tone: "asks" | "quiet" | "none";
  readonly presses: ReadonlyArray<HqChangePress>;
  readonly draft: boolean;
}

/** The row for HQ's displayed value. A Draft takes the row when both sides are present. */
export function standingRow(
  value: StandingAnswer | HqPreview | null | undefined,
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

  const { standing, may, asks, previewBuild } = value;
  if (standing === undefined || may === undefined || asks === undefined) return undefined;
  const item = "draft" in standing ? (standing.draft ?? standing.change) : standing;
  const kind = item?.kind;
  const tone = kind === undefined || withoutTone.has(kind) ? "none" : asks ? "asks" : "quiet";
  const note = itemNote(item);

  // The HQ decoder clears may when either standing is unknown.
  return {
    ...(note === undefined ? {} : { noteKey: note }),
    phraseKey: item === null ? null : itemPhrase(item, previewBuild),
    tone,
    presses: may,
    draft: "draft" in standing && standing.draft !== null,
  };
}
