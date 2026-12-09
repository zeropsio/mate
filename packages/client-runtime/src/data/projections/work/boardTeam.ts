/**
 * The Board's team line (docs/architecture/project-board.md §5): each person with work on the
 * Board, then the application's automated Mates, each with one status, from the Board's rows.
 */
import { changeWorkKey, taskWorkKey } from "@t3tools/shared/hqWork";

import type { RowWho } from "../../../zerops/work/rowState.ts";
import type { BoardChangeRow, BoardRow, TeamEntry } from "./index.ts";

/** What of a task row the team line reads. */
export type TeamTaskRow = Pick<BoardRow, "lane" | "state" | "holder" | "title"> & {
  readonly origin: Pick<BoardRow["origin"], "putter">;
  readonly change: Pick<NonNullable<BoardRow["change"]>, "said"> | null;
};

/** What of a change row the team line reads. */
export type TeamChangeRow = Pick<BoardChangeRow, "numberLabel" | "rowState"> & {
  readonly pull: Pick<BoardChangeRow["pull"], "mateProjectId">;
};

/** The application's Mates, by project, as the team line names them. */
export interface TeamMate {
  readonly name: string;
  /** The person it works for; `null` for an automated Mate, which works for the team. */
  readonly owner: string | null;
  readonly automated: boolean;
}

export interface TeamFacts {
  readonly viewerId: string | undefined;
  /** What every surface calls a person, by their Zerops user id. */
  readonly personName: (userId: string) => string | undefined;
  /** The application's Mates in HQ's order. */
  readonly mates: ReadonlyMap<string, TeamMate>;
  /** A project blocker stops every Mate: out of credit (`boardBlockers`). */
  readonly stopped: boolean;
}

/** A row on the Board's open lanes: the ended ones (Merged, Live, History) hold no one's work. */
const OPEN_LANES = new Set<BoardRow["lane"]>(["queued", "progress", "review"]);

/** What of a task row the person filter reads. */
export type WhoseTaskRow = Pick<BoardRow, "id" | "state" | "holder"> & {
  readonly origin: Pick<BoardRow["origin"], "putter">;
  readonly change: Pick<NonNullable<BoardRow["change"]>, "work"> | null;
};

/** What of a change row the person filter reads. */
export type WhoseChangeRow = Pick<BoardChangeRow, "rowState"> & {
  readonly pull: Pick<BoardChangeRow["pull"], "mateProjectId" | "repository" | "number">;
};

/** The person a state waits on, by id; none for a role or a Mate. */
function personOf(state: BoardRow["state"] | undefined): string | null {
  if (state == null || !("of" in state)) return null;
  const of: RowWho = state.of;
  return of.kind === "person" ? of.person.id : null;
}

/**
 * The team line: each person with work on the Board — named by a row's state, holding a task,
 * having put one, or owning a Mate with a change on it — the reader first, then by name, each
 * saying how many rows wait on them, else what their Mate is on, else free; then each automated
 * Mate in HQ's order, on a row or free, or stopped while a project blocker stops every Mate.
 */
export function boardTeamOf(
  tasks: ReadonlyArray<TeamTaskRow>,
  changes: ReadonlyArray<TeamChangeRow>,
  facts: TeamFacts,
): ReadonlyArray<TeamEntry> {
  const open = tasks.filter((row) => OPEN_LANES.has(row.lane));
  const people = new Set<string>();
  const waits = new Map<string, number>();
  // What each Mate is on, by project, and each person's Mate, by person: its first working row.
  const busy = new Map<string, string>();
  const busyOf = new Map<string, { readonly mate: string; readonly on: string }>();
  const add = (userId: string | null) => {
    if (userId !== null) people.add(userId);
  };
  const waitOn = (userId: string | null) => {
    if (userId === null) return;
    people.add(userId);
    waits.set(userId, (waits.get(userId) ?? 0) + 1);
  };
  const on = (projectId: string, words: string, owner: string | null, mate: string | null) => {
    if (!busy.has(projectId)) busy.set(projectId, words);
    if (owner !== null && !busyOf.has(owner))
      busyOf.set(owner, {
        mate: mate ?? facts.mates.get(projectId)?.name ?? "Their Mate",
        on: words,
      });
  };
  for (const row of open) {
    waitOn(personOf(row.state));
    add(row.origin.putter);
    const holder = row.holder;
    if (holder?.kind === "person") add(holder.userId);
    // A person's Mate is on a row while it works on it; an automated Mate while it holds the task at
    // all, asking included: HQ hands it nothing else until it ends.
    if (holder !== null && (row.state?.s === "working" || holder.kind === "pool"))
      on(
        holder.projectId,
        row.change?.said ?? `“${row.title}”`,
        holder.kind === "person" ? holder.userId : null,
        holder.kind === "person" ? holder.mate : holder.name,
      );
  }
  for (const row of changes) {
    waitOn(personOf(row.rowState));
    const owner = facts.mates.get(row.pull.mateProjectId)?.owner ?? null;
    add(owner);
    if (row.rowState?.s === "working") on(row.pull.mateProjectId, row.numberLabel, owner, null);
  }
  const named = [...people].map((userId) => ({
    userId,
    you: userId === facts.viewerId,
    name: facts.personName(userId) ?? "Someone",
  }));
  named.sort((a, b) => Number(b.you) - Number(a.you) || a.name.localeCompare(b.name));
  const entries: TeamEntry[] = named.map(({ userId, you, name }) => {
    const count = waits.get(userId) ?? 0;
    if (count > 0)
      return {
        kind: "person",
        userId,
        name,
        you,
        words: `${String(count)} ${count === 1 ? "waits" : "wait"} on ${you ? "you" : name}`,
        tone: you ? "warning" : "neutral",
        waits: count,
      };
    const working = busyOf.get(userId);
    return {
      kind: "person",
      userId,
      name,
      you,
      words: working === undefined ? "free" : `${working.mate} on ${working.on}`,
      tone: "neutral",
      waits: 0,
    };
  });
  for (const [projectId, mate] of facts.mates) {
    if (!mate.automated) continue;
    const working = busy.get(projectId);
    entries.push({
      kind: "mate",
      projectId,
      name: mate.name,
      words: facts.stopped ? "stopped" : working === undefined ? "free" : `on ${working}`,
      tone: facts.stopped ? "danger" : "neutral",
      busy: !facts.stopped && working !== undefined,
    });
  }
  return entries;
}

/**
 * The Board filtered to one person (docs/architecture/project-board.md §5): the Work keys of every
 * row, in every phase, that they asked, that their Mate does, or that waits on them. A task and the
 * change it became are one work: either being theirs makes both theirs.
 */
export function boardWhoseOf(
  tasks: ReadonlyArray<WhoseTaskRow>,
  changes: ReadonlyArray<WhoseChangeRow>,
  userId: string,
  ownerOf: (projectId: string) => string | null,
): ReadonlyArray<string> {
  const keys = new Set<string>();
  for (const row of changes)
    if (ownerOf(row.pull.mateProjectId) === userId || personOf(row.rowState) === userId)
      keys.add(changeWorkKey(row.pull.repository, row.pull.number));
  for (const row of tasks) {
    const made = row.change?.work;
    const change = made == null ? null : changeWorkKey(made.repo, made.number);
    const theirs =
      row.origin.putter === userId ||
      (row.holder?.kind === "person" && row.holder.userId === userId) ||
      personOf(row.state) === userId ||
      (change !== null && keys.has(change));
    if (!theirs) continue;
    keys.add(taskWorkKey(row.id));
    if (change !== null) keys.add(change);
  }
  return [...keys];
}
