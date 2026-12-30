/**
 * A builder's copy of the code made, or made again: its lane cut on its dev service or its pool
 * lease, a lease asked for and given back, and the words its failed setup says. Apart from the
 * crew home and the run, which both make copies, so neither imports the other for it.
 *
 * @module crew/engine/decide.copies
 */
import { MAIN_BRANCH } from "../../ZeropsRepositorySource.ts";
import {
  copyDenied,
  copyWaits,
  hostFrozen,
  isAtWork,
  isFree,
  isCopyUnread,
  laneShown,
  membersInOrder,
  openTaskOf,
  runOn,
  type CrewState,
  type MemberRecord,
} from "./state.ts";
import { landingsToRead } from "./shipReads.ts";
import type { CrewInput, ToolReply } from "./command.ts";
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
 * A builder's copy whose setup failed, or whose lease was refused or waits for a free copy, made
 * again: the copy is set up once more where it stands, a lease is asked for again. *Rebuild copy*,
 * *Try again* on a piece that waits on it and a run's start each do it: the way on when the pool
 * was made larger, which no event tells.
 */
export const setUpCopyAgain = (b: Builder, member: MemberRecord): void => {
  if (member.host === null) acquireCopy(b, member);
  else createLane(b, member);
};

/**
 * A pool writer's own copy, asked for as its crew starts to work (a run's start, a piece of its own
 * with no run on, Apply while a run is on): its lease is acquired after the press, and its lane is
 * cut there once it is held (`copyAcquired`).
 */
export const acquireCopy = (b: Builder, member: MemberRecord): void => {
  if (member.pool === null) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      lane: {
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

/**
 * A pool writer needs its copy while its crew works: a run starting or on, or a piece of its own
 * still open. A landed piece can still delay release while its Draft is pushed.
 */
const copyNeeded = (state: CrewState, member: MemberRecord): boolean =>
  isAtWork(state) || openTaskOf(state, member.handle) !== undefined;

/**
 * Whether a pool writer's copy is at hand for a piece to start on: a copy kept for its work goes
 * to work again, and a writer with none asks for one, its piece starting once the copy stands.
 */
export const copyAtHand = (b: Builder, member: MemberRecord): boolean => {
  const lane = member.lane;
  if (lane === null || lane.state === "ready") return true;
  if (lane.state === "kept") {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: { lane: { ...lane, retained: null, state: "ready", detail: null } },
    });
    return true;
  }
  if (lane.state === "unheld") acquireCopy(b, member);
  return false;
};

/**
 * A run's start gets each pool writer a copy: one with none asks for it, one that waits for a free
 * copy asks again, one kept for its work goes to work again. The start waits for those coming
 * (`copyComing`), never for one that waits.
 */
export const copiesForRun = (b: Builder): void => {
  for (const member of membersInOrder(b.state)) {
    if (member.kind !== "writer" || member.pool === null) continue;
    if (copyWaits(member)) acquireCopy(b, member);
    else if (member.lane?.state === "unheld" || member.lane?.state === "kept")
      copyAtHand(b, member);
  }
};

/**
 * Each pool writer whose last ask got no copy asks again while its crew needs it: a copy may have
 * been given back (`RoomMade`), or the Mate restarted. A refusal leaves it as it stood.
 */
export const askAgainForCopies = (b: Builder): void => {
  for (const member of membersInOrder(b.state)) {
    if (copyDenied(member) && copyNeeded(b.state, member)) acquireCopy(b, member);
  }
};

/**
 * Each pool writer's copy nothing needs any more given back, once nothing runs in its copy or its
 * conversation: through removal's path, which never drops work not landed (`crew.copy.release`).
 * A lease refused, or waited for, while the crew worked leaves no copy to give back.
 */
export const giveBackIdleCopies = (b: Builder): void => {
  let handovers: ReturnType<typeof landingsToRead> | undefined;
  for (const member of membersInOrder(b.state)) {
    if (member.kind !== "writer" || member.pool === null || copyNeeded(b.state, member)) continue;
    const state = member.lane?.state;
    if (member.host === null) {
      if (state === "failed" || state === "waiting") {
        b.emit({ _tag: "CopyGivenBack", handle: member.handle });
      }
      continue;
    }
    if (state !== "ready" && state !== "failed" && state !== "missing") continue;
    if (!idleCopy(b.state, member)) continue;
    handovers ??= landingsToRead(b.state, b.now, "handover");
    if (!handovers.has(member.host)) releaseCopy(b, member);
  }
};

const idleCopy = (state: CrewState, member: MemberRecord) =>
  isFree(state, member.handle) &&
  !laneShown(state, member.handle) &&
  !hostFrozen(state, member.host);

const releaseCopy = (b: Builder, member: MemberRecord) => {
  if (member.host === null || member.pool === null) return;
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: { lane: { ...member.lane!, state: "releasing", detail: null } },
  });
  b.effect(
    {
      kind: "crew.copy.release",
      handle: member.handle,
      host: member.host,
      ...(member.leaseId === null ? { pool: member.pool } : { lease: { id: member.leaseId } }),
    },
    member.handle,
    { handle: member.handle, host: member.host },
  );
};

export const retainedCopy = (member: MemberRecord, run: string) => {
  const kept = member.lane?.retained;
  if (!kept || kept.run !== run || kept.host !== member.host || kept.leaseId !== member.leaseId)
    return;
  return kept;
};

export const wrongCaller = {
  isError: true,
  text: "Only the Mate conversation that received this run's report can ask for its copy back.",
};
export const removedCrew = {
  isError: true,
  text: "That crew has been removed. Only the person can drop a copy it left behind.",
};

export const returnCopy = (
  b: Builder,
  input: Extract<CrewInput, { _tag: "ReturnCopy" }>,
): ToolReply => {
  const { run, members, applied } = b.state;
  if (!applied) return removedCrew;
  if (!run || run.from?.conversationId !== input.caller) return wrongCaller;
  const member = members[input.handle];
  const name = member?.displayName ?? "@" + input.handle;
  const changed = {
    isError: true,
    text: `That is no longer the copy ${name} kept for this run. Read the crew's plan again.`,
  };
  if (!member || member.kind !== "writer" || member.pool === null || input.run !== run.id)
    return changed;
  if (member.lane?.state === "unheld")
    return { isError: false, text: `${name}'s copy has already gone back.` };
  if (!member.host || !member.leaseId || isCopyUnread(b.state, input.handle))
    return {
      isError: true,
      text: `The crew could not check ${name}'s copy. Leave it where it is.`,
    };
  if (retainedCopy(member, run.id)?.ref !== input.ref) return changed;
  if (member.lane?.state === "releasing")
    return { isError: false, text: `The crew is already asking for ${name}'s copy back.` };
  if (
    member.lane?.state !== "kept" ||
    copyNeeded(b.state, member) ||
    !idleCopy(b.state, member) ||
    landingsToRead(b.state, b.now, "handover").has(member.host)
  )
    return { isError: true, text: `${name} still needs this copy. Leave it with ${name}.` };
  releaseCopy(b, member);
  return { isError: false, text: `The crew is asking for ${name}'s copy back.` };
};
