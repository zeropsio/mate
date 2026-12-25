/**
 * The crew exactly as closed as its conversations (D6). A crewmate runs on a
 * login somebody signed in, and only that person runs it: a viewer who may not
 * run a login the crew runs on is offered nothing that runs or changes what
 * runs on it, and reads everything else — the rows, the plan, the crewmates'
 * conversations, what went into the Mate's code. A viewer reading along in a
 * colleague's Mate (`readsAlong`) has every press closed, whoever signed its
 * logins in: the server's door refuses every crew call of theirs.
 *
 * The same answer the server's door reaches (`crewAccess.ts` there,
 * `ZeropsTurnAdmission.admitOperator`), so a press that is offered never meets
 * a refusal and one that is not never hides a press that would have worked. A
 * press reaches the logins `crewCommandReach` names, resolved against the
 * snapshot as the engine resolves them against its tables
 * (`crewReachLogins`). A login is closed where a conversation on it would not
 * run for the viewer, read as `ChatView` reads its own agent
 * (`resolveAgentOwnership`: whose it is, never whether it works this minute;
 * a project token's never), from facts the caller resolves as it does.
 *
 * Pure: no clock, no I/O.
 *
 * @module crewAccess
 */
import {
  type CrewCommand,
  crewCommandReach,
  type CrewCommandReach,
  type CrewLoginRoster,
  crewReachLogins,
  type CrewSnapshot,
  type ZeropsAgentAuth,
  type ZeropsAgentId,
  type ZeropsUserId,
} from "@t3tools/contracts";

import type { CrewDigest, OverviewLogins } from "@t3tools/shared/mateLink";

import {
  agentOwnershipAllowsTurns,
  resolveAgentOwnership,
  type ZeropsAgentAuthorizer,
  type ZeropsAgentOwnership,
} from "../agentOwnership.ts";

/** Why a login is not the viewer's to run: somebody else's, or nobody's on record. */
export type CrewLoginLockOwnership = Exclude<ZeropsAgentOwnership, "mine" | "none">;

/** A login the viewer may not run, and whose sign-in its one way out opens. */
export interface CrewLoginLock {
  /** The login: a provider instance id. */
  readonly login: string;
  readonly agentId: ZeropsAgentId;
  readonly ownership: CrewLoginLockOwnership;
}

/**
 * The Mate is a colleague's and the viewer reads along (`readsAlong`): nothing on its crew is
 * theirs to run or change, whoever signed its logins in, as its server's door rules — and no
 * sign-in of theirs opens it.
 */
export interface CrewReadAlongLock {
  readonly ownership: "reads-along";
}

/** What closes a press on the crew for this viewer. */
export type CrewLock = CrewLoginLock | CrewReadAlongLock;
export type CrewLockOwnership = CrewLock["ownership"];

const READS_ALONG: CrewReadAlongLock = { ownership: "reads-along" };

/** A login as its conversation reads it (`resolveSpentLogin`, `resolveAgentAuthorizer`). */
export interface CrewLoginFacts {
  /** Its agent's row — a login beyond the defaults as one (`mateLoginAsAgentRow`). */
  readonly agent: Pick<ZeropsAgentAuth, "agentId" | "credPresent" | "flagToken">;
  /** Its recorded signer. */
  readonly authorizedBy: ZeropsAgentAuthorizer | undefined;
}

/** `null` where the viewer may run `login`: theirs, a project token's, or nobody's (no facts, no credential). */
export function crewLoginLock(
  login: string,
  facts: CrewLoginFacts | undefined,
  viewerSubject: ZeropsUserId | undefined,
): CrewLoginLock | null {
  if (facts === undefined || facts.agent.flagToken) return null;
  const ownership = resolveAgentOwnership({
    credPresent: facts.agent.credPresent,
    authorizedBy: facts.authorizedBy,
    viewerSubject,
  });
  if (agentOwnershipAllowsTurns(ownership)) return null;
  return { login, agentId: facts.agent.agentId, ownership: ownership as CrewLoginLockOwnership };
}

/** The crew as a reach resolves against it, from the snapshot as the engine does from its tables. */
function crewSnapshotRoster(
  snapshot: Pick<CrewSnapshot, "crewmates" | "board" | "hosts">,
  home?: CrewLoginRoster["home"],
): CrewLoginRoster {
  return {
    crewmates: snapshot.crewmates.map((mate) => ({
      handle: mate.handle,
      kind: mate.kind,
      login: mate.login.id,
    })),
    ownerOf: (taskId) => snapshot.board.tasks.find((task) => task.id === taskId)?.owner,
    claimOf: (host) =>
      snapshot.hosts.find((entry) => entry.host === host)?.claim.handle ?? undefined,
    ...(home === undefined ? {} : { home }),
  };
}

/** What a viewer may run or change on a crew: each lock `null` where it is theirs. */
export interface CrewAccess {
  /** Whose the logins are is still being read: a press waits for the answer. */
  readonly reading: boolean;
  /** The lock `command` meets. */
  readonly command: (command: CrewCommand) => CrewLock | null;
  /** The lock `reach` meets, a crew home's logins counted where it names them. */
  readonly reach: (reach: CrewCommandReach, home?: CrewLoginRoster["home"]) => CrewLock | null;
  /** One crewmate: what it is on, its conversation, its app, its job. */
  readonly crewmate: (handle: string) => CrewLock | null;
  /** One login: a job's new *Runs on*, the chat an ask for the Mate goes to. */
  readonly login: (login: string) => CrewLock | null;
  /** The whole crew — a run, the goal, a crewmate added; a crew nobody set up yet, on its default login. */
  readonly crew: CrewLock | null;
  /**
   * Apply of a crew home: every crewmate's login, and every one the home
   * names — a crewmate naming none runs on the default.
   */
  readonly home: (
    members: ReadonlyArray<{ readonly handle: string; readonly login?: string | undefined }>,
  ) => CrewLock | null;
  /** The composer: to the lead's login, or without a lead to anybody the viewer may pick. */
  readonly composer: CrewLock | null;
}

/**
 * The lock a crew's run meets for this viewer: without one its run's presses are theirs and what it
 * waits on waits on them; none while whose the logins are is still read.
 */
export const crewRunLock = (access: Pick<CrewAccess, "reading" | "reach">): CrewLock | null =>
  access.reading ? null : access.reach({ kind: "crew" });

export function crewAccess(input: {
  readonly snapshot: Pick<CrewSnapshot, "crewmates" | "board" | "hosts"> | null;
  readonly lockOf: (login: string) => CrewLock | null;
  /** The login a crewmate the crew home names none for runs on: the project's default. */
  readonly defaultLogin: string;
  readonly reading: boolean;
  /** The viewer reads along in this Mate (`readsAlong`): every press is closed. */
  readonly readsAlong: boolean;
}): CrewAccess {
  const lockOf = input.readsAlong ? () => READS_ALONG : input.lockOf;
  const crewmates = input.snapshot?.crewmates ?? [];
  const roster = (home?: CrewLoginRoster["home"]) =>
    crewSnapshotRoster(input.snapshot ?? { crewmates: [], board: { tasks: [] }, hosts: [] }, home);
  const first = (logins: ReadonlyArray<string>) =>
    logins.map(lockOf).find((lock) => lock !== null) ?? null;
  // Read along, every press is closed though the crew it reaches is still to be made: a card that
  // proposes a crew has no login yet to ask of.
  const reach = (target: CrewCommandReach, home?: CrewLoginRoster["home"]) =>
    input.readsAlong ? READS_ALONG : first(crewReachLogins(target, roster(home)));
  const crew = crewmates.length === 0 ? lockOf(input.defaultLogin) : reach({ kind: "crew" });
  const lead = crewmates.find((mate) => mate.kind === "lead");
  const composer =
    crewmates.length === 0
      ? crew
      : lead !== undefined
        ? lockOf(lead.login.id)
        : crewmates.some((mate) => lockOf(mate.login.id) === null)
          ? null
          : crew;
  return {
    reading: input.reading,
    command: (command) => reach(crewCommandReach(command)),
    reach,
    crewmate: (handle) => reach({ kind: "crewmates", handles: [handle] }),
    login: lockOf,
    crew,
    home: (members) =>
      reach(
        { kind: "home" },
        members.map((member) => ({
          handle: member.handle,
          login: member.login ?? input.defaultLogin,
        })),
      ),
    composer,
  };
}

/**
 * Whether a task's review is the viewer's to open: its crewmate's login is theirs to run, read as
 * `crewLoginLock` reads it (`crewAccess.ts`) — a project token's or one with no credential is
 * anybody's, a person's sign-in only its signer's — from the Mate's overview: its crewmates'
 * logins and whose each is.
 */
export function crewTaskReviewable(
  crew: Pick<CrewDigest, "crewmates" | "readyTasks">,
  logins: OverviewLogins,
  viewerSubject: ZeropsUserId | undefined,
): (taskId: string) => boolean {
  return (taskId) => {
    const owner = crew.readyTasks.find((task) => task.id === taskId)?.owner;
    const key = crew.crewmates.find((mate) => mate.handle === owner)?.loginKey ?? null;
    const login = key === null ? undefined : logins[key];
    if (login === undefined || login.token) return true;
    return agentOwnershipAllowsTurns(
      resolveAgentOwnership({
        credPresent: login.present,
        authorizedBy: login.signedInBy === null ? undefined : { subject: login.signedInBy },
        viewerSubject,
      }),
    );
  };
}
