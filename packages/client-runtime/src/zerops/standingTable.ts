import type {
  HqChange,
  HqChangePress,
  HqChangeOffer,
  HqChangeStanding,
} from "@t3tools/shared/hqChanges";
import { GITHUB_REPAIR_MOVES } from "@t3tools/shared/hqWork";
import { mateTaskSourceLabel } from "@t3tools/contracts";

type StandingAnswer = {
  readonly said?: HqChange["said"];
  readonly standing?: HqChangeStanding | undefined;
  readonly may?: ReadonlyArray<HqChangeOffer> | undefined;
  readonly asks?: boolean | undefined;
  readonly task?: HqChange["task"];
  readonly acceptedVersion?:
    | Pick<NonNullable<HqChange["acceptedVersion"]>, "number" | "byRule">
    | undefined;
  readonly state?: HqChange["state"] | undefined;
  readonly acceptWish?: HqChange["acceptWish"] | undefined;
};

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

/**
 * What HQ says frees a change whose GitHub remote holds it, and whether it asks that of this
 * reader (`asks`).
 */
export function changeGithubFree(change: {
  readonly next?: HqChange["next"] | null | undefined;
  readonly asks?: boolean | undefined;
}): { readonly move: GithubFreeMove; readonly mine: boolean } | undefined {
  const move = githubFreeMove(change.next?.move);
  if (change.next?.who !== "structure-writers" || move === undefined) return undefined;
  return { move, mine: change.asks === true };
}

function hasAcceptedVersion(value: Pick<StandingAnswer, "standing" | "acceptedVersion">) {
  return value.acceptedVersion !== undefined || (value.standing?.change ?? null) !== null;
}

export const ACCEPTANCE_MODE_WORDS = {
  "accepted-by-rule": "Accepted by rule",
} as const;

function changeTaskSourceWords(source: NonNullable<HqChange["task"]>["source"]) {
  if (source.kind === "unknown") return undefined;
  return source.kind === "github-issue"
    ? `GitHub issue #${source.number}`
    : mateTaskSourceLabel(source);
}

/**
 * HQ's answer on a change as one displayed standing reads it: the reader's tone and presses, the
 * numbered work behind it. Where the change stands is its step's
 * cell (`workStep`); this holds no word of its own.
 */
export interface StandingFacts {
  readonly taskWords?: string;
  readonly tone: "asks" | "quiet" | "none";
  readonly presses: ReadonlyArray<HqChangePress>;
  readonly draft: boolean;
  /** The numbered work behind the displayed standing, where the row represents work. */
  readonly workKind?: "draft" | "change";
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

export function changeRow(value: StandingAnswer | null | undefined): StandingFacts | undefined {
  if (!value) return;
  const { said, standing, asks, task } = value;
  if (!said && !standing) return;
  const draft = said ? said.facts.side === "draft" : standing?.draft != null;
  const source =
    said &&
    ["mergeable", "asked-by-you", "mergeable-others", "asked-of-you"].includes(said.now.word) &&
    task
      ? changeTaskSourceWords(task.source)
      : undefined;
  return {
    ...(source && { taskWords: `task from ${source}` }),
    tone: asks ? "asks" : "quiet",
    presses: said?.may.map((item) => item.act) ?? [],
    draft,
    workKind:
      (draft && !value.acceptedVersion) ||
      (!said && value.state === "closed" && !hasAcceptedVersion(value))
        ? "draft"
        : "change",
  };
}
