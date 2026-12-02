/**
 * A crew run in an open Draft of its Mate: the one decision over the run's start, a builder's tree
 * being brought to the Draft, each copy on that tree following it, and a head going back to it: the
 * verified head at finish, or each landing at once where builders' pool trees share the Draft. The
 * engine's
 * effects carry its answer out; the crew's rows and refusals are its answer in words.
 *
 * @module crew/crewDraft
 */
import type { CrewRunDraftKey } from "@t3tools/contracts";

/** What of an open change the crew reads, from HQ's link state of this Mate. */
export interface MateDraftChange {
  readonly repo: string;
  readonly number: number;
  readonly title: string | null;
  readonly state: "open" | "merged" | "closed";
  readonly head: string | null;
  readonly branch?: string | undefined;
}

/** A Draft a run may work in, as HQ's link state has it. */
export interface OpenDraft {
  readonly repo: string;
  readonly number: number;
  readonly branch: string;
  readonly head: string;
  /** The title HQ names now, for a refusal's words; never recorded on the run. */
  readonly title: string;
}

/** A pool builder's tree after its fetch, against the Draft's head. */
export interface PoolTreeRead {
  readonly kind: "pool";
  readonly fetched: true;
  readonly tree: string;
  /** Uncommitted edits to tracked files. */
  readonly dirty: boolean;
  /** The Draft's head is in the tree's history. */
  readonly contains: boolean;
  /** Commits of the tree that are not in the Draft's head. */
  readonly outside: ReadonlyArray<string>;
  /** Those of them no branch of the origin holds. */
  readonly unsaved: ReadonlyArray<string>;
}

export type TreeRead =
  | PoolTreeRead
  | { readonly kind: "pool"; readonly fetched: false; readonly detail: string }
  /** The Mate's own checkout on a dev service, which the engine never switches. */
  | { readonly kind: "classic"; readonly branch: string | null };

/**
 * What a pool tree's move onto the Draft's head did. A blobless clone moved onto contents it never
 * fetched deletes the files the head drops before Git finds the rest missing, so a move first
 * names what is missing and moves only once nothing is.
 */
export type TreeMove =
  | { readonly kind: "moved" }
  /** Git kept the tree as it stood: the person's files are in the way. */
  | { readonly kind: "kept" }
  /** Contents of the Draft's head the tree still lacks; it did not move. */
  | { readonly kind: "lacking"; readonly objects: ReadonlyArray<string> };

type PushRead =
  | { readonly kind: "pushed" }
  | { readonly kind: "not-fast-forward" }
  | { readonly kind: "refused"; readonly detail: string };

interface DraftReads {
  readonly start: {
    readonly draft: CrewRunDraftKey | undefined;
    /** The Mate's changes in HQ's current link state; `null` while the Mate is not linked. */
    readonly changes: ReadonlyArray<MateDraftChange> | null;
  };
  readonly place: {
    readonly draft: Pick<OpenDraft, "branch" | "head">;
    /** Landings of this Draft's own last run on the tree: a run goes on from them. */
    readonly landed: ReadonlyArray<string>;
    readonly read: TreeRead;
  };
  /** A pool tree the place step sent to the Draft's head, after its move. */
  readonly move: {
    readonly placed: { readonly kind: "fast-forwarded" | "reset" };
    readonly move: TreeMove;
  };
  readonly "hand-back": PushRead;
  /**
   * A builder's copy after its tree was brought to the Draft: where it stands against the tree's
   * head. A copy is the tree's worktree, so its task's later turns work on whatever it holds.
   */
  readonly follow: {
    readonly tip: string;
    readonly head: string;
    /** The copy's last landing: its own work there is in the tree already. */
    readonly lastLanding: string | null;
    readonly dirty: boolean;
    /** The tree's head is in the copy's history. */
    readonly contains: boolean;
    /** The copy's commits neither the tree's head nor a branch of the origin holds. */
    readonly own: ReadonlyArray<string>;
  };
}

export type StartDraftAnswer =
  | { readonly kind: "no-draft" }
  | { readonly kind: "start"; readonly draft: OpenDraft }
  | { readonly kind: "not-open" }
  | { readonly kind: "no-link-state" };

export type PlaceDraftAnswer =
  | { readonly kind: "already-there" | "fast-forwarded" | "reset" }
  | {
      readonly kind: "holds-work";
      readonly commits: ReadonlyArray<string>;
      readonly dirty: boolean;
      /** A builder's copy on the tree holds it, by handle; absent: the tree itself. */
      readonly copy?: string;
    }
  | { readonly kind: "fetch-refused"; readonly detail: string }
  | { readonly kind: "other-branch"; readonly branch: string | null };

export type HandBackAnswer =
  | { readonly kind: "pushed" }
  | { readonly kind: "draft-moved" }
  | { readonly kind: "push-refused"; readonly detail: string };

/**
 * A copy against its tree's new head: it stands there already (its own work on top), it holds
 * nothing of its own and goes there, or it holds work the head lacks and is named, never moved.
 */
export type FollowDraftAnswer =
  | { readonly kind: "already-there" | "reset" }
  | {
      readonly kind: "holds-work";
      readonly commits: ReadonlyArray<string>;
      readonly dirty: boolean;
    };

interface DraftAnswers {
  readonly start: StartDraftAnswer;
  readonly place: PlaceDraftAnswer;
  readonly move: PlaceDraftAnswer;
  readonly "hand-back": HandBackAnswer;
  readonly follow: FollowDraftAnswer;
}

/** The Draft's title as HQ names it now. */
export const draftTitle = (
  draft: { readonly repo: string; readonly number: number },
  changes: ReadonlyArray<MateDraftChange> | null,
): string =>
  changes?.find((change) => change.repo === draft.repo && change.number === draft.number)?.title ??
  `Draft #${draft.number}`;

const start = ({ draft, changes }: DraftReads["start"]): StartDraftAnswer => {
  if (draft === undefined) return { kind: "no-draft" };
  if (changes === null) return { kind: "no-link-state" };
  const open = changes.filter(
    (change) =>
      change.state === "open" &&
      change.number === draft.number &&
      (draft.repo === undefined || change.repo === draft.repo),
  );
  const [found] = open;
  if (open.length !== 1 || found === undefined) return { kind: "not-open" };
  if (found.head === null || found.branch === undefined) return { kind: "not-open" };
  return {
    kind: "start",
    draft: {
      repo: found.repo,
      number: found.number,
      branch: found.branch,
      head: found.head,
      title: draftTitle(found, changes),
    },
  };
};

const place = ({ draft, landed, read }: DraftReads["place"]): PlaceDraftAnswer => {
  if (read.kind === "classic") {
    return read.branch === draft.branch
      ? { kind: "already-there" }
      : { kind: "other-branch", branch: read.branch };
  }
  if (!read.fetched) return { kind: "fetch-refused", detail: read.detail };
  if (read.tree === draft.head) return { kind: "already-there" };
  const own = read.unsaved.every((commit) => landed.includes(commit));
  if (own && read.contains && read.unsaved.length > 0) return { kind: "already-there" };
  if (read.unsaved.length > 0 || read.dirty) {
    return { kind: "holds-work", commits: read.unsaved, dirty: read.dirty };
  }
  return { kind: read.outside.length === 0 ? "fast-forwarded" : "reset" };
};

// Only Git keeping the tree for files in its way is the person's work; the engine's own move short
// of the Draft's files is the Draft's code not reached.
const move = ({ placed, move }: DraftReads["move"]): PlaceDraftAnswer => {
  if (move.kind === "moved") return placed;
  if (move.kind === "kept") return { kind: "holds-work", commits: [], dirty: true };
  return { kind: "fetch-refused", detail: `${move.objects.length} of its files did not arrive.` };
};

const handBack = (read: DraftReads["hand-back"]): HandBackAnswer => {
  switch (read.kind) {
    case "pushed":
      return { kind: "pushed" };
    case "not-fast-forward":
      return { kind: "draft-moved" };
    case "refused":
      return { kind: "push-refused", detail: read.detail };
  }
};

// A copy resting at its last landing holds nothing of its own: that work is in the tree.
const follow = (read: DraftReads["follow"]): FollowDraftAnswer => {
  if (read.tip === read.head || read.contains) return { kind: "already-there" };
  const own = read.tip === read.lastLanding ? [] : read.own;
  if (own.length > 0 || read.dirty) {
    return { kind: "holds-work", commits: own, dirty: read.dirty };
  }
  return { kind: "reset" };
};

const DRAFT_STEPS: { readonly [S in keyof DraftReads]: (read: DraftReads[S]) => DraftAnswers[S] } =
  { start, place, move, "hand-back": handBack, follow };

/** What a run in a Draft may do at a step, over what the step read. */
export const decideDraft = <S extends keyof DraftReads>(
  step: S,
  read: DraftReads[S],
): DraftAnswers[S] => DRAFT_STEPS[step](read);

/** The person's words for a start the Draft refuses. */
export const startRefusalWords = (
  answer: Extract<StartDraftAnswer, { readonly kind: "not-open" | "no-link-state" }>,
): string =>
  answer.kind === "not-open"
    ? "That Draft is no longer open."
    : "This Mate can't read its open Drafts from HQ right now. Start again once it is connected.";

/** The row for a tree its Draft's code did not reach; `undefined` where it did. */
export const placeRefusalWords = (
  answer: PlaceDraftAnswer,
  facts: {
    readonly title: string;
    readonly host: string;
    readonly crewmate: string;
    /** The tasks a commit the tree holds was landed by. */
    readonly taskOf: (commit: string) => string | undefined;
  },
): string | undefined => {
  switch (answer.kind) {
    case "already-there":
    case "fast-forwarded":
    case "reset":
      return undefined;
    case "holds-work": {
      const work = new Set(
        answer.commits.map((commit) => facts.taskOf(commit) ?? `commit ${commit.slice(0, 7)}`),
      );
      if (answer.dirty) work.add("edits not committed");
      return `${facts.crewmate}'s copy still holds work that is in no Draft yet (${[...work].join(", ")}). Land or discard it, then start again.`;
    }
    case "fetch-refused":
      return `Couldn't get ${facts.title}'s code. ${answer.detail}`;
    case "other-branch":
      return `${facts.host} is on ${answer.branch ?? "no branch"}, not on ${facts.title}.`;
  }
};

/** The row for a head its Draft did not take; `undefined` where it did. */
export const handBackRefusalWords = (answer: HandBackAnswer, title: string): string | undefined => {
  switch (answer.kind) {
    case "pushed":
      return undefined;
    case "draft-moved":
      return `${title} changed while the crew worked, so the crew's work is not in it yet.`;
    case "push-refused":
      return `The crew's work is not in ${title} yet. ${answer.detail}`;
  }
};
