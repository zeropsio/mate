/**
 * Where an application's code runs, said as one block wherever it is shown (the project page, the
 * Mate's menu): main as GitHub or HQ keeps it, each Mate's merged app, then each Draft Preview and
 * the main it was built on. Only facts HQ and the Mate hold: main's head and what moved it
 * (`repos[].main`), the merges HQ recorded (`mainMergesOf`) and each preview build's `main`.
 * Stage and Production keep their own rows (`PlaceLine`). A row that runs somewhere carries its
 * address (`whereAddress`); one with none says why, and what gives it one.
 *
 * @module zerops/whereItRuns
 */
import type { HqMainMovedBy, RepoListEntry } from "@t3tools/shared/hqChanges";
import { mainMergesOf, type MergedChange } from "@t3tools/shared/hqChanges";
import { agoWords } from "@t3tools/shared/timeWords";

import { shortCommit } from "./release.ts";

/** One row of the block: what it is, then its facts, each a short phrase. */
export interface WhereRow {
  readonly key: string;
  readonly kind: "main" | "merged" | "draft";
  readonly title: string;
  readonly words: ReadonlyArray<string>;
  /** When main last moved and by what, said after its words in the reader's time (`whereRowWords`). */
  readonly moved?: { readonly at: string; readonly by: string | undefined };
  /** Where it answers: its front door's address, opened from the row's end. */
  readonly address?: WhereAddress | undefined;
  /** A Draft Preview's change, whose card's links give its address (`changeCardLinksOf`). */
  readonly change?: { readonly mateProjectId: string; readonly number: number } | undefined;
}

/** An address a row opens. */
export interface WhereAddress {
  readonly url: string;
  readonly host: string;
}

/**
 * The address a row opens: its first part that answers, in the order its tiles give (the front
 * door first); none while no part has one.
 */
export function whereAddress(
  parts: ReadonlyArray<{ readonly address?: WhereAddress | undefined }> | undefined,
): WhereAddress | undefined {
  const address = parts?.find((part) => part.address !== undefined)?.address;
  return address === undefined ? undefined : { url: address.url, host: address.host };
}

export const WHERE_IT_RUNS_WORDS = {
  section: "Where it runs",
  /** Main's row: on GitHub where a repository is kept there, else HQ's own. */
  main: (onGithub: boolean, repo: string | undefined) =>
    `${onGithub ? "GitHub main" : "Main"}${repo === undefined ? "" : ` · ${repo}`}`,
  /** The GitHub branch main follows. */
  follows: (branch: string) => `follows ${branch}`,
  unborn: "No commit yet: the first merge puts one here",
  moved: (ago: string | undefined, by: string | undefined) =>
    [ago === undefined ? "moved" : `moved ${ago}`, ...(by === undefined ? [] : [by])].join(" "),
  movedBy: {
    change: (number: number) => `by #${String(number)}`,
    github: "by a push on GitHub",
    push: "by a push",
  },
  draft: (number: number) => `Draft #${String(number)} preview`,
  builtOn: (building: boolean, commits: string) =>
    `${building ? "building on" : "built on"} main ${commits}`,
  behind: (count: number) => (count === 0 ? "on main's head" : `${String(count)} behind`),
  /** A row with no address yet: why, and what gives it one. */
  noAddress: {
    building: "its address comes once the build passes",
    failed: "no address: its build failed, a Rebuild gives it one",
    runs: "no address: no part answers on the web, ask its Mate to open one",
  },
} as const;

type Repo = Pick<RepoListEntry, "name" | "role" | "mainHead" | "mirror" | "main">;

/**
 * Main's row for each of the application's code repositories: its branch, head and when and by what
 * it last moved; unborn, that nothing is there yet. From an HQ without `main`, the head alone.
 */
export function mainRows(repos: ReadonlyArray<Repo> | undefined): WhereRow[] {
  const code = (repos ?? []).filter(({ role }) => role === "project");
  return code.map((repo) => {
    const onGithub = repo.mirror != null;
    const branch = repo.main?.branch ?? repo.mirror?.branch;
    const head = repo.main === undefined ? repo.mainHead : repo.main.head;
    const title = WHERE_IT_RUNS_WORDS.main(onGithub, code.length > 1 ? repo.name : undefined);
    const branchWords =
      branch === undefined || branch === "" ? [] : [WHERE_IT_RUNS_WORDS.follows(branch)];
    if (head === null)
      return {
        key: `main:${repo.name}`,
        kind: "main",
        title,
        words: [...branchWords, WHERE_IT_RUNS_WORDS.unborn],
      };
    return {
      key: `main:${repo.name}`,
      kind: "main",
      title,
      words: [...branchWords, shortCommit(head)],
      ...(repo.main === undefined || repo.main.movedAt === null
        ? {}
        : { moved: { at: repo.main.movedAt, by: movedByWords(repo.main.movedBy) } }),
    };
  });
}

/** What moved main, as HQ names it; none where HQ does not say. */
function movedByWords(by: HqMainMovedBy | null): string | undefined {
  if (by === null) return undefined;
  if (by.kind === "change") return WHERE_IT_RUNS_WORDS.movedBy.change(by.number);
  return by.kind === "github"
    ? WHERE_IT_RUNS_WORDS.movedBy.github
    : WHERE_IT_RUNS_WORDS.movedBy.push;
}

/** A row's words as the reader sees them now: when main moved after its own facts. */
export function whereRowWords(row: WhereRow, now: number): ReadonlyArray<string> {
  return row.moved === undefined
    ? row.words
    : [
        ...row.words,
        WHERE_IT_RUNS_WORDS.moved(agoWords(row.moved.at, now, { style: "sentence" }), row.moved.by),
      ];
}

/**
 * How many recorded merges main holds past `base`: none where `base` is main's head, counted
 * only where HQ's merges name both `base` and main's head (a push of its own is no merge to count).
 */
export function mergesPast(
  changes: ReadonlyArray<MergedChange> | undefined,
  repo: string,
  base: string,
  head: string | null,
): number | undefined {
  if (head === base) return 0;
  const merges = mainMergesOf(changes, repo);
  const from = merges.findIndex(({ sha }) => sha === base);
  if (from === -1 || merges.at(-1)?.sha !== head) return undefined;
  return merges.length - 1 - from;
}

interface DraftChange extends MergedChange {
  readonly mateProjectId: string;
  readonly previewBuild?:
    | {
        readonly state: string;
        readonly repos: ReadonlyArray<{
          readonly repo: string;
          readonly main?: string | undefined;
        }>;
      }
    | undefined;
}

/**
 * Each open Draft (`open`, by number, as HQ's open changes list them) whose Preview runs or builds:
 * the main it was built on and how far main has moved since. A Mate's menu keeps its own Mate's
 * (`mateProjectId`).
 */
export function draftRows(
  changes: ReadonlyArray<DraftChange> | undefined,
  open: ReadonlySet<number>,
  repos: ReadonlyArray<Repo> | undefined,
  mateProjectId?: string,
): WhereRow[] {
  const headOf = (name: string) => {
    const repo = repos?.find((entry) => entry.name === name);
    return repo === undefined ? null : repo.main === undefined ? repo.mainHead : repo.main.head;
  };
  return (changes ?? [])
    .filter(
      (change) =>
        open.has(change.number) &&
        (mateProjectId === undefined || change.mateProjectId === mateProjectId) &&
        ["passed", "building", "queued"].includes(change.previewBuild?.state ?? ""),
    )
    .sort((left, right) => left.number - right.number)
    .flatMap((change) => {
      const built = (change.previewBuild?.repos ?? []).flatMap(({ repo, main }) =>
        main === undefined ? [] : [{ repo, main }],
      );
      if (built.length === 0) return [];
      const many = built.length > 1;
      const commits = built
        .map(({ repo, main }) => (many ? `${repo} ${shortCommit(main)}` : shortCommit(main)))
        .join(", ");
      const counts = built.map(({ repo, main }) => mergesPast(changes, repo, main, headOf(repo)));
      const behind = counts.some((count) => count === undefined)
        ? undefined
        : counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
      return [
        {
          key: `draft:${String(change.number)}`,
          kind: "draft" as const,
          title: WHERE_IT_RUNS_WORDS.draft(change.number),
          change: { mateProjectId: change.mateProjectId, number: change.number },
          words: [
            WHERE_IT_RUNS_WORDS.builtOn(change.previewBuild?.state !== "passed", commits),
            ...(behind === undefined ? [] : [WHERE_IT_RUNS_WORDS.behind(behind)]),
          ],
        },
      ];
    });
}

/**
 * A Draft Preview's row with where it answers, as its card's links give it (`changeCardLinksOf`):
 * its front door's address, else why it has none and what gives it one; the row as it is while
 * its links are unread.
 */
export function withDraftAddress(
  row: WhereRow,
  links:
    | { readonly kind: "none" }
    | {
        readonly kind: "copy" | "building" | "failed";
        readonly parts: ReadonlyArray<{ readonly address?: WhereAddress | undefined }>;
      }
    | undefined,
): WhereRow {
  if (links === undefined) return row;
  const address = links.kind === "none" ? undefined : whereAddress(links.parts);
  if (address !== undefined) return { ...row, address };
  const why =
    links.kind === "building"
      ? WHERE_IT_RUNS_WORDS.noAddress.building
      : links.kind === "failed"
        ? WHERE_IT_RUNS_WORDS.noAddress.failed
        : WHERE_IT_RUNS_WORDS.noAddress.runs;
  return { ...row, words: [...row.words, why] };
}
