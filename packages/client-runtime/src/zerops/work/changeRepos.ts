/**
 * Which repository of a change a word, a press or a read is about. HQ names it: each side of a
 * change's standing carries the repositories it speaks of, and each repository whether the change
 * lands there. A change of several repositories says them; one of a single repository never does.
 */
import { repoListWords } from "../mergeRefusal.ts";
import { changeRepoWords } from "../projectFlow.ts";

/** A side of a change's standing, as far as it names repositories. */
interface NamingSide {
  readonly kind?: string | undefined;
  /** Every repository it is about, in the change's merge order. */
  readonly repos?: ReadonlyArray<string> | undefined;
  /** The one an HQ without `repos` names. */
  readonly repo?: string | undefined;
}

type Touched = ReadonlyArray<{ readonly repo: string }>;

/** The repositories HQ says a side of the standing is about, in merge order; none where it names none. */
export const sideRepos = (side: NamingSide | null | undefined): ReadonlyArray<string> =>
  side?.repos ?? (side?.repo === undefined ? [] : [side.repo]);

/** Repositories as a person reads them: "api and web"; undefined for none. */
export const reposRead = (repos: ReadonlyArray<string>): string | undefined =>
  repos.length === 0 ? undefined : repoListWords(repos.map(changeRepoWords));

/** The same, where the change touches several: with one there is nothing to tell apart. */
export const reposToldApart = (
  repos: ReadonlyArray<string>,
  touched: Touched | undefined,
): string | undefined => ((touched?.length ?? 0) > 1 ? reposRead(repos) : undefined);

/** What a repository of a change says of the change's work there. */
interface Reviewed {
  readonly repo: string;
  readonly head?: string | null | undefined;
  /** Navigation's word for a head, which it does not carry whole. */
  readonly hasHead?: boolean | undefined;
  readonly landing?: string | undefined;
}

const holdsWork = ({ head, hasHead, landing }: Reviewed): boolean =>
  (hasHead ?? head != null) || landing === "landed";

/**
 * The repository a change's review opens in where nobody chose one: the first it lands or landed
 * something in, else the first that holds its work, else its first. One already open stays in the
 * repository it opened in (`opened`) while that holds work and HQ does not say it lands nothing.
 */
export const reviewedRepo = (repos: ReadonlyArray<Reviewed>, opened?: string): string | undefined =>
  (
    repos.find(
      (entry) => entry.repo === opened && entry.landing !== "nothing" && holdsWork(entry),
    ) ??
    repos.find(({ landing }) => landing === "lands" || landing === "landed") ??
    repos.find((entry) => entry.repo === opened && holdsWork(entry)) ??
    repos.find(holdsWork) ??
    repos.at(0)
  )?.repo;

/**
 * How a read of a change's review names the repository meant: HQ answers a read that names none with
 * the change's first, so none where that is the one.
 */
export const reviewAsk = (
  repos: ReadonlyArray<{ readonly repo: string }>,
  reviewed: string | undefined,
): string | undefined => (reviewed === repos.at(0)?.repo ? undefined : reviewed);

/**
 * The review drawn, with the repository it is of: a move to another repository keeps the one read
 * last while the other is read, and, where HQ does not answer it, says so over it. So no read ever
 * takes away what a person writes over a review; only a change they may no longer see does.
 */
export const reviewDrawn = <Read extends { readonly kind: string }>(
  answered: { readonly read: Read; readonly repo: string | undefined },
  last: { readonly read: Read; readonly repo: string | undefined } | undefined,
): { readonly read: Read; readonly repo: string | undefined } => {
  if (last === undefined || last.repo === answered.repo) return answered;
  if (answered.read.kind === "reading") return last;
  if (answered.read.kind === "unavailable")
    return { repo: last.repo, read: { ...last.read, unavailable: true } };
  return answered;
};

/**
 * The repositories of a change there is something to read in, in its own order: where its work is or landed. A
 * repository it was only opened in is not one.
 */
export const readableRepos = (
  repos: ReadonlyArray<{
    readonly repo: string;
    readonly head?: string | null | undefined;
    readonly landedHead?: string | null | undefined;
  }>,
): ReadonlyArray<string> =>
  repos.flatMap(({ repo, head, landedHead }) => (head == null && landedHead == null ? [] : [repo]));
