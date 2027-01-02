/**
 * The crew home as saved and applied: its crewmates, the logins its door names, their copies and agents.
 *
 * @module crew/engine/decide.home
 */
import {
  CREW_FINISHED_TASK_STATES,
  type CrewCommand,
  crewCommandReach,
  type CrewCommandReach,
  type CrewCopyShown,
  crewReachLogins,
} from "@t3tools/contracts";
import {
  CREWMATES_FILE,
  renderCrewHome,
  type CrewDefinition,
  type CrewMemberSpec,
} from "@t3tools/shared/crewHome";
import { crewHomeChange } from "../crewAccess.ts";
import { savedSeamWords } from "../crewCards.ts";
import { assignCrewPorts, ownContainerPorts } from "../crewPorts.ts";
import { freshChange, versionsAfterSave } from "../crewVersions.ts";
import { CREW_ROTATE_AFTER_DEFAULT, type RotationReason } from "../rotationDecision.ts";
import type { CrewEffectValues, HostRead } from "./command.ts";
import {
  DEFAULT_CREW_LOGIN,
  copyKeptRowId,
  crewmateConversationId,
  isFree,
  isWorking,
  isAtWork,
  isCopyUnread,
  membersInOrder,
  openTaskOf,
  personStopped,
  runningRun,
  tasksOf,
  type CrewState,
  type KeptCopy,
  type MemberRecord,
  type StartingRun,
} from "./state.ts";
import {
  Rejected,
  type Builder,
  requireFreeCopy,
  wrongState,
  crewFor,
  step,
  stopApp,
} from "./decide.step.ts";
import { deliver, rotateSession } from "./decide.turns.ts";
import { seam } from "./decide.land.ts";
import { copySettledWhileStarting, stopRunOfNobody } from "./decide.run.ts";
import { acquireCopy, createLane } from "./decide.copies.ts";

/** A crew home's crewmates and the login each would run on. */
const homeLogins = (definition: CrewDefinition | undefined) =>
  (definition?.members ?? []).map((member) => ({
    handle: member.handle,
    login: member.login ?? DEFAULT_CREW_LOGIN,
  }));

/**
 * The logins a press reaches (D6): the actor asks admission for these as the presser before the
 * press is decided, and hands in its refusal. Stops and reads reach none.
 */
export const doorLogins = (
  state: CrewState,
  press: CrewCommand,
  home?: CrewDefinition,
): ReadonlyArray<string> => {
  const reach: CrewCommandReach = crewCommandReach(press);
  return crewReachLogins(reach, {
    crewmates: membersInOrder(state).map((member) => ({
      handle: member.handle,
      kind: member.kind,
      login: member.login,
    })),
    ownerOf: (taskId) => state.tasks[taskId]?.owner,
    claimOf: (host) => state.claims[host]?.handle,
    ...(reach.kind === "home" || reach.kind === "job" ? { home: homeLogins(home) } : {}),
  });
};

/**
 * The logins a write to the crew home reaches: the crewmates it changes, before and after, and
 * every one when it changes what they share (`crewAccess.crewHomeChange`).
 */
export const filesDoorLogins = (
  state: CrewState,
  before: CrewDefinition | undefined,
  after: CrewDefinition,
): ReadonlyArray<string> => {
  const change = crewHomeChange(before, after);
  const every = [
    ...membersInOrder(state).map((member) => ({ handle: member.handle, login: member.login })),
    ...homeLogins(before),
    ...homeLogins(after),
  ];
  const reached = change.shared
    ? every
    : every.filter((mate) => change.handles.includes(mate.handle));
  return [...new Set(reached.map((mate) => mate.login))];
};

const firstLine = (text: string): string =>
  text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .find((line) => line.length > 0) ?? "";

const memberFromSpec = (
  b: Builder,
  crew: string,
  spec: CrewMemberSpec,
  jobVersion: number,
  crewPort?: number | null,
): MemberRecord => {
  const existing = b.state.members[spec.handle];
  const login = spec.login ?? DEFAULT_CREW_LOGIN;
  const writer = spec.kind === "writer";
  return {
    handle: spec.handle,
    kind: spec.kind,
    displayName: spec.displayName,
    tint: spec.tint ?? existing?.tint ?? null,
    login,
    model: spec.model ?? null,
    effort: spec.effort ?? null,
    pool: spec.pool ?? null,
    leaseId: writer ? (spec.leaseId ?? null) : null,
    host: writer ? (spec.host ?? null) : null,
    container:
      writer && existing !== undefined && existing.host === (spec.host ?? null)
        ? existing.container
        : null,
    check: spec.check ?? null,
    setup: spec.setup ?? null,
    runCommand: spec.run ?? null,
    restartAfterMerge: spec.restartAfterMerge,
    rotateAfter: spec.rotateAfter ?? CREW_ROTATE_AFTER_DEFAULT,
    crewPort: crewPort === undefined ? (existing?.crewPort ?? null) : crewPort,
    jobFirstLine: firstLine(spec.job),
    conversationId: (existing?.conversationId ??
      crewmateConversationId(
        crew,
        spec.handle,
        (b.state.ordinals[spec.handle] ?? 0) + 1,
      )) as MemberRecord["conversationId"],
    jobVersion,
    session: existing?.session ?? {
      count: 1,
      lastReason: null,
      running: null,
      principal: null,
      login,
      compactions: 0,
      startedAt: b.now,
    },
    apply: existing?.apply ?? null,
    rotateWhenFree: existing?.rotateWhenFree ?? null,
    active: existing?.active ?? null,
    lastEnd: existing?.lastEnd ?? null,
    carryOn: existing?.carryOn ?? null,
    lastNote: existing?.lastNote ?? null,
    lastSaid: existing?.lastSaid ?? null,
    lane: writer
      ? (existing?.lane ??
        // A pool writer holds a copy only while its crew works: it comes with its first work.
        (spec.pool !== undefined && spec.host === undefined
          ? { state: "unheld", detail: null, stats: null }
          : {
              state: "creating",
              detail: null,
              stats: null,
              startedAt: b.now,
            }))
      : null,
    app: existing?.app ?? "stopped",
    appFailure: existing?.appFailure ?? null,
    landedMeanwhile: existing?.landedMeanwhile ?? [],
    kept: existing?.kept ?? [],
  };
};

/**
 * A pool writer's copy answered: held, the writer works on it — its crew port from the copy's
 * service, its tree brought to a starting run's Draft — and its lane is cut there; its pool full,
 * it waits for a copy to be given back, its pieces queued, and a starting run begins without it;
 * refused, its row says why and *Rebuild copy* asks again. Returns a run that began on it.
 */
export const copyAcquired = (
  b: Builder,
  member: MemberRecord,
  answer: CrewEffectValues["crew.copy.acquire"],
): StartingRun | undefined => {
  if (answer._tag !== "acquired") {
    b.emit({
      _tag: "CrewmateUpdated",
      handle: member.handle,
      set: {
        lane: {
          state: answer._tag === "full" ? "waiting" : "failed",
          detail: answer.detail,
          stats: null,
        },
      },
    });
    return copySettledWhileStarting(b, b.state.members[member.handle]!);
  }
  const port = assignCrewPorts(ownContainerPorts(answer.read.crewPorts), [
    { handle: member.handle, crewPort: null },
  ]);
  b.emit({
    _tag: "HostUpdated",
    host: answer.host,
    set: {
      crewPorts: answer.read.crewPorts.map((crewPort) => ({ port: crewPort, routed: null })),
      integration: answer.read.integration,
    },
  });
  b.emit({
    _tag: "CrewmateUpdated",
    handle: member.handle,
    set: {
      host: answer.host,
      leaseId: answer.leaseId,
      container: answer.container,
      crewPort: port.get(member.handle) ?? null,
    },
  });
  const placed = b.state.members[member.handle]!;
  if (placed.session.principal !== null) {
    rotateSession(b, placed, "start-fresh", b.envelope.principal);
  }
  const begun = copySettledWhileStarting(b, placed);
  createLane(b, placed);
  return begun;
};

/** Whether a copy let go lets its unlanded work go too: not where the question named none. */
export const dropsUnlanded = (shown: CrewCopyShown | undefined): boolean =>
  shown !== undefined && shown.filesOnly !== true;

/**
 * A crewmate leaves the crew only between turns: its chat is archived as it goes, and its Mate
 * refuses to archive a chat at work.
 */
const requireBetweenTurns = (b: Builder, member: MemberRecord): void => {
  if (isWorking(b.state, member.handle))
    throw wrongState(`${member.displayName}'s turn is running`);
};

/** A piece on its way into the Mate's tree is not taken back: its crewmate leaves once it is in. */
const requireNotLanding = (b: Builder, member: MemberRecord): void => {
  if (tasksOf(b.state, member.handle).some((task) => task.state === "landing"))
    throw wrongState(`${member.displayName}'s piece is landing`);
};

export const copyUnknownWords = (displayName: string): string =>
  `${displayName}'s copy can't be read, so what it holds isn't known`;

export const requireRemovable = (
  b: Builder,
  member: MemberRecord,
  /** Its copy as the question named it, let go. */
  letGo?: CrewCopyShown,
): void => {
  const input = b.envelope.input;
  const gone = input._tag === "Press" && input.door.endedCopies?.includes(member.handle);
  const unlanded = (member.lane?.stats?.ahead ?? 0) > 0;
  // A yes to a copy nobody could read, or to files read in it since, lets that go, not the work the
  // crew knows it has.
  const unread =
    isCopyUnread(b.state, member.handle) && letGo?.files !== null && !letGo?.files?.length;
  if ((unread || unlanded) && !dropsUnlanded(letGo) && !gone) {
    throw new Rejected(
      "unlanded-commits",
      unread
        ? copyUnknownWords(member.displayName)
        : `${member.displayName}'s copy has work not landed yet`,
    );
  }
  requireBetweenTurns(b, member);
  requireFreeCopy(b, member.handle);
};

export const discardUnfinishedTasks = (b: Builder, handle: string): void => {
  for (const task of tasksOf(b.state, handle)) {
    if (!CREW_FINISHED_TASK_STATES.has(task.state)) step(b, task, { type: "discard" });
  }
};

export const noteKeptCopy = (b: Builder, handle: string, kept: KeptCopy): void => {
  b.emit({
    _tag: "AttentionRaised",
    row: {
      id: copyKeptRowId(handle),
      handle,
      taskId: null,
      at: b.now,
      text: `${kept.displayName}'s copy of the code is kept.`,
      kept,
    },
  });
};

/** `letGo`: the files its person let go by name (`crew.lane.remove`). */
export const removeLane = (
  b: Builder,
  member: MemberRecord,
  discardUnlanded: boolean,
  letGo?: ReadonlyArray<string> | null,
): void => {
  b.effect(
    {
      kind: "crew.lane.remove",
      handle: member.handle,
      discardUnlanded,
      ...(letGo === undefined ? {} : { letGo }),
      ...(member.leaseId != null && member.host !== null
        ? { host: member.host, lease: { id: member.leaseId } }
        : member.pool !== null
          ? { pool: member.pool }
          : {}),
    },
    member.handle,
    { handle: member.handle, host: member.host },
    { displayName: member.displayName },
  );
};

const assignAgent = (b: Builder, member: MemberRecord): void => {
  deliver(
    b,
    member,
    {
      _tag: "AssignAgent",
      instanceId: member.login,
      model: member.model,
      effort: member.effort,
      profile: { kind: "crewmate", id: member.handle, name: member.displayName },
    },
    { purpose: "assign", taskId: null, principal: b.envelope.principal, text: null },
  );
};

/** The crew home as saved, applied: versions, crewmates, their conversations and copies. */
/**
 * A run's start takes each writer's crew port again from the ports left to its crew on its service
 * (`portsLeftFor`, read at the start): one another crew holds now, or its service no longer
 * declares, gives way to a free one, and its app on the old port stops. Ports doubled before
 * crews kept apart are parted here, not only at the next Apply.
 */
export const portsAtStart = (b: Builder, hosts: Readonly<Record<string, HostRead>>): void => {
  for (const [host, read] of Object.entries(hosts)) {
    const writers = membersInOrder(b.state).filter(
      (member) => member.kind === "writer" && member.host === host && member.pool === null,
    );
    if (writers.length === 0) continue;
    const assigned = assignCrewPorts(
      read.crewPorts,
      writers.map((member) => ({ handle: member.handle, crewPort: member.crewPort })),
    );
    for (const member of writers) {
      const port = assigned.get(member.handle) ?? null;
      if (port === member.crewPort) continue;
      if (member.crewPort !== null) stopApp(b, member);
      b.emit({ _tag: "CrewmateUpdated", handle: member.handle, set: { crewPort: port } });
    }
    b.emit({
      _tag: "HostUpdated",
      host,
      set: { crewPorts: read.crewPorts.map((port) => ({ port, routed: null })) },
    });
  }
};

export const applyHome = (
  b: Builder,
  home: CrewDefinition,
  choice: "nextTurn" | "now" | "fresh",
  hosts?: Readonly<Record<string, HostRead>>,
  /** Asked once the crewmates stand, before their copies are cut. */
  beforeCopies?: () => void,
): { readonly pending: ReadonlyArray<string>; readonly freshOnly: ReadonlyArray<string> } => {
  const previous = b.state.applied;
  const save = versionsAfterSave(
    previous?.definition,
    previous === null
      ? undefined
      : {
          brief: previous.briefVersion,
          jobs: Object.fromEntries(
            membersInOrder(b.state).map((member) => [member.handle, member.jobVersion]),
          ),
        },
    home,
  );
  const ordered = [
    ...home.members.filter((spec) => spec.kind === "lead"),
    ...home.members.filter((spec) => spec.kind !== "lead"),
  ];
  // A crew port each writer keeps while its service still declares it; the rest take the free.
  const assigned = new Map<string, number | null>();
  // While the crew works, its crewmates keep the ports they work on: a run's start parts them.
  const working = isAtWork(b.state);
  for (const [host, read] of Object.entries(hosts ?? {})) {
    const writers = ordered.filter((spec) => spec.kind === "writer" && spec.host === host);
    const held = working
      ? writers.flatMap((spec) => {
          const port = b.state.members[spec.handle]?.crewPort ?? null;
          return port === null ? [] : [port];
        })
      : [];
    for (const [handle, port] of assignCrewPorts(
      writers.some((spec) => spec.pool !== undefined)
        ? ownContainerPorts(read.crewPorts)
        : [...new Set([...read.crewPorts, ...held])],
      writers.map((spec) => ({
        handle: spec.handle,
        crewPort: b.state.members[spec.handle]?.crewPort ?? null,
      })),
    )) {
      assigned.set(handle, port);
    }
  }
  const members = ordered.map((spec) =>
    memberFromSpec(
      b,
      home.crew,
      spec,
      save.versions.jobs[spec.handle] ?? 1,
      assigned.has(spec.handle) ? assigned.get(spec.handle)! : undefined,
    ),
  );
  for (const [host, read] of Object.entries(hosts ?? {})) {
    b.emit({
      _tag: "HostUpdated",
      host,
      set: {
        crewPorts: read.crewPorts.map((port) => ({ port, routed: null })),
        integration: read.integration,
      },
    });
  }
  const handles = new Set(members.map((member) => member.handle));
  const removed = b.state.order.filter((handle) => !handles.has(handle));
  const before = { ...b.state.members };
  const copies: string[] = [];
  for (const handle of removed) {
    const old = before[handle]!;
    // A save takes only a pool's copy with the crewmate; every crewmate's chat is archived.
    if (old.pool != null) requireRemovable(b, old);
    else {
      requireBetweenTurns(b, old);
      requireNotLanding(b, old);
    }
    discardUnfinishedTasks(b, handle);
    if (old.pool != null || old.kind !== "writer" || old.host === null) continue;
    if (old.lane?.state === "missing") continue;
    if (old.lane?.state !== "ready" || isCopyUnread(b.state, handle)) {
      copies.push(`@${handle}'s copy may still be on ${old.host}.`);
      continue;
    }
    copies.push(`@${handle}'s copy stays on ${old.host}.`);
    noteKeptCopy(b, handle, {
      displayName: old.displayName,
      host: old.host,
      files: null,
      commits: old.lane.stats?.ahead ?? 0,
    });
  }
  b.emit({
    _tag: "CrewApplied",
    definition: home,
    briefVersion: save.versions.brief,
    members: members.map((member) => {
      const pending = save.pending.includes(member.handle) ? { ...member, apply: choice } : member;
      // A new crewmate's conversation opens on the crew home as applied: it runs these versions.
      return before[member.handle] === undefined && pending.session.running === null
        ? {
            ...pending,
            session: {
              ...pending.session,
              running: { brief: save.versions.brief, job: pending.jobVersion },
            },
          }
        : pending;
    }),
    removed,
    at: b.now,
  });
  stopRunOfNobody(b);
  beforeCopies?.();
  for (const member of membersInOrder(b.state)) {
    const old = before[member.handle];
    if (
      old === undefined ||
      old.login !== member.login ||
      old.model !== member.model ||
      old.effort !== member.effort ||
      old.displayName !== member.displayName
    ) {
      assignAgent(b, member);
    }
    if (member.host !== null && b.state.hosts[member.host] === undefined) {
      b.emit({ _tag: "HostUpdated", host: member.host, set: {} });
    }
    if (old === undefined && member.kind === "writer") {
      if (member.host !== null) createLane(b, member);
      // A pool writer's copy is asked for only while its crew works: now, under a run on, unless
      // the run this press starts asked for it already.
      else if (isAtWork(b.state) && member.lane?.state === "unheld") acquireCopy(b, member);
    }
  }
  for (const handle of removed) {
    const old = before[handle];
    if (old !== undefined) {
      if (old.pool != null) removeLane(b, old, false);
      deliver(
        b,
        old,
        { _tag: "Archive" },
        {
          purpose: "archive",
          taskId: null,
          principal: b.envelope.principal,
          text: null,
        },
      );
    }
  }
  if (copies.length > 0) {
    b.emit({ _tag: "ErrorNoted", text: copies.join(" "), about: "crew" });
  }
  return save;
};

const crewmatesText = (definition: CrewDefinition): string | undefined =>
  renderCrewHome(definition).find((file) => file.path === CREWMATES_FILE)?.content;

/**
 * Whether a crew at rest stands on crewmates as they no longer are: another crew of the Mate
 * changed their account, model or name. One at work takes them as its next run starts.
 */
export const crewmatesMoved = (
  state: Pick<CrewState, "applied" | "run" | "starting">,
  home: CrewDefinition | undefined,
): boolean =>
  state.applied !== null &&
  home !== undefined &&
  !isAtWork(state) &&
  crewmatesText(state.applied.definition) !== crewmatesText(home);

/** A saved brief or job, applied as the person chose: at the next turn, now, or fresh. */
export const saveHome = (
  b: Builder,
  home: CrewDefinition,
  choice: "nextTurn" | "now" | "fresh",
): void => {
  const previous = b.state.applied!;
  const preview = versionsAfterSave(
    previous.definition,
    {
      brief: previous.briefVersion,
      jobs: Object.fromEntries(
        membersInOrder(b.state).map((member) => [member.handle, member.jobVersion]),
      ),
    },
    home,
  );
  // Which account a crewmate runs on is the crewmate's own, and the Mate's other crews change it too
  // (`crewmates.yaml`): a crew with no run going takes it, in a new conversation. Everything else a
  // fresh conversation would cut off waits for the person to say so.
  const asks = (handle: string) => {
    const moved = home.members.find((spec) => spec.handle === handle)!;
    const before = previous.definition.members.find((spec) => spec.handle === handle)!;
    const what = freshChange(before, moved);
    return what === "login" && runningRun(b.state) === undefined ? [] : [{ moved, what }];
  };
  const asked = choice === "fresh" ? [] : preview.freshOnly.flatMap(asks);
  if (asked.length > 0) {
    const names = asked.map(({ moved }) => moved.displayName).join(" and ");
    // V1's reason, which the section reads to offer *fresh*.
    throw new Rejected(
      "login-needs-fresh",
      `${names} changed since this crew last worked. Save the crew again in Edit crew, then start it`,
      { what: asked[0]!.what ?? "unknown", crewmate: asked[0]!.moved.displayName },
    );
  }
  const loginWas = new Map(membersInOrder(b.state).map(({ handle, login }) => [handle, login]));
  const save = applyHome(b, home, choice);
  const as = b.envelope.principal;
  const reached = [...save.pending, ...save.freshOnly];
  const change = {
    kind: b.state.applied!.briefVersion > previous.briefVersion ? "brief" : "job",
    version: b.state.applied!.briefVersion,
  } as const;
  for (const handle of reached) {
    const member = b.state.members[handle];
    if (member === undefined) continue;
    const rotation: RotationReason = save.freshOnly.includes(handle)
      ? "login-changed"
      : "prompt-changed";
    seam(b, member, { seam: "saved", apply: choice }, savedSeamWords(change, rotation, choice));
    if (choice === "nextTurn" && rotation === "prompt-changed") continue;
    const open = openTaskOf(b.state, handle);
    // On another account its conversation is a new one from this moment: a turn still running on the
    // old one has lost its tools, so it ends here and its work goes on there.
    const moves = loginWas.get(handle) !== member.login;
    const endsTurn = choice === "now" || moves;
    if (endsTurn && open?.state === "working" && !personStopped(open)) {
      b.emit({
        _tag: "CrewmateUpdated",
        handle,
        set: {
          carryOn: {
            why: moves
              ? "You run on another account now, so a new session goes on with your piece there."
              : "Your job or the crew's goal changed, so a new session goes on with your piece now.",
            // Carried on by the crew for whoever saved it (V1's AS_CREW).
            as: crewFor(as),
          },
        },
      });
    }
    if (isFree(b.state, handle)) {
      rotateSession(b, member, rotation, as);
      continue;
    }
    b.emit({ _tag: "CrewmateUpdated", handle, set: { rotateWhenFree: { reason: rotation, as } } });
    if (endsTurn && member.active !== null) {
      if (moves) {
        const active = { ...member.active, moves: true as const };
        b.emit({ _tag: "CrewmateUpdated", handle, set: { active } });
      }
      deliver(
        b,
        member,
        { _tag: "Stop", runId: member.active.runId },
        {
          purpose: "stop",
          taskId: null,
          principal: as,
          text: null,
        },
      );
    }
  }
};
