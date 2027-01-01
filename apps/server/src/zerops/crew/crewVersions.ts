/**
 * crewVersions — which prompt versions a save bumps, and when a crewmate's
 * conversation is behind them (PRD §5.6).
 *
 * A crewmate's system prompt is the crew rules, the brief at version N and its
 * job at version M, its persona with the job. Both integers live in the crew
 * tables, not in the files; every saved change to the brief bumps N and marks
 * every crewmate pending, every saved change to one job or one persona bumps
 * that job's M and marks one. Each stint
 * records the versions its session started with, so "pending" is simply
 * recorded < current.
 *
 * @module crewVersions
 */
import type { CrewDefinition, CrewMemberSpec } from "@t3tools/shared/crewHome";

export interface PromptVersions {
  readonly brief: number;
  readonly job: number;
}

/** True when a conversation started on older brief or job text than the current one. */
export const isPromptPending = (running: PromptVersions, current: PromptVersions): boolean =>
  running.brief < current.brief || running.job < current.job;

/** The stored versions of one crew: the brief's and each crewmate's job. */
export interface CrewVersions {
  readonly brief: number;
  readonly jobs: Readonly<Record<string, number>>;
}

export interface CrewSave {
  readonly versions: CrewVersions;
  /** Crewmates of the previous save whose prompt text changed: "v5 at next turn". */
  readonly pending: ReadonlyArray<string>;
  /**
   * Crewmates whose login, Read only switch or host changed. Their conversation
   * cannot carry on: a login's transcript lives in its own home, and the kind
   * and the copy are written into the crew rules. The editor offers only
   * *Save and start fresh* for them (PRD §2.3).
   */
  readonly freshOnly: ReadonlyArray<string>;
}

/** Its persona is said with its job, so a changed one is a changed job. */
const samePersona = (a: CrewMemberSpec["persona"], b: CrewMemberSpec["persona"]): boolean =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Where a crewmate's code is: its host, or for a pool writer its pool. A pool writer's host is the
 * copy its lease gave it, filled in once the copy is held, so it is no change of place.
 */
const placeOf = (member: CrewMemberSpec): string | null =>
  member.pool !== undefined ? `pool ${member.pool}` : (member.host ?? null);

/** The one change that needs a fresh conversation, the login's before the others; `null`: none. */
export const freshChange = (
  old: CrewMemberSpec,
  member: CrewMemberSpec,
): "login" | "kind" | "service" | null =>
  old.login !== member.login
    ? "login"
    : old.kind !== member.kind
      ? "kind"
      : placeOf(old) !== placeOf(member)
        ? "service"
        : null;

const briefChanged = (previous: CrewDefinition, next: CrewDefinition): boolean =>
  previous.brief.title !== next.brief.title || previous.brief.text !== next.brief.text;

/**
 * The versions after saving `next` over `previous` (both undefined on the
 * first save). Model, effort and the display name reach the next turn in the
 * same conversation and bump nothing.
 */
export const versionsAfterSave = (
  previous: CrewDefinition | undefined,
  stored: CrewVersions | undefined,
  next: CrewDefinition,
): CrewSave => {
  if (previous === undefined || stored === undefined) {
    return {
      versions: {
        brief: 1,
        jobs: Object.fromEntries(next.members.map((member) => [member.handle, 1])),
      },
      pending: [],
      freshOnly: [],
    };
  }
  const bumpBrief = briefChanged(previous, next);
  const before = new Map(previous.members.map((member) => [member.handle, member]));
  const jobs: Record<string, number> = {};
  const pending: Array<string> = [];
  const freshOnly: Array<string> = [];
  for (const member of next.members) {
    const old = before.get(member.handle);
    const version = stored.jobs[member.handle];
    if (old === undefined || version === undefined) {
      jobs[member.handle] = 1;
      continue;
    }
    const bumpJob = old.job !== member.job || !samePersona(old.persona, member.persona);
    jobs[member.handle] = bumpJob ? version + 1 : version;
    if (freshChange(old, member) !== null) {
      freshOnly.push(member.handle);
    } else if (bumpBrief || bumpJob) {
      pending.push(member.handle);
    }
  }
  return {
    versions: { brief: bumpBrief ? stored.brief + 1 : stored.brief, jobs },
    pending,
    freshOnly,
  };
};
