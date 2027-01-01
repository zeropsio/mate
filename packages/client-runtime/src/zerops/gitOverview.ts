/**
 * The Git page's overview — every application this person may read the changes of, its
 * repositories and the changes open on each (SPEC §5.3, main's footer *Git*, D26).
 *
 * Not a project's flow: that is `projectFlow.ts`, one application at a time. This is the
 * account-wide answer to "what is open, anywhere I can see", from what HQ says: each
 * application's repositories and the changes open in them, down its stream.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module gitOverview
 */

import { byNewest, type FlowPullRequest } from "./projectFlow.ts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { changeWorkKey } from "@t3tools/shared/hqWork";
import { changeUsesClock } from "./changeWords.ts";
import { unnamedStandingReader } from "./standingReader.ts";
import { flowStandingLine, markedLine, type ChangeStandingLine } from "./mateNextStep.ts";
import { codeStandingLine, type CodeStanding } from "./codeStanding.ts";

export interface GitRepositoryFacts extends Pick<
  RepoListEntry,
  "follows" | "updatedAt" | "usedBytes" | "connection"
> {
  readonly remote?: { readonly url: string; readonly expiresAt?: string | null } | null;
}

/** An open change on a repository's row: the flow's own, and its number with its Mate's name. */
export interface GitOverviewChange {
  readonly pull: FlowPullRequest;
  /** `#4 · Vera`; `#4` where the Mate cannot be named. */
  readonly line: string;
  /** Its line from HQ's record; a surface says it as its card stands it (`markedLine`). */
  readonly standing: ChangeStandingLine | undefined;
}

export interface GitOverviewRepository {
  readonly name: string;
  readonly facts?: GitRepositoryFacts | undefined;
  readonly changes: ReadonlyArray<GitOverviewChange>;
  readonly coverage: "complete" | "unread" | "failed";
  /** Included in Open changes: unknown coverage is not a quiet repository. */
  readonly open: boolean;
}

export interface GitOverviewApp {
  readonly appId: string;
  readonly name: string;
  readonly repositories: ReadonlyArray<GitOverviewRepository>;
}

function byName(left: string, right: string): number {
  return left.localeCompare(right, "en");
}

/**
 * Applications, their repositories and the changes open on each — every level in name order, the
 * changes newest first. A change whose repository the list did not carry still gets a row under
 * its application: HQ's stream said it as the person, so they may see it, and a page that
 * dropped it would be quieter than HQ.
 */
export function gitOverview(input: {
  readonly apps: ReadonlyArray<{
    readonly appId: string;
    readonly name: string;
    /** Its repositories, as HQ listed them. */
    readonly repositories: ReadonlyArray<{ readonly name: string } & GitRepositoryFacts>;
    /** Its open changes, as HQ's stream says them. */
    readonly changes: ReadonlyArray<FlowPullRequest>;
    readonly coverage?: "complete" | "unread" | "failed";
  }>;
  /** A Mate's name by its project. */
  readonly mateName: (projectId: string) => string | undefined;
}): ReadonlyArray<GitOverviewApp> {
  return [...input.apps]
    .sort((left, right) => byName(left.name, right.name))
    .map((app) => {
      const repositories = new Map<string, Array<GitOverviewChange>>(
        app.repositories.map((repository) => [repository.name, []]),
      );
      const facts = new Map(
        app.repositories.map(({ name, remote, follows, updatedAt, usedBytes, connection }) => [
          name,
          {
            ...(remote === undefined ? {} : { remote }),
            ...(connection === undefined ? {} : { connection }),
            ...(follows === undefined ? {} : { follows }),
            ...(usedBytes === undefined ? {} : { usedBytes }),
            updatedAt,
          },
        ]),
      );
      for (const pull of [...app.changes].sort(byNewest)) {
        const mate = input.mateName(pull.mateProjectId);
        const number = `#${String(pull.number)}`;
        // A change touching several repositories is listed under each of them.
        for (const { repo } of pull.repos) {
          const changes = repositories.get(repo) ?? [];
          repositories.set(repo, changes);
          changes.push({
            pull,
            line: mate === undefined ? number : `${number} · ${mate}`,
            standing: flowStandingLine(pull),
          });
        }
      }
      return {
        appId: app.appId,
        name: app.name,
        repositories: [...repositories]
          .sort(([left], [right]) => byName(left, right))
          .map(([name, changes]) => ({
            name,
            facts: facts.get(name),
            changes,
            coverage: app.coverage ?? "complete",
            open: (app.coverage !== undefined && app.coverage !== "complete") || changes.length > 0,
          })),
      };
    });
}

/** Sum known figures, and say whether HQ supplied every repository's figure. */
export function codeSize(repositories: ReadonlyArray<{ readonly usedBytes?: number | undefined }>) {
  return {
    bytes: repositories.reduce((sum, repository) => sum + (repository.usedBytes ?? 0), 0),
    complete: repositories.every((repository) => repository.usedBytes !== undefined),
  };
}

/** Each project's setup is its header link, never a code-repository row. */
export function gitOverviewGroups(
  apps: ReadonlyArray<GitOverviewApp>,
  standingOf: (appId: string) => CodeStanding,
  questions: ReadonlyArray<{ readonly appId: string; readonly appName: string }> = [],
) {
  const listed = new Set(apps.map((app) => app.appId));
  const asked = new Set(questions.map((question) => question.appId));
  const groups = [
    ...apps.map((app) => ({ ...app, listed: true })),
    ...questions
      .filter((question) => !listed.has(question.appId))
      .map((question) => ({
        appId: question.appId,
        name: question.appName,
        repositories: [],
        listed: false,
      })),
  ]
    .sort((a, b) => byName(a.name, b.name))
    .map((app) => {
      const told = standingOf(app.appId);
      // A deletion HQ took outranks the question it closes.
      const standing: CodeStanding =
        told.kind !== "deleting" && asked.has(app.appId) ? { kind: "asked" } : told;
      const setup = app.repositories.find((repository) => repository.name === "group");
      const repositories = app.repositories.filter((repository) => repository.name !== "group");
      const size = app.listed
        ? codeSize(app.repositories.map((repository) => repository.facts ?? {}))
        : { bytes: 0, complete: false };
      return { ...app, standing, setup, repositories, repositoryCount: repositories.length, size };
    });
  const kept = groups.filter(({ standing }) => nothingPlaced(standing));
  const sum = (items: typeof groups) => ({
    bytes: items.reduce((total, group) => total + group.size.bytes, 0),
    complete: items.every((group) => group.size.complete),
  });
  return {
    groups,
    projects: groups.length,
    repositories: groups.reduce((count, group) => count + group.repositoryCount, 0),
    openChanges: apps.reduce(
      (count, app) =>
        count + app.repositories.reduce((sum, repository) => sum + repository.changes.length, 0),
      0,
    ),
    keptCount: kept.length,
    size: sum(groups),
    keptSize: sum(kept),
    incomplete: apps.some((app) =>
      app.repositories.some((repository) => repository.coverage !== "complete"),
    ),
  };
}

function nothingPlaced(standing: CodeStanding): boolean {
  return (
    standing.kind === "kept" ||
    standing.kind === "asked" ||
    (standing.kind === "deleting" && !standing.placed)
  );
}

export function gitOverviewView(
  overview: ReturnType<typeof gitOverviewGroups>,
  tab: "all" | "open" | "kept",
  query: string,
  refusals: ReadonlyArray<{
    readonly appId: string;
    readonly name: string;
    readonly reason: string;
  }> = [],
) {
  const needle = query.trim().toLocaleLowerCase();
  const matchesName = (name: string) => name.toLocaleLowerCase().includes(needle);
  const groups = overview.groups.flatMap((group) => {
    if (tab === "kept" && !nothingPlaced(group.standing)) return [];
    const repositories =
      tab === "open"
        ? group.repositories.filter((repository) => repository.open)
        : group.repositories;
    const setupOpen = (group.setup?.changes.length ?? 0) > 0;
    if (tab === "open" && repositories.length === 0 && !setupOpen) return [];
    if (matchesName(group.name)) return [{ ...group, repositories }];
    const matches = repositories.filter((repository) => matchesName(repository.name));
    return matches.length === 0 ? [] : [{ ...group, repositories: matches }];
  });
  return {
    refusals: tab === "all" ? refusals.filter(({ name }) => matchesName(name)) : [],
    refusalCount: refusals.length,
    waiting:
      tab === "open"
        ? []
        : groups.filter(
            ({ standing }) =>
              standing.kind === "asked" ||
              (standing.kind === "deleting" && standing.phase !== "going"),
          ),
    kept:
      tab === "open"
        ? []
        : groups.filter(
            ({ standing }) =>
              standing.kind === "kept" ||
              (standing.kind === "deleting" && standing.phase === "going" && !standing.placed),
          ),
    projects:
      tab === "kept"
        ? []
        : groups.filter(
            ({ standing }) =>
              tab === "open" ||
              standing.kind === "in-use" ||
              standing.kind === "unread" ||
              (standing.kind === "deleting" && standing.phase === "going" && standing.placed),
          ),
  };
}

/**
 * Open-change words and the most serious tone, in newest-first order, each change as its card
 * stands it: `marks`, by Work key (`draftMarks`).
 */
export function gitChangesStatus(
  changes: ReadonlyArray<GitOverviewChange>,
  marks: Readonly<Record<string, Parameters<typeof markedLine>[1]>>,
  now?: number,
) {
  if (changes.length === 0) return undefined;
  const open = changes.map(({ pull, standing: told }) => {
    const standing =
      now !== undefined && changeUsesClock(pull)
        ? flowStandingLine(pull, { ...unnamedStandingReader, now })
        : told;
    return {
      standing:
        standing === undefined
          ? undefined
          : markedLine(standing, marks[changeWorkKey(pull.number)]),
    };
  });
  const counts = new Map<string, number>();
  for (const { standing } of open) {
    const word = standing?.words;
    if (word !== undefined) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const words = [...counts]
    .map(([word, count]) => (open.length === 1 ? word : `${String(count)} ${word}`))
    .join(", ");
  const tones = ["failed", "attention", "busy", "ok", "off"] as const;
  const tone =
    tones.find((tone) => open.some(({ standing }) => (standing?.ink ?? "off") === tone)) ?? "off";
  return { open: open.length, words, tone };
}

/** The standing's existing words and the signal worn beside them. */
export function gitStandingNotice(standing: CodeStanding) {
  const line = codeStandingLine(standing);
  if (line?.notice !== true) return undefined;
  const tone =
    standing.kind === "asked"
      ? "attention"
      : standing.kind === "deleting"
        ? standing.phase === "going"
          ? "busy"
          : "failed"
        : standing.kind === "in-use"
          ? "busy"
          : "off";
  return { words: line.words, tone } as const;
}
