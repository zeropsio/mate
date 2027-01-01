/**
 * A project's repositories, each in one line: where its code goes and whether it moves, or why it
 * stopped, with its tone and its fix; problems first, and a line every repository shares said once
 * for the list. The Overview's Code card and the Code tab read it, so a repository's standing has
 * one wording.
 *
 * @module data/projections/project/repositoryLines
 */
import {
  repoState,
  FIX_WORDS,
  type RepoFix,
  type RepoState,
  type RepoStateApps,
} from "../../../zerops/repoState.ts";
import type { RepositoryReading } from "./index.ts";

/** A repository's mark: its sync stopped (`danger`), paused or about to stop (`warning`). */
export type RepositoryTone = "warning" | "danger";

/** A repository's state as its line says it: its mark, where it goes, and its words. */
export interface RepositoryLineParts {
  readonly tone: RepositoryTone | undefined;
  /** Where its code goes, by name; none while it goes nowhere. */
  readonly destination: string | undefined;
  /** The destination's own page (GitHub's repository page); none while it goes nowhere. */
  readonly destinationHref: string | undefined;
  /** It goes somewhere and stopped going there. */
  readonly outOfSync: boolean;
  readonly text: string;
  readonly connection?: RepoState["connection"];
}

/** A repository's one fix, its words, and whether the reader may press it (HQ's remotes offer). */
export interface RepositoryFix {
  readonly kind: Exclude<RepoFix, null>;
  readonly label: string;
  readonly offered: boolean;
}

export interface RepositoryLine extends RepositoryLineParts {
  readonly name: string;
  /** The whole line, as one sentence: what a list's row says under the repository's name. */
  readonly line: string;
  readonly fix: RepositoryFix | undefined;
}

export interface RepositoryLinesRead {
  /** `reading` until HQ listed the project's repositories. */
  readonly read: "reading" | "known";
  /** Those whose sync stopped or paused first, then the rest, each in HQ's order. */
  readonly lines: ReadonlyArray<RepositoryLine>;
  /** The line every repository says, said once above them, where there are several. */
  readonly together: string | undefined;
}

/** A repository's state in a line's parts: Code's row and the Overview's card say the same. */
export function repositoryLineOf(state: RepoState): RepositoryLineParts {
  const destination = state.destination?.label;
  const destinationHref = state.destination?.href;
  const tone = state.tone === "warn" ? "warning" : state.tone === "bad" ? "danger" : undefined;
  return {
    tone,
    destination,
    destinationHref,
    outOfSync: tone !== undefined && destination !== undefined,
    connection: state.connection,
    text:
      state.connection !== undefined
        ? state.line
        : state.tone === "ok"
          ? (state.syncDetail ?? "In sync")
          : state.tone === "quiet" && destination === undefined
            ? "Kept in Mate"
            : state.line,
  };
}

/** The parts as one sentence. */
function sentence({ destination, outOfSync, text, connection }: RepositoryLineParts): string {
  if (connection !== undefined) return connection.withDestination;
  if (destination === undefined) return text;
  return outOfSync ? `Out of sync with ${destination} · ${text}` : `${destination} · ${text}`;
}

/** What every line says, once, where there are several and all say the same. */
export function repositoriesTogether(
  lines: ReadonlyArray<{ readonly line: string; readonly tone?: string | undefined }>,
): string | undefined {
  const [first] = lines;
  return first !== undefined &&
    lines.length > 1 &&
    lines.every((each) => each.line === first.line && each.tone === first.tone)
    ? `All ${first.line.charAt(0).toLowerCase()}${first.line.slice(1)}`
    : undefined;
}

/**
 * Each repository's line over HQ's list: `undefined` repositories are still read. `apps` `null`:
 * the organization's GitHub apps are not read, so a stop is said without naming why.
 */
export function repositoryLinesOf(
  repos: ReadonlyArray<RepositoryReading> | undefined,
  context: {
    readonly now: number;
    readonly apps: RepoStateApps | null;
    readonly orgName: string | undefined;
    /** HQ offers the reader to change the project's remotes. */
    readonly offered: boolean;
  },
): RepositoryLinesRead {
  if (repos === undefined) return { read: "reading", lines: [], together: undefined };
  const lines = repos
    .map((repo): RepositoryLine => {
      const state = repoState(repo, context);
      const parts = repositoryLineOf(state);
      return {
        ...parts,
        name: repo.name,
        line: sentence(parts),
        fix:
          state.fix === null
            ? undefined
            : {
                kind: state.fix,
                label: FIX_WORDS[state.fix],
                offered: state.offers !== undefined || context.offered,
              },
      };
    })
    .sort((left, right) => Number(right.tone !== undefined) - Number(left.tone !== undefined));
  return {
    read: "known",
    lines,
    together: lines.some((line) => line.connection !== undefined)
      ? undefined
      : repositoriesTogether(lines),
  };
}
