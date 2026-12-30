import { expect, it } from "vite-plus/test";
import {
  BootId,
  CommandId,
  ConversationId,
  SessionId,
  effectId,
  runId,
  type EffectOutcome,
  type KnownEngineEvent,
  type LeaseReleaseTarget,
  type Principal,
  type ThreadLease,
  type TurnHandle,
} from "@t3tools/contracts";

import type { Command, Decision, EffectDraft, ProviderSignal } from "./command.ts";
import { decide } from "./decide.ts";
import { fold, stampEvents } from "./evolve.ts";
import { initialState, type ConversationState } from "./state.ts";

const conversation = ConversationId.make("mate");
const engine: Principal = { kind: "engine" };
const ana: Principal = { kind: "person", subject: "ana" };
const T0 = 1_000_000_000;
const r = (n: number) => runId(conversation, n);
const turn = (n: number) => r(n) as string as TurnHandle;
const s1 = SessionId.make("s1");

const webpool3 = {
  alias: "webpool-3",
  pool: "webpool",
  branch: "feat-x",
  acquiredAt: "2026-12-02T09:00:00Z",
} satisfies ThreadLease;
const webpool4 = {
  alias: "webpool-4",
  pool: "webpool",
  branch: "feat-y",
  acquiredAt: "2026-12-02T09:20:00Z",
} satisfies ThreadLease;
const webpool5: ThreadLease = { alias: "webpool-5", pool: "webpool", branch: "feat-z" };
const webpool6: ThreadLease = { alias: "webpool-6", pool: "webpool", branch: "feat-w" };

interface Scene {
  readonly state: ConversationState;
  readonly decision: Decision;
  readonly events: ReadonlyArray<KnownEngineEvent>;
  readonly effects: ReadonlyArray<EffectDraft>;
}

/** Decides one command from a scene's state under a literal clock and folds what it emits. */
const step = (state: ConversationState, command: Command, id: string): Scene => {
  const envelope = {
    commandId: CommandId.make(id),
    conversationId: conversation,
    principal: command._tag === "Send" ? ana : engine,
    command,
  };
  const decision = decide(state, envelope, T0);
  const events =
    decision._tag === "Accept"
      ? stampEvents(state.headSeq, envelope, decision.step.events, T0)
      : [];
  return {
    state: fold(state, events),
    decision,
    events,
    effects: decision._tag === "Accept" ? decision.step.effects : [],
  };
};

/** Plays commands from a fresh conversation; the scene is the last one's. */
const play = (steps: ReadonlyArray<Command>): Scene => {
  let scene: Scene | undefined;
  steps.forEach((command, index) => {
    scene = step(scene?.state ?? initialState(conversation), command, `c${index}`);
  });
  return scene!;
};
const playFrom = (scene: Scene, command: Command): Scene =>
  step(scene.state, command, `settle-${scene.state.headSeq}`);

const send = (text = "hello"): Command => ({ _tag: "Send", text });
const opened = (run: number): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(r(run), "session.open", 1),
  outcome: {
    kind: "ok",
    value: {
      sessionId: "s1",
      driver: "claude",
      model: null,
      nativeRef: "native-1",
      capabilities: { steer: false, selfTurns: true },
    },
  },
});
const prepared = (run: number): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(r(run), "run.prepare", 1),
  outcome: { kind: "ok" },
});
const sent = (run: number): Command => ({
  _tag: "EffectSettled",
  effectId: effectId(r(run), "provider.send", 1),
  outcome: { kind: "ok" },
});
const signal = (...signals: ReadonlyArray<ProviderSignal>): Command => ({
  _tag: "ProviderSignals",
  sessionId: s1,
  signals,
});
const ended = (n = 1): Command =>
  signal({ kind: "turn-ended", turn: turn(n), outcome: { kind: "completed" }, source: "agent" });

const bind = (lease: ThreadLease): Command => ({ _tag: "BindLease", lease });
const released = (alias: string): Command => ({ _tag: "UnbindLease", ended: alias });
const archive: Command = { _tag: "Archive" };
const releaseOf = (scene: Scene) =>
  scene.effects.filter((effect) => effect.kind === "lease.release");
/** The release an archive asked for settles with what zcp answered. */
const settled = (scene: Scene, alias: string, outcome: EffectOutcome): Command => ({
  _tag: "EffectSettled",
  effectId: releaseOf(scene).find(({ payload }) => (payload as LeaseReleaseTarget).alias === alias)!
    .effectId,
  outcome,
});
const receipt = (scene: Scene) =>
  scene.events.find((event) => event._tag === "LeaseReleaseSettled");

/** A brief of a task the person took from the Board. */
const brief = (taskId: string): Command => ({
  _tag: "Send",
  text: "Cache the menu.",
  from: {
    kind: "task",
    taskId,
    source: {
      kind: "conversation",
      putBy: "ben",
      mateProjectId: "mate-ben",
      conversationId: "ben-chat",
      title: "Cache the menu",
    },
  },
});
/** The agent started a turn of its own after the run before it ended. */
const ownTurn: Command = signal({
  kind: "turn-started",
  turn: "own" as TurnHandle,
  origin: "self",
  providerTurnId: "own-1",
});

// witness: apps/server/src/engine/domain/decide.lease.ts | const taskId = command.task === undefined ? taskActedFor(b.state, run) : command.task; → const taskId = command.task === undefined ? null : command.task;
it("ED154: Every lease the conversation's agent acquires binds the conversation beside the ones it holds, each with the task whose run acquired it — the taken brief of the run under way, or of the run the agent's own turn carries on — and none while no taken task's run is under way; a lease bound already binds nothing again; breaks: a lease the agent acquires for a second task is ignored and that task's change is never linked to it", () => {
  const working = play([
    bind(webpool3),
    brief("task-7"),
    prepared(1),
    opened(1),
    sent(1),
    bind(webpool4),
    ended(1),
    signal({
      kind: "work-upserted",
      work: "checks",
      origin: turn(1),
      workKind: "shell",
      status: "completed",
      betweenTurns: true,
    }),
    ownTurn,
    bind(webpool5),
    signal({
      kind: "turn-ended",
      turn: "own" as TurnHandle,
      outcome: { kind: "completed" },
      source: "agent",
    }),
    bind(webpool6),
  ]);
  const again = playFrom(working, bind(webpool4));
  expect({ leases: working.state.leases, again: again.events }).toEqual({
    leases: [
      { lease: webpool3, taskId: null },
      { lease: webpool4, taskId: "task-7" },
      { lease: webpool5, taskId: "task-7" },
      { lease: webpool6, taskId: null },
    ],
    again: [],
  });
});

// witness: apps/server/src/engine/domain/decide.ts | if (b.state.leases.some(({ lease }) => lease.alias === command.ended)) { → if (b.state.leases.length > 0) {
it("ED6: A release of its own lease unbinds the conversation; a release of another lease does not", () => {
  const other = play([bind(webpool3), released("webpool-4")]);
  expect(other.events).toEqual([]);
  expect(other.state.leases).toEqual([{ lease: webpool3, taskId: null }]);
  expect(play([bind(webpool3), released("webpool-3")]).state.leases).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | for (const { lease } of b.state.leases) { → for (const { lease } of b.state.leases.slice(0, 1)) {
it("ED155: An archive asks to release every bound holding, including each task's and a holding without a branch; breaks: archiving leaves a second Draft leased", () => {
  const boundWithoutBranch = { ...webpool3, branch: null };
  const taskDraft: Command = { _tag: "BindLease", lease: webpool4, task: "task-7" };
  const payloads = (scene: Scene) => releaseOf(scene).map((effect) => effect.payload);
  expect(payloads(play([bind(boundWithoutBranch), taskDraft, archive]))).toEqual([
    { alias: "webpool-3", branch: null, acquiredAt: "2026-12-02T09:00:00Z" },
    { alias: "webpool-4", branch: "feat-y", acquiredAt: "2026-12-02T09:20:00Z" },
  ]);
  expect(
    payloads(play([bind(boundWithoutBranch), taskDraft, released("webpool-3"), archive])),
  ).toEqual([{ alias: "webpool-4", branch: "feat-y", acquiredAt: "2026-12-02T09:20:00Z" }]);
});

// witness: apps/server/src/engine/domain/evolve.ts | return { ...state, leases: [...kept, → return { ...state, lastNativeRef: null, leases: [...kept,
it("ED7: A lease bound or unbound between sessions keeps the agent's conversation where it works: the next session resumes it and names no lease", () => {
  // zcp keeps its state in the session's working directory: a lease never moves the agent's sessions.
  const nextOpen = (before: ReadonlyArray<Command>, after: ReadonlyArray<Command>) =>
    play([
      ...before,
      send(),
      prepared(1),
      opened(1),
      sent(1),
      ended(1),
      signal({ kind: "session-exited", reason: "idle" }),
      ...after,
      send(),
      prepared(2),
    ]).effects.find((effect) => effect.kind === "session.open")?.payload;
  const bound = nextOpen([], [bind(webpool3)]);
  expect(bound).toMatchObject({ resume: "native-1", generation: 1 });
  expect(bound).not.toHaveProperty("fresh");
  expect(bound).not.toHaveProperty("lease");
  const unbound = nextOpen([bind(webpool3)], [released("webpool-3")]);
  expect(unbound).toMatchObject({ resume: "native-1", generation: 1 });
  expect(unbound).not.toHaveProperty("fresh");
  expect(unbound).not.toHaveProperty("lease");
});

// witness: apps/server/src/engine/domain/decide.lease.ts | if (pending.some(({ leaseRelease }) => leaseRelease && sameHolding(leaseRelease, lease))) { → if (false && pending.some(({ leaseRelease }) => leaseRelease && sameHolding(leaseRelease, lease))) {
it("ED8: Archiving again while a holding's release is in flight keeps the request and asks only for newly bound holdings", () => {
  expect(releaseOf(play([archive]))).toEqual([]);
  expect(releaseOf(play([bind(webpool3), archive, archive]))).toEqual([]);
  const asked = play([bind(webpool3), archive]);
  const reopened = playFrom(asked, { _tag: "Unarchive" });
  const withNewDraft = playFrom(reopened, bind(webpool4));
  expect(releaseOf(playFrom(withNewDraft, archive)).map((effect) => effect.payload)).toEqual([
    { alias: "webpool-4", branch: "feat-y", acquiredAt: "2026-12-02T09:20:00Z" },
  ]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | result.outcome === "released" && → result.outcome === "released" && result.leases.length > 0 &&
it("ED9: A successful release, including a holding already ended in zcp, unbinds that holding and records its receipt", () => {
  const asked = play([bind(webpool3), bind(webpool4), archive]);
  for (const leases of [[], [{ lease: "webpool-4", outcome: "kept-warm" }]]) {
    const result = { outcome: "released", leases };
    const scene = playFrom(asked, settled(asked, "webpool-4", { kind: "ok", value: result }));
    expect(receipt(scene)).toMatchObject({
      alias: "webpool-4",
      acquiredAt: "2026-12-02T09:20:00Z",
      branch: "feat-y",
      result,
    });
    expect(scene.state.leases).toEqual([{ lease: webpool3, taskId: null }]);
  }
});

const refusedWith = (...leases: ReadonlyArray<unknown>) => ({ outcome: "refused", leases });
const ownWork = {
  lease: "webpool-4",
  unsaved: { files: ["src/app.ts", "src/menu.ts"], commits: ["abc1234 wip"] },
};
const webpool4Release = {
  alias: "webpool-4",
  branch: "feat-y",
  acquiredAt: "2026-12-02T09:20:00Z",
};
const siblingWork = { lease: "webpool-3", unsaved: { files: ["README.md"], commits: [] } };

// witness: apps/server/src/engine/domain/evolve.ts | (left) => left.lease === alias → () => true
it("ED10: A release zcp refused or failed keeps the binding with what zcp said its copy still holds, a copy zcp gave no reason for as unread, and a withdrawn one keeps it as it was", () => {
  const asked = play([bind(webpool3), bind(webpool4), archive]);
  const nothing = { files: 0, commits: 0, sessions: 0 };
  for (const { answer, kept } of [
    { answer: refusedWith(siblingWork, ownWork), kept: { files: 2, commits: 1, sessions: 0 } },
    {
      answer: refusedWith({ lease: "webpool-4", inUse: { sessions: 2 } }),
      kept: { ...nothing, sessions: 2 },
    },
    { answer: refusedWith(siblingWork), kept: { ...nothing, unread: true } },
    {
      answer: { outcome: "failed", reason: "zcp did not answer within 180 s" },
      kept: { ...nothing, unread: true },
    },
    { answer: { outcome: "withdrawn" }, kept: undefined },
  ]) {
    const scene = playFrom(asked, settled(asked, "webpool-4", { kind: "ok", value: answer }));
    expect(receipt(scene)).toMatchObject({ alias: "webpool-4", result: answer });
    expect(scene.state.leases).toEqual([
      { lease: webpool3, taskId: null },
      { lease: kept === undefined ? webpool4 : { ...webpool4, kept }, taskId: null },
    ]);
  }
});

// witness: apps/server/src/engine/domain/evolve.ts | if (!state.archived || event.result.outcome === "released") → if (event.result.outcome === "released")
it("ED-LEASEKEPT: A refused release leaves its reason on the bound copy and bringing the conversation back clears it, also when the answer comes after; breaks: an archived chat never says its copy holds unsaved work, or one brought back still says so", () => {
  const asked = play([bind(webpool4), archive]);
  const answer = settled(asked, "webpool-4", { kind: "ok", value: refusedWith(ownWork) });
  const back: Command = { _tag: "Unarchive" };
  const refused = playFrom(asked, answer);
  expect(refused.state.leases[0]?.lease.kept).toEqual({ files: 2, commits: 1, sessions: 0 });
  const bare = [{ lease: webpool4, taskId: null }];
  expect(playFrom(refused, back).state.leases).toEqual(bare);
  expect(playFrom(playFrom(asked, back), answer).state.leases).toEqual(bare);
});

// witness: apps/server/src/engine/domain/decide.sessions.ts | if (b.state.archived && kept !== undefined && kept.sessions > 0) → if (false)
it("ED-LEASEAFTERSESSION: Closing an archived chat's session, including on restart, retries a release blocked by sessions only once; breaks: the chat's idle agent keeps its copy forever", () => {
  const atRest = play([send(), prepared(1), opened(1), sent(1), bind(webpool4), ended(), archive]);
  const idle = signal({ kind: "session-exited", reason: "idle" });
  const restart: Command = { _tag: "Recovered", bootId: BootId.make("boot"), cutEffects: [] };
  const afterClose = (answer: unknown, close: Command) => {
    const refused = playFrom(atRest, settled(atRest, "webpool-4", { kind: "ok", value: answer }));
    const closed = playFrom(refused, close);
    expect(closed.state.session).toBeNull();
    expect(releaseOf(playFrom(closed, restart))).toEqual([]);
    return releaseOf(closed).map(({ payload }) => payload);
  };
  const busy = refusedWith({ lease: "webpool-4", inUse: { sessions: 1 } });
  for (const close of [idle, restart]) {
    expect(afterClose(busy, close)).toEqual([webpool4Release]);
    expect(afterClose(refusedWith(ownWork), close)).toEqual([]);
  }
  expect(releaseOf(playFrom(atRest, restart)), "the first release is still pending").toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | if (only !== undefined && !sameHolding(only, lease)) continue; → if (only !== undefined && sameHolding(only, lease)) continue;
it("ED-LEASEREARCHIVED: Archiving again renews only the withdrawn release, and a late acquisition asks only for its own release; breaks: a second copy triggers another release of work that zcp already refused", () => {
  const asked = play([bind(webpool3), bind(webpool4), archive]);
  const back = playFrom(asked, { _tag: "Unarchive" });
  const withdrawn = settled(asked, "webpool-4", { kind: "ok", value: { outcome: "withdrawn" } });
  const refused = playFrom(
    playFrom(back, archive),
    settled(asked, "webpool-3", { kind: "ok", value: refusedWith(siblingWork) }),
  );
  expect(releaseOf(playFrom(refused, withdrawn)).map((e) => e.payload)).toEqual([webpool4Release]);
  expect(releaseOf(playFrom(back, withdrawn))).toEqual([]);
  const transferred = playFrom(refused, released("webpool-4"));
  expect(releaseOf(playFrom(transferred, withdrawn))).toEqual([]);
  const late = playFrom(transferred, bind({ ...webpool4, acquiredAt: "2026-12-02T10:00:00Z" }));
  expect(releaseOf(late).map((e) => e.payload)).toEqual([
    { ...webpool4Release, acquiredAt: "2026-12-02T10:00:00Z" },
  ]);
  expect(releaseOf(playFrom(late, withdrawn))).toEqual([]);
});

// witness: apps/server/src/engine/domain/evolve.ts | bound.lease.alias === event.alias && bound.lease.acquiredAt === event.acquiredAt → bound.lease.alias === event.alias
it("ED-LEASEKEPTOLD: An old receipt says nothing of the alias's next copy; breaks: a new Draft's copy is said to hold the work of the one before it", () => {
  const started = play([bind(webpool3), archive]);
  const unbound = playFrom(playFrom(started, { _tag: "Unarchive" }), released("webpool-3"));
  const newHolding = { ...webpool3, acquiredAt: "2026-12-02T09:30:00Z" };
  const again = playFrom(playFrom(unbound, bind(newHolding)), archive);
  const answer = { ...ownWork, lease: "webpool-3" };
  const scene = playFrom(
    again,
    settled(started, "webpool-3", { kind: "ok", value: refusedWith(answer) }),
  );
  expect(scene.state.leases).toEqual([{ lease: newHolding, taskId: null }]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | a.alias === b.alias && a.acquiredAt === b.acquiredAt; → a.alias === b.alias;
it("ED178: An old release receipt leaves a new holding under the same alias bound; breaks: another Draft loses its binding when the pool reuses its alias", () => {
  const started = play([bind(webpool3), archive]);
  const reopened = playFrom(started, { _tag: "Unarchive" });
  const unbound = playFrom(reopened, released("webpool-3"));
  const newHolding = { ...webpool3, acquiredAt: "2026-12-02T09:30:00Z" };
  const rebound = playFrom(unbound, bind(newHolding));
  const result = { outcome: "released", leases: [] };
  const scene = playFrom(rebound, settled(started, "webpool-3", { kind: "ok", value: result }));
  expect(receipt(scene)).toMatchObject({ alias: "webpool-3", result });
  expect(scene.state.leases).toEqual([{ lease: newHolding, taskId: null }]);
});

// witness: apps/server/src/engine/domain/decide.effects.ts | if (effect.leaseRelease !== undefined) leaseReleaseSettled(b, effect.leaseRelease, outcome); → if (effect.leaseRelease !== undefined && outcome.kind === "ok") leaseReleaseSettled(b, effect.leaseRelease, outcome);
it("ED179: A failed release effect records the requested holding even after its binding ended; breaks: a second Draft gets another Draft's release failure", () => {
  const asked = play([bind(webpool3), bind(webpool4), archive]);
  const noLongerBound = playFrom(asked, released("webpool-4"));
  const scene = playFrom(
    noLongerBound,
    settled(asked, "webpool-4", { kind: "failed", reason: "unreadable record" }),
  );
  expect(receipt(scene)).toMatchObject({
    alias: "webpool-4",
    branch: "feat-y",
    result: { outcome: "failed", reason: "unreadable record" },
  });
  expect(scene.state.leases).toEqual([{ lease: webpool3, taskId: null }]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | if (b.state.archived && command.task !== undefined) return; → if (b.state.archived) return;
it("ED180: A newly acquired holding that arrives after archive gets a release request, and the archive adopts no replacement for a holding that ended", () => {
  const asked = play([bind(webpool3), archive]);
  const newDraft = playFrom(asked, bind(webpool4));
  expect(releaseOf(newDraft).map((effect) => effect.payload)).toEqual([
    { alias: "webpool-4", branch: "feat-y", acquiredAt: "2026-12-02T09:20:00Z" },
  ]);
  const sibling = playFrom(newDraft, { _tag: "BindLease", lease: webpool5, task: null });
  expect(sibling.state.leases.map(({ lease }) => lease.alias)).toEqual(["webpool-3", "webpool-4"]);
  expect(releaseOf(sibling)).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.lease.ts | (run.filed?.some((f) => f.providerTurnId === providerTurnId) ?? false), → false,
it("ED-LEASEFILED: A lease acquired in a turn the agent opened itself as another message was on its way binds the task of the run that turn was filed under, the run whose finished work it took up; breaks: the Draft the agent opens in that turn is linked to no task", () => {
  const selfTurning: Command = {
    _tag: "EffectSettled",
    effectId: effectId(r(1), "session.open", 1),
    outcome: {
      kind: "ok",
      value: {
        sessionId: "s1",
        driver: "claude",
        model: null,
        nativeRef: "native-1",
        capabilities: { steer: false, selfTurns: true },
      },
    },
  };
  const job = (status: "running" | "completed"): Command =>
    signal({
      kind: "work-upserted",
      work: "checks",
      origin: turn(1),
      workKind: "shell",
      status,
      title: "checks",
      ...(status === "completed" ? { betweenTurns: true as const } : {}),
    });
  const { state } = play([
    brief("task-7"),
    prepared(1),
    selfTurning,
    sent(1),
    job("running"),
    ended(1),
    job("completed"),
    send("next"),
    prepared(2),
    signal({
      kind: "turn-started",
      turn: "x1" as TurnHandle,
      origin: "self",
      providerTurnId: "x1",
    }),
    signal({ kind: "turn-started", turn: turn(2), origin: "engine", providerTurnId: "t2" }),
    { _tag: "BindLease", lease: webpool4, providerTurnId: "x1" },
  ]);
  expect(state.leases).toEqual([{ lease: webpool4, taskId: "task-7" }]);
});

// witness: apps/server/src/engine/domain/evolve.ts | : { ...run, filed: run.filed.filter((filed) => filed.turn !== event.turn) }, → : run,
it("ED-LEASELIVE: A turn filed under an ended run that then took a later message is that message's run's alone: a lease acquired in it binds the message's task, while it runs and once both runs have ended, though the run it was filed under came after; breaks: the Draft opened for one task is linked to the task whose finished work the turn had taken up", () => {
  const selfTurning: Command = {
    _tag: "EffectSettled",
    effectId: effectId(r(1), "session.open", 1),
    outcome: {
      kind: "ok",
      value: {
        sessionId: "s1",
        driver: "claude",
        model: null,
        nativeRef: "native-1",
        capabilities: { steer: false, selfTurns: true },
      },
    },
  };
  const shell = (work: string, origin: TurnHandle, status: "running" | "completed"): Command =>
    signal({
      kind: "work-upserted",
      work,
      origin,
      workKind: "shell",
      status,
      title: work,
      ...(status === "completed" ? { betweenTurns: true as const } : {}),
    });
  const own = (id: string): Command =>
    signal({ kind: "turn-started", turn: id as TurnHandle, origin: "self", providerTurnId: id });
  const s3 = "s3" as TurnHandle;
  const scene = play([
    brief("task-7"),
    prepared(1),
    selfTurning,
    sent(1),
    shell("checks", turn(1), "running"),
    ended(1),
    // Task 9's run is being admitted when task 7's checks finish: the agent's own turn on them
    // runs first, as run 3, and starts a build.
    brief("task-9"),
    shell("checks", turn(1), "completed"),
    own("s3"),
    shell("build", s3, "running"),
    signal({ kind: "turn-ended", turn: s3, outcome: { kind: "completed" }, source: "agent" }),
    // The build finishes while task 9's run is admitted again; its message goes on its way, the
    // agent's own turn on the build is filed under run 3, and the message goes into that turn.
    shell("build", s3, "completed"),
    prepared(2),
    own("x1"),
    {
      _tag: "EffectSettled",
      effectId: effectId(r(2), "provider.send", 1),
      outcome: { kind: "ok", value: { turn: "x1", providerTurnId: "x1" } },
    },
  ]);
  const { state } = scene;
  expect(state.runs[r(3)]).toMatchObject({ end: { kind: "completed" } });
  expect(state.runs[r(2)]).toMatchObject({ state: "running", providerTurnId: "x1" });
  const bind: Command = { _tag: "BindLease", lease: webpool4, providerTurnId: "x1" };
  expect(playFrom(scene, bind).state.leases).toEqual([{ lease: webpool4, taskId: "task-9" }]);
  const over = playFrom(
    scene,
    signal({
      kind: "turn-ended",
      turn: "x1" as TurnHandle,
      outcome: { kind: "completed" },
      source: "agent",
    }),
  );
  expect(over.state.runs[r(2)]).toMatchObject({ end: { kind: "completed" } });
  expect(playFrom(over, bind).state.leases).toEqual([{ lease: webpool4, taskId: "task-9" }]);
});
