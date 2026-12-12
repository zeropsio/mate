/**
 * A builder's copy of the code made, or made again: its lane cut on its dev service or its pool
 * lease, a lease asked for, and the words its failed setup says. Apart from the crew home and the
 * run, which both make copies, so neither imports the other for it.
 *
 * @module crew/engine/decide.copies
 */
import { MAIN_BRANCH } from "../../ZeropsRepositorySource.ts";
import { runOn, type CrewState, type MemberRecord } from "./state.ts";
import { type Builder, laneEnvironmentOf } from "./decide.step.ts";

export const createLane = (b: Builder, member: MemberRecord): void => {
  if (member.host === null) return;
  // A copy already being made (Apply's, or a pool copy whose lease was just held) keeps its start.
  const startedAt = member.lane?.state === "creating" ? (member.lane.startedAt ?? b.now) : b.now;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      lane: {
        branch: `crew/${member.handle}`,
        state: "creating",
        detail: null,
        stats: null,
        startedAt,
      },
    },
  });
  b.effect(
    {
      kind: "crew.lane.create",
      handle: member.handle,
      host: member.host,
      branch: `crew/${member.handle}`,
      setup: member.setup,
      ...laneEnvironmentOf(b.state, member),
    },
    member.handle,
    { handle: member.handle, host: member.host },
  );
};

/**
 * Whose code a builder's copy holds, as its setup's failure names it: the Draft its run works in
 * once its tree stands there, else the branch its dev service has checked out, else main, where a
 * pool's copies are cut.
 */
export const copyBaseWords = (state: CrewState, member: MemberRecord): string => {
  const draft = (state.starting?.run ?? runOn(state))?.draft;
  const tree = member.host === null ? null : (state.hosts[member.host]?.integration ?? null);
  if (draft !== undefined && (tree?.head === draft.head || tree?.branch === draft.branch)) {
    return `Draft #${draft.number}`;
  }
  return member.pool === null && tree?.branch != null ? tree.branch : MAIN_BRANCH;
};

/** A setup that did not pass, in the person's words: its command, whose code, and why. */
export const setupFailedWords = (
  failed: { readonly command: string; readonly cause: string },
  base: string,
): string => `${failed.command} failed on ${base}: ${failed.cause}`;

/** A builder's copy that could not be made or set up: nothing starts on it until it is again. */
export const copyFailed = (member: MemberRecord): boolean => member.lane?.state === "failed";

/**
 * A builder's copy whose setup failed, or whose lease was refused, made again: the copy is set up
 * once more where it stands, a lease is asked for again. *Rebuild copy*, *Try again* on a piece
 * that waits on it and a run's start each do it.
 */
export const setUpCopyAgain = (b: Builder, member: MemberRecord): void => {
  if (member.host === null) acquireCopy(b, member);
  else createLane(b, member);
};

/**
 * A pool writer's own copy, asked for once Apply has answered: its lease is acquired after the
 * press, and its lane is cut there once it is held (`copyAcquired`).
 */
export const acquireCopy = (b: Builder, member: MemberRecord): void => {
  if (member.pool === null) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      lane: {
        branch: `crew/${member.handle}`,
        state: "creating",
        detail: null,
        stats: null,
        startedAt: b.now,
      },
    },
  });
  b.effect({ kind: "crew.copy.acquire", handle: member.handle, pool: member.pool }, member.handle, {
    handle: member.handle,
  });
};
