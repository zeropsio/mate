/**
 * A crew run in an open Draft of its Mate: the one decision over the run's start, a builder's tree
 * being brought to the Draft (or, for a run on main, a dev service's checked-out main to the
 * origin's), each copy on that tree following it, a head going back to it (the
 * verified head at finish, or each landing at once where builders' pool trees share the Draft), a
 * tree taking in a Draft that moved under such a landing, and the Mate's own copy of the Draft
 * following each head handed there. The engine's effects carry its answer out; the crew's rows and
 * refusals are its answer in words.
 *
 * Those words say what did not happen and what to do. Why Git or zcp refused (an answer's
 * `detail`) is never said to the person: it stays in the answer, the effect's record, for diagnosis.
 *
 * @module crew/crewDraft
 */
import { CREW_TASK_WORDS } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewRunDraftKey } from "@t3tools/contracts";
import { codeReposOf } from "@t3tools/shared/recipeRepo";

/**
 * What of an open change the crew reads, from HQ's answer for this Mate: its head in each
 * repository it touches.
 */
export interface MateDraftChange {
  readonly number: number;
  readonly repos: ReadonlyArray<{ readonly repo: string; readonly head: string | null }>;
  readonly title: string | null;
  readonly state: "open" | "merged" | "closed";
  readonly branch?: string | undefined;
}

/** A Draft a run may work in, as HQ answers it. */
export interface OpenDraft {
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
  /**
   * The Mate's own checkout on a dev service, which the engine switches only from a settled branch
   * to the run's branch, main or the Draft's, at a run's start (`CrewIntegration.treeBranch`).
   */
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

/** What a pool tree's merge of a Draft's new head over its landings did. */
export type TreeMerge =
  | { readonly kind: "merged"; readonly from: string; readonly head: string }
  /** The Draft's new head and the tree's landings change the same lines: the merge was undone. */
  | { readonly kind: "clashes"; readonly paths: ReadonlyArray<string> }
  /** Git kept the tree as it stood: files are in the way. */
  | { readonly kind: "kept" }
  /** Contents of the Draft's new head the tree still lacks; it did not merge. */
  | { readonly kind: "lacking"; readonly objects: ReadonlyArray<string> };

type PushRead =
  | { readonly kind: "pushed" }
  | { readonly kind: "not-fast-forward" }
  | { readonly kind: "refused"; readonly detail: string };

interface DraftReads {
  readonly start: {
    readonly draft: CrewRunDraftKey | undefined;
    /** The Mate's changes as HQ answered at the press; `null` while HQ does not answer. */
    readonly changes: ReadonlyArray<MateDraftChange> | null;
  };
  readonly place: {
    readonly draft: Pick<OpenDraft, "branch" | "head">;
    /** Landings of this Draft's own last run on the tree: a run goes on from them. */
    readonly landed: ReadonlyArray<string>;
    readonly read: TreeRead;
  };
  /**
   * A dev service's checked-out main at a run's start on main, after its fetch, read against the
   * origin's main.
   */
  readonly main: {
    readonly head: string;
    readonly read: Exclude<TreeRead, { readonly kind: "classic" }>;
  };
  /** A pool tree the place step sent to the Draft's head, after its move. */
  readonly move: {
    readonly placed: { readonly kind: "fast-forwarded" | "reset" };
    readonly move: TreeMove;
  };
  readonly "hand-back": PushRead;
  /**
   * A pool tree whose landing its Draft refused as moved, after fetching the Draft's branch, read
   * against the branch's new head; `landed`: the run's landings on the tree the Draft lacks.
   */
  readonly "catch-up": {
    readonly read: Exclude<TreeRead, { readonly kind: "classic" }>;
    readonly landed: ReadonlyArray<string>;
  };
  /** That tree after it merged the Draft's new head. */
  readonly merge: TreeMerge;
  /**
   * The Mate's own copy of a run's Draft, its lease of the Draft's branch, after its fetch, read
   * against the head the crew just handed the Draft.
   */
  readonly copy: Exclude<TreeRead, { readonly kind: "classic" }>;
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
  /** A crew's trees are one repository's: a Draft with code in several is none it starts in. */
  | { readonly kind: "several-repos" }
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
  /** Its code did not arrive; `detail`, why, for diagnosis only. */
  | { readonly kind: "fetch-refused"; readonly detail: string }
  | { readonly kind: "other-branch"; readonly branch: string | null };

export type HandBackAnswer =
  | { readonly kind: "pushed" }
  /** The Draft moved past it; `follow`, why its tree could not take the Draft's new head in. */
  | { readonly kind: "draft-moved"; readonly follow?: FollowRefusal }
  /** The Draft did not take it; `detail`, why, for diagnosis only. */
  | { readonly kind: "push-refused"; readonly detail: string };

/**
 * A tree that took in its Draft's new head stands at `head`, moved from `from` (the same where it
 * held it already), and `head` goes to the Draft as a fast-forward; one that could not names why
 * and is left as it stood.
 */
export type CatchUpAnswer =
  | { readonly kind: "caught-up"; readonly from: string; readonly head: string }
  | { readonly kind: "clashes"; readonly paths: ReadonlyArray<string> }
  | Extract<PlaceDraftAnswer, { readonly kind: "holds-work" | "fetch-refused" }>;

/** A landing's tree that could not take in its Draft's new head (`followRefusalWords`). */
export type FollowRefusal = Exclude<CatchUpAnswer, { readonly kind: "caught-up" }>;

/**
 * A head handed to its Draft, where a landing's Draft that moved is followed once: `followed`, its
 * tree took in the Draft's new head and that head went to the Draft; otherwise as it was handed,
 * a Draft that moved naming why its tree could not follow it.
 */
export type TreeHandBackAnswer =
  | HandBackAnswer
  | { readonly kind: "followed"; readonly head: string };

/**
 * A copy against its tree's new head: it stands there already (its own work on top), it holds
 * nothing of its own and goes there, or it holds work the head lacks and is named, never moved.
 */
type FollowDraftAnswer =
  | { readonly kind: "already-there" | "reset" }
  | {
      readonly kind: "holds-work";
      readonly commits: ReadonlyArray<string>;
      readonly dirty: boolean;
    };

interface DraftAnswers {
  readonly start: StartDraftAnswer;
  readonly place: PlaceDraftAnswer;
  readonly main: PlaceDraftAnswer;
  readonly move: PlaceDraftAnswer;
  readonly "hand-back": HandBackAnswer;
  readonly "catch-up": CatchUpAnswer | { readonly kind: "merge" };
  readonly merge: CatchUpAnswer;
  readonly follow: FollowDraftAnswer;
  readonly copy: PlaceDraftAnswer;
}

/** The Draft's title as HQ names it now. */
export const draftTitle = (
  draft: { readonly number: number },
  changes: ReadonlyArray<MateDraftChange> | null,
): string =>
  changes?.find((change) => change.number === draft.number)?.title ?? `Draft #${draft.number}`;

const start = ({ draft, changes }: DraftReads["start"]): StartDraftAnswer => {
  if (draft === undefined) return { kind: "no-draft" };
  if (changes === null) return { kind: "no-link-state" };
  const open = changes.filter(
    (change) => change.state === "open" && change.number === draft.number,
  );
  const [found] = open;
  if (open.length !== 1 || found === undefined) return { kind: "not-open" };
  const held = codeReposOf(found.repos.filter(({ head }) => head !== null));
  if (held.length > 1) return { kind: "several-repos" };
  const head = held[0]?.head ?? null;
  if (head === null || found.branch === undefined) return { kind: "not-open" };
  return {
    kind: "start",
    draft: {
      number: found.number,
      branch: found.branch,
      head,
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

// A dev service's main holding commits no branch of the origin has holds work still to ship, never
// dropped; commits a branch holds (the last run's work, pushed to its branch of its own) leave it.
// Its edits are the person's: the move keeps them, or Git names them in its way (`move`).
const main = ({ head, read }: DraftReads["main"]): PlaceDraftAnswer => {
  if (!read.fetched) return { kind: "fetch-refused", detail: read.detail };
  if (read.tree === head) return { kind: "already-there" };
  if (read.unsaved.length > 0) {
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

// A tree that holds the new head already goes as it stands (run again after its merge, it is
// there); one holding anything but the run's landings the Draft lacks is never merged.
const catchUp = ({ read, landed }: DraftReads["catch-up"]): DraftAnswers["catch-up"] => {
  if (!read.fetched) return { kind: "fetch-refused", detail: read.detail };
  if (read.contains) return { kind: "caught-up", from: read.tree, head: read.tree };
  const others = read.unsaved.filter((commit) => !landed.includes(commit));
  if (others.length > 0 || read.dirty) {
    return { kind: "holds-work", commits: others, dirty: read.dirty };
  }
  return { kind: "merge" };
};

const merge = (merged: TreeMerge): CatchUpAnswer => {
  switch (merged.kind) {
    case "merged":
      return { kind: "caught-up", from: merged.from, head: merged.head };
    case "clashes":
      return { kind: "clashes", paths: merged.paths };
    case "kept":
      return { kind: "holds-work", commits: [], dirty: true };
    case "lacking":
      return {
        kind: "fetch-refused",
        detail: `${merged.objects.length} of its files did not arrive.`,
      };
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

// The Mate's copy is the Mate's own: it only fast-forwards, a clean tree, to a head that holds it.
// Never reset: a copy a later landing already moved past this head stays where it is.
const copy = (read: DraftReads["copy"]): PlaceDraftAnswer => {
  if (!read.fetched) return { kind: "fetch-refused", detail: read.detail };
  if (read.contains) return { kind: "already-there" };
  if (read.dirty || read.outside.length > 0) {
    return { kind: "holds-work", commits: read.outside, dirty: read.dirty };
  }
  return { kind: "fast-forwarded" };
};

const DRAFT_STEPS: { readonly [S in keyof DraftReads]: (read: DraftReads[S]) => DraftAnswers[S] } =
  { start, place, main, move, "hand-back": handBack, "catch-up": catchUp, merge, follow, copy };

/** What a run in a Draft may do at a step, over what the step read. */
export const decideDraft = <S extends keyof DraftReads>(
  step: S,
  read: DraftReads[S],
): DraftAnswers[S] => DRAFT_STEPS[step](read);

/** The person's words for a start the Draft refuses. */
export const startRefusalWords = (answer: StartRefusal): string =>
  answer.kind === "not-open"
    ? "That Draft is no longer open."
    : answer.kind === "several-repos"
      ? CREW_TASK_WORDS.draftAcrossRepos
      : "This Mate can't read its open Drafts right now. Start again once it is connected.";

/** What of the Draft a start was refused over, for a surface that says it in its own words. */
export const startRefusalAbout = (answer: StartRefusal) =>
  answer.kind === "not-open"
    ? "draft-closed"
    : answer.kind === "several-repos"
      ? "draft-repositories"
      : "drafts-unread";

/** The start answers that refuse a run. */
export type StartRefusal = Extract<
  StartDraftAnswer,
  { readonly kind: "not-open" | "several-repos" | "no-link-state" }
>;
export const isStartRefusal = (answer: StartDraftAnswer): answer is StartRefusal =>
  answer.kind === "not-open" || answer.kind === "several-repos" || answer.kind === "no-link-state";

/** What a refusal in Git's or zcp's own words means for the person, after its row's opening words. */
const TRY_AGAIN = "Nothing was lost: try again in a moment.";

/** The row for a tree its Draft's code did not reach; `undefined` where it did. */
export const placeRefusalWords = (
  answer: PlaceDraftAnswer,
  facts: {
    readonly title: string;
    readonly host: string;
    readonly crewmate: string;
    /** The tasks a commit the tree holds was landed by. */
    readonly taskOf: (commit: string) => string | undefined;
    /** A start on main: the crew's own landings the tree holds are work still to ship. */
    readonly onMain?: boolean;
    /** The tree is a dev service's checked-out main, not a crewmate's copy. */
    readonly devService?: boolean;
  },
): string | undefined => {
  switch (answer.kind) {
    case "already-there":
    case "fast-forwarded":
    case "reset":
      return undefined;
    case "holds-work": {
      const landed = [...new Set(answer.commits.flatMap((commit) => facts.taskOf(commit) ?? []))];
      // Nothing of it is dropped: it goes into a Draft from the conversation, as a run's report says.
      if (facts.onMain === true && landed.length > 0) {
        return `The crew's last work isn't in a Draft yet (${landed.join(", ")}). Ask your Mate to ship it, then start again.`;
      }
      const work = heldWorkWords(answer, facts.taskOf);
      if (facts.devService === true && answer.copy === undefined) {
        return `${facts.host}'s main holds work that is in no Draft yet (${work}). Ask your Mate to ship it, then start again.`;
      }
      // Only the Mate can land or discard a crewmate's copy: the person asks it.
      return `${facts.crewmate}'s copy still holds work that is in no Draft yet (${work}). Ask your Mate to land or discard it, then start again.`;
    }
    case "fetch-refused":
      return `Couldn't get ${facts.title}'s code. ${TRY_AGAIN}`;
    case "other-branch":
      // The crew switches only a settled checkout: the Mate moves or ships what holds it.
      return `${facts.host} is on ${answer.branch ?? "no branch"}, not on ${facts.title}. Ask your Mate to switch it to ${facts.title}, then start again.`;
  }
};

/** The work a tree or copy holds that no Draft has: the tasks that landed it, else its commits, and its edits. */
export const heldWorkWords = (
  answer: Extract<PlaceDraftAnswer, { readonly kind: "holds-work" }>,
  taskOf: (commit: string) => string | undefined,
): string => {
  const work = new Set(
    answer.commits.map((commit) => taskOf(commit) ?? `commit ${commit.slice(0, 7)}`),
  );
  if (answer.dirty) work.add("edits not committed");
  return [...work].join(", ");
};

/**
 * What a start waiting on a crewmate's copy says to the person (`StartingRun.held`): the Mate, not
 * the person, lands or discards that work, and the start goes on once it has.
 */
export const startHeldWords = (crewmate: string, work: string): string =>
  `Waits for your Mate to land or discard ${crewmate}'s work (${work}).`;

/** The row for a head its Draft did not take; `undefined` where it did. */
export const handBackRefusalWords = (answer: HandBackAnswer, title: string): string | undefined => {
  switch (answer.kind) {
    case "pushed":
      return undefined;
    case "draft-moved":
      return answer.follow === undefined
        ? `${title.charAt(0).toUpperCase()}${title.slice(1)} changed while the crew worked, so the crew's work is not in it yet.`
        : `The crew's work is not in ${title} yet. ${followRefusalWords(answer.follow)}`;
    case "push-refused":
      return `The crew's work is not in ${title} yet. ${TRY_AGAIN}`;
  }
};

/**
 * The row for a finishing run's work in no Draft its branch of its own did not take; `undefined`
 * once it did. A branch that refuses a fast-forward holds work of another's under that name.
 */
export const shipRefusalWords = (answer: HandBackAnswer, branch: string): string | undefined => {
  switch (answer.kind) {
    case "pushed":
      return undefined;
    case "draft-moved":
      return answer.follow === undefined
        ? `The crew's work couldn't be saved for its Draft: other work already has the name ${branch}.`
        : `The crew's work couldn't be saved for its Draft. ${followRefusalWords(answer.follow)}`;
    case "push-refused":
      return `The crew's work couldn't be saved for its Draft. ${TRY_AGAIN}`;
  }
};

/**
 * The Mate's own copy of a run's Draft after the crew brought it to the head it handed the Draft:
 * where it stands, and why its dev servers did not restart after it moved, for diagnosis only
 * (absent when they did, or it did not move).
 */
export interface MateCopyFollow {
  readonly alias: string;
  readonly copy: PlaceDraftAnswer;
  readonly devServers?: string;
}

/** The row for the Mate's copy that does not show its Draft's newest code; `undefined` where it does. */
export const mateCopyWords = (follow: MateCopyFollow, title: string): string | undefined => {
  const behind = `${title}'s address still shows older code: the Mate's copy on ${follow.alias}`;
  switch (follow.copy.kind) {
    case "already-there":
    case "fast-forwarded":
    case "reset":
      return follow.devServers === undefined
        ? undefined
        : `The Mate's copy on ${follow.alias} holds ${title}'s newest code, but its dev server did not restart.`;
    case "holds-work": {
      const work = follow.copy.commits.map((commit) => `commit ${commit.slice(0, 7)}`);
      if (follow.copy.dirty) work.push("edits not committed");
      return `${behind} holds work the Draft lacks (${work.join(", ")}), so it was left as it is.`;
    }
    case "fetch-refused":
      return `${behind} couldn't get it.`;
    case "other-branch":
      return `${behind} is on ${follow.copy.branch ?? "no branch"}.`;
  }
};

/** Why a landing's tree could not take in its Draft's new head, after the row's opening words. */
const followRefusalWords = (answer: FollowRefusal): string => {
  switch (answer.kind) {
    case "clashes":
      return `It changed meanwhile, and the work clashes with it${answer.paths.length === 0 ? "" : ` in ${answer.paths.join(", ")}`}.`;
    case "holds-work": {
      const work = answer.commits.map((commit) => `commit ${commit.slice(0, 7)}`);
      if (answer.dirty) work.push("edits not committed");
      return `It changed meanwhile, and the tree holds other work in no Draft (${work.join(", ")}).`;
    }
    case "fetch-refused":
      return `It changed meanwhile, and its newest code did not arrive. ${TRY_AGAIN}`;
  }
};
