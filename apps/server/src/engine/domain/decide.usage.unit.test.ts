import * as NodeServices from "@effect/platform-node/NodeServices";
import { HostProcessPlatform } from "@t3tools/shared/hostProcess";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import {
  claudeCredentialFingerprint,
  keptClaudeFingerprint,
} from "../../provider/Layers/claudeUsageCredential.ts";
import * as DateTime from "effect/DateTime";
import { assert, it } from "@effect/vitest";
import { expect } from "vite-plus/test";
import { BootId, ConversationId, wakeId } from "@t3tools/contracts";
import type { Command } from "./command.ts";
import type { ConversationState } from "./state.ts";
import {
  T,
  T0,
  atWork,
  ended,
  fired,
  opened,
  play,
  prepared,
  r,
  running,
  send,
  settled,
  signal,
  stop,
} from "../testing/scene.ts";

const MINUTE = 60_000;
const bo = { kind: "person", subject: "bo" } as const;
const conversation = ConversationId.make("mate");
const resumeOf = (n: number) => wakeId(conversation, "usage-resume", r(n));
const probeOf = (n: number) => wakeId(conversation, "usage-probe", r(n));
const sentTurn = (run: number) =>
  settled(r(run), "provider.send", { kind: "ok", value: { providerTurnId: `t${run}` } });
const closed = settled("s1", "session.close", { kind: "ok" });
/** A signal of the session opened after the first. */
const onSecond = (told: Command) => ({ ...told, sessionId: "s2" }) as Command;
const proofRunning = [send("go"), prepared(1), opened(1), sentTurn(1), atWork(1)];
const limited = [
  ...running,
  atWork(1),
  signal({ kind: "usage-limit", resetsAt: T0 + 60 * MINUTE }),
];
const unknownLimit = signal({ kind: "usage-limit", resetsAt: null });
const reset = T0 + 24 * 60 * MINUTE;
const pausedOn = [
  ...proofRunning,
  signal({ kind: "usage-limit", resetsAt: reset, credentialFingerprint: "A" }),
];
const held = [...pausedOn, send("still there?")];
const usage = (
  windows: ReadonlyArray<{ readonly usedPercent: number; readonly resetsAt: number | null }>,
  checkedAt = T0 + MINUTE,
  credentialFingerprint: string | null = "A",
) => ({
  command: {
    _tag: "ProviderUsage",
    usage: { checkedAt, windows, credentialFingerprint },
  } as Command,
  by: { kind: "engine" } as const,
  at: checkedAt,
});
const windowsWithRoom = usage([
  { usedPercent: 17, resetsAt: T0 + 3 * 60 * MINUTE },
  { usedPercent: 24, resetsAt: T0 + 4 * 24 * 60 * MINUTE },
]);
const shape = (state: ConversationState) => ({
  paused: state.pausedUntil,
  runs: Object.values(state.runs).map((run) => [
    run.ordinal,
    run.state,
    run.trigger.kind === "wake" ? run.trigger.cause : run.trigger.kind,
  ]),
});
const continued: Command = { _tag: "Continue" };

const parked = [
  send("Check the build"),
  prepared(1),
  opened(1),
  sentTurn(1),
  signal({ kind: "usage-limit", turn: T(1), resetsAt: reset, parks: true }),
  closed,
];
const lateBoot = {
  command: { _tag: "Recovered", bootId: BootId.make("boot"), cutEffects: [] },
  by: { kind: "engine" },
  at: reset + MINUTE,
} as const;
const lateWake = fired("usage-resume", r(1), lateBoot.at);

// witness: apps/server/src/engine/domain/decide.runs.ts | const held = paused(b.state) || → const held = (b.state.pausedUntil === "unknown" || (b.state.pausedUntil !== null && b.now < b.state.pausedUntil)) ||
it("ED-RESET-ORDER: An unread message goes first when the usage pause lifts, even after a restart past the reset", () => {
  const second = send("Check the logs too");
  for (const steps of [
    [...parked, second, lateBoot, lateWake],
    [...parked, second, lateWake, lateBoot],
    [...parked, { command: second, at: reset }, lateWake],
    [...parked, second, continued],
  ]) {
    const { state } = play(steps);
    expect([state.activeRunId, state.queue]).toEqual([r(3), [r(2)]]);
    expect(state.runs[r(3)]?.joins).toBe(r(1));
    const first = [...steps, prepared(3), opened(3, { session: "s2" })];
    expect(play(first).effects).toMatchObject([
      { kind: "provider.send", payload: { text: expect.stringContaining("Check the build") } },
    ]);
    const next = play([...first, sentTurn(3), atWork(3, "s2"), onSecond(ended(3)), prepared(2)]);
    expect(next.effects).toMatchObject([
      { kind: "provider.send", payload: { text: "Check the logs too" } },
    ]);
  }
});

// witness: apps/server/src/engine/domain/decide.step.ts | state.pausedUntil !== null → state.pausedUntil === "unknown"
it("ED52: A usage limit ends its run, schedules a wake at the provider's reset and holds later messages", () => {
  const scene = play([...running, signal({ kind: "usage-limit", resetsAt: T0 + 60 * MINUTE })]);
  expect(scene.state.runs[r(1)]).toMatchObject({
    end: { kind: "usage-limit" },
    endSource: "agent",
  });
  expect(scene.state.wakes[resumeOf(1)]?.dueAt).toBe(T0 + 60 * MINUTE);
  expect(scene.state.pausedUntil).toBe(T0 + 60 * MINUTE);
  expect(play([...limited, send("still there?")]).state.runs[r(2)]?.state).toBe("queued");
});

// witness: apps/server/src/engine/domain/decide.queue.ts | (!newerPersonMessage(state, wake) || → (newerPersonMessage(state, wake) ||
it("ED53: At the reset the limited work resumes as a run that joins the limited one and acts for its principal, unless a message sent during the limit goes first", () => {
  const resumed = play([...limited, fired("usage-resume", r(1), T0 + 60 * MINUTE)]);
  expect(resumed.state.runs[r(2)]).toMatchObject({
    state: "admitted",
    joins: r(1),
    trigger: { kind: "wake", cause: "usage-resume" },
    principal: { kind: "person", subject: "ana" },
  });
  expect(resumed.state.pausedUntil).toBeNull();
  const first = play([
    ...limited,
    { command: send("me first"), by: bo },
    fired("usage-resume", r(1), T0 + 60 * MINUTE),
  ]);
  expect(first.state.runs[r(2)]).toMatchObject({ state: "admitted", principal: bo });
  expect(first.state.runs[r(3)]).toBeUndefined();
  for (const steps of [
    [...held, lateBoot, lateWake],
    [...held, lateWake, lateBoot],
  ]) {
    const { state } = play(steps);
    expect([state.activeRunId, state.queue]).toEqual([r(2), []]);
    expect(state.runs[r(3)]).toBeUndefined();
  }
});

// witness: apps/server/src/engine/domain/decide.usage.ts | Math.min(2 * last, USAGE_PROBE_MAX_MS) → 2 * last
it("ED54: A usage limit whose reset is unknown holds queued work and is probed after 15 minutes, then twice as long, up to an hour; the person writing again lifts it", () => {
  const queued = play([...proofRunning, send("queued"), unknownLimit]);
  expect(queued.state.runs[r(1)]?.end?.kind).toBe("usage-limit");
  expect(queued.state.runs[r(2)]?.state).toBe("queued");
  const first = play([...proofRunning, unknownLimit]);
  expect(first.state.wakes[probeOf(1)]?.dueAt).toBe(T0 + 15 * MINUTE);
  const second = play([
    ...proofRunning,
    unknownLimit,
    fired("usage-probe", r(1), T0 + 15 * MINUTE),
    prepared(2),
    signal({ kind: "usage-limit", turn: T(2), resetsAt: null }),
  ]);
  expect(second.state.runs[r(2)]).toMatchObject({ joins: r(1), end: { kind: "usage-limit" } });
  expect(second.state.wakes[probeOf(2)]?.dueAt).toBe(T0 + 45 * MINUTE);
  const capped = play([
    ...proofRunning,
    unknownLimit,
    fired("usage-probe", r(1), T0 + 15 * MINUTE),
    prepared(2),
    signal({ kind: "usage-limit", turn: T(2), resetsAt: null }),
    fired("usage-probe", r(2), T0 + 45 * MINUTE),
    prepared(3),
    signal({ kind: "usage-limit", turn: T(3), resetsAt: null }),
    fired("usage-probe", r(3), T0 + 105 * MINUTE),
    prepared(4),
    signal({ kind: "usage-limit", turn: T(4), resetsAt: null }),
  ]);
  expect(capped.state.wakes[probeOf(4)]?.dueAt).toBe(T0 + 165 * MINUTE);
  const wrote = play([...proofRunning, unknownLimit, send("try again")]);
  expect({ run: wrote.state.runs[r(2)]?.state, paused: wrote.state.pausedUntil }).toEqual({
    run: "admitted",
    paused: null,
  });
  expect(wrote.state.wakes[probeOf(1)]).toBeUndefined();
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (b.state.pausedUntil !== "unknown" || probe === undefined) return; → if (b.state.pausedUntil === "unknown" || probe === undefined) return;
it("ED55: A reset learned later replaces the probe with a resume at that time", () => {
  const learned = T0 + 40 * MINUTE;
  const { state } = play([
    ...proofRunning,
    send("queued"),
    unknownLimit,
    signal({ kind: "usage-reset-known", resetsAt: learned }),
  ]);
  expect(state.wakes[probeOf(1)]).toBeUndefined();
  expect(state.wakes[resumeOf(1)]).toMatchObject({ dueAt: learned, joins: r(1) });
  expect({ queued: state.runs[r(2)]?.state, paused: state.pausedUntil }).toEqual({
    queued: "queued",
    paused: learned,
  });
});

// witness: apps/server/src/engine/domain/decide.usage.ts | limit.credentialFingerprint !== usage.credentialFingerprint → limit.credentialFingerprint !== usage.credentialFingerprint || usage.windows.every((window) => window.usedPercent < 100)
it("ED56: A fresh report for a changed credential releases held work; for the same credential it keeps the pause, even with room in every window", () => {
  const stillHeld = {
    paused: reset,
    runs: [
      [1, "ended", "person"],
      [2, "queued", "person"],
    ],
  };
  expect(shape(play([...held, usage([])]).state)).toEqual(stillHeld);
  expect(shape(play([...held, usage([], T0 - MINUTE, "B")]).state)).toEqual(stillHeld);
  expect(shape(play([...held, usage([], T0 + MINUTE, null)]).state)).toEqual(stillHeld);
  const admitted = {
    paused: null,
    runs: [
      [1, "ended", "person"],
      [2, "admitted", "person"],
    ],
  };
  expect(shape(play([...held, usage([], T0 + MINUTE, "B")]).state)).toEqual(admitted);
  expect(shape(play([...held, windowsWithRoom]).state)).toEqual(stillHeld);
  // A refusal on the newly admitted attempt belongs to B and names a new reset.
  const nextReset = reset + 60 * MINUTE;
  const refusedAgain = play([
    ...held,
    usage([], T0 + MINUTE, "B"),
    closed,
    prepared(2),
    opened(2, { session: "s2" }),
    sentTurn(2),
    onSecond(
      ended(2, {
        kind: "usage-limited",
        resetsAt: DateTime.formatIso(DateTime.makeUnsafe(nextReset)),
        credentialFingerprint: "B",
      }),
    ),
    send("after the second refusal"),
    usage([], T0 + 2 * MINUTE, "B"),
  ]).state;
  expect([refusedAgain.pausedUntil, refusedAgain.runs[r(3)]?.state]).toEqual([nextReset, "queued"]);
  // The run a limit refused is not tried again on a report: its resume waits for the reset.
  const refused = play([...pausedOn, windowsWithRoom]).state;
  expect(shape(refused)).toEqual({ paused: reset, runs: [[1, "ended", "person"]] });
  expect(refused.wakes[resumeOf(1)]?.dueAt).toBe(reset);
  expect(shape(play([...held, usage([{ usedPercent: 99, resetsAt: reset }])]).state)).toEqual(
    stillHeld,
  );
  expect(
    shape(play([...held, usage([{ usedPercent: 100, resetsAt: T0 + 3 * 60 * MINUTE }])]).state),
  ).toEqual(stillHeld);
  expect(
    shape(
      play([
        ...held,
        usage([{ usedPercent: 24, resetsAt: T0 + 4 * 24 * 60 * MINUTE }], T0 - MINUTE),
      ]).state,
    ),
  ).toEqual(stillHeld);
});

// witness: apps/server/src/provider/Layers/claudeUsageCredential.ts | account.email?.trim() → account.subscriptionType?.trim()
it.effect(
  "ED113: Refreshing a Claude subscription token keeps held work paused, while signing in with a different subscription lets it try once",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const homePath = yield* fs.makeTempDirectoryScoped();
      const credentials = path.join(homePath, ".credentials.json");
      const login = (email: string) =>
        claudeCredentialFingerprint(
          { email, tokenSource: "claude.ai", subscriptionType: "pro" },
          { homePath },
          {},
          undefined,
        );

      yield* fs.writeFileString(credentials, '{"claudeAiOauth":{"accessToken":"before-refresh"}}');
      const original = yield* login("a@example.test");
      if (original === undefined) return assert.fail("The subscription login has no fingerprint");
      const heldWork = [
        ...proofRunning,
        signal({ kind: "usage-limit", resetsAt: reset, credentialFingerprint: original }),
        send("held"),
      ];
      const afterProbe = (fingerprint: string | undefined) =>
        play([...heldWork, usage([], T0 + MINUTE, fingerprint ?? null)]).state;
      yield* fs.writeFileString(credentials, '{"claudeAiOauth":{"accessToken":"after-refresh"}}');
      const refreshed = afterProbe(yield* login("a@example.test"));
      expect([refreshed.pausedUntil, refreshed.runs[r(2)]?.state]).toEqual([reset, "queued"]);

      const switched = afterProbe(yield* login("b@example.test"));
      expect([switched.pausedUntil, switched.runs[r(2)]?.state]).toEqual([null, "admitted"]);
    }).pipe(
      Effect.provideService(HostProcessPlatform, "win32"),
      Effect.provide(NodeServices.layer),
    ),
);

// witness: apps/server/src/provider/Layers/claudeUsageCredential.ts | : ["CLAUDE_CODE_OAUTH_TOKEN", "claude.ai"] → : ["claude.ai"]
it.effect(
  "ED-KEPT-LOGIN: An answer kept over a restart names the login it was read under, a subscription, a token or a key, as a probe names it; breaks: the first limit after a restart names no login, and the refused message is tried on the same used-up plan again",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const homePath = yield* fs.makeTempDirectoryScoped();
      const names = (
        auth: { readonly email?: string; readonly type?: string },
        tokenSource: string,
        environment: NodeJS.ProcessEnv,
      ) =>
        Effect.all([
          keptClaudeFingerprint(
            { status: "authenticated", ...auth },
            { homePath },
            environment,
            undefined,
          ),
          claudeCredentialFingerprint(
            { tokenSource, ...(auth.email === undefined ? {} : { email: auth.email }) },
            { homePath },
            environment,
            undefined,
          ),
        ]);
      for (const [auth, source, environment] of [
        [{ email: "a@example.test", type: "max" }, "claude.ai", {}],
        [{}, "CLAUDE_CODE_OAUTH_TOKEN", { CLAUDE_CODE_OAUTH_TOKEN: "one" }],
        [{ type: "apiKey" }, "ANTHROPIC_API_KEY", { ANTHROPIC_API_KEY: "two" }],
      ] as const) {
        const [kept, probed] = yield* names(auth, source, environment);
        assert.isDefined(probed);
        assert.equal(kept, probed);
      }
      const [unnamed] = yield* names({ type: "max" }, "claude.ai", {});
      assert.isUndefined(unnamed);
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/engine/domain/decide.usage.ts | if (!paused(b.state)) return admitNext(b); → if (paused(b.state)) return admitNext(b);
it("ED57: Continue during a usage limit tries the provider now, sending a held message first", () => {
  expect(shape(play([...pausedOn, continued]).state)).toEqual({
    paused: null,
    runs: [
      [1, "ended", "person"],
      [2, "admitted", "usage-resume"],
    ],
  });
  expect(shape(play([...held, continued]).state)).toEqual({
    paused: null,
    runs: [
      [1, "ended", "person"],
      [2, "admitted", "person"],
    ],
  });
});

// witness: apps/server/src/engine/domain/decide.usage.ts | usage.credentialFingerprint !== null && → usage.credentialFingerprint !== null && limit.credentialFingerprint !== null &&
it("ED-LIMIT-UNNAMED: A usage limit whose login nobody had read lets the held messages try once, on the first later report that names a login; refused again it holds for that login, and another account sends each message once; breaks: two messages sent at a limit just after a restart stay Queued after the person signs in with an account that works", () => {
  const unnamed = [
    ...proofRunning,
    signal({ kind: "usage-limit", resetsAt: reset }),
    send("still there?"),
  ];
  expect(shape(play([...unnamed, usage([], T0 + MINUTE, null)]).state).paused).toBe(reset);
  expect(shape(play([...unnamed, usage([], T0 - MINUTE, "A")]).state).paused).toBe(reset);
  const refused = [
    ...unnamed,
    usage([], T0 + MINUTE, "A"),
    closed,
    prepared(2),
    opened(2, { session: "s2" }),
    sentTurn(2),
    onSecond(
      ended(2, {
        kind: "usage-limited",
        resetsAt: DateTime.formatIso(DateTime.makeUnsafe(reset)),
        credentialFingerprint: "A",
      }),
    ),
    send("and this"),
    usage([], T0 + 2 * MINUTE, "A"),
  ];
  expect(shape(play(refused).state)).toEqual({
    paused: reset,
    runs: [
      [1, "ended", "person"],
      [2, "ended", "person"],
      [3, "queued", "person"],
    ],
  });
  const switched = play([...refused, usage([], T0 + 3 * MINUTE, "B")]).state;
  // The refused message first, what was sent since behind it.
  expect([switched.pausedUntil, switched.queue]).toEqual([null, [r(3)]]);
  expect(switched.runs[r(4)]).toMatchObject({ state: "admitted", joins: r(2) });
});

const claude = {
  instanceId: "claude",
  driver: "claudeAgent",
  model: "opus",
  profile: { kind: "mate" },
} as const;

// witness: apps/server/src/engine/domain/decide.runs.ts | paused(state) || crewCarriesOn(state) → crewCarriesOn(state)
it("ED-RESET-WRITING: Writing after a reset opens no session while the usage wake still waits to fire", () => {
  const writing = { command: { _tag: "PrepareSession" }, at: reset + MINUTE } as const;
  const assigned: Command = { _tag: "AssignAgent", agent: claude };
  expect(play([assigned, ...parked, writing]).effects).toEqual([]);
});

// witness: apps/server/src/engine/domain/decide.ts | if (command.on !== undefined) chooseAgent → if (command.on === undefined) chooseAgent
it("ED-CONTINUEON: Continue on another agent during a usage limit picks that agent and tries it now, in one step: the limited work goes on there; breaks: the pause's Continue on another agent switched the agent and continued as two presses of the page, so a closed tab between them left the agent switched and the work held", () => {
  const assigned: Command = { _tag: "AssignAgent", agent: claude };
  const on: Command = {
    _tag: "Continue",
    on: { instanceId: "codex", driver: "codex", model: "gpt", resumes: false },
  };
  const { state, events } = play([assigned, ...pausedOn, on]);
  expect(state.agent).toMatchObject({ instanceId: "codex", driver: "codex", model: "gpt" });
  expect(events.map((event) => event._tag).slice(0, 2)).toEqual([
    "AgentAssigned",
    "UsagePauseLifted",
  ]);
  expect(shape(state)).toEqual({
    paused: null,
    runs: [
      [1, "ended", "person"],
      [2, "admitted", "usage-resume"],
    ],
  });
});

// witness: apps/server/src/engine/domain/decide.send.ts | (b.state.pausedUntil === "unknown" || pickedAnother) → (b.state.pausedUntil === "unknown")
it("ED-LIMIT-PICKED: A message sent with another agent picked during a usage limit goes to that agent now, after what waits; the same agent keeps waiting; breaks: a message to Codex waits until tomorrow for Claude's plan to renew", () => {
  const assigned: Command = { _tag: "AssignAgent", agent: claude };
  const to = (instanceId: string): Command => ({
    _tag: "Send",
    text: "go on here",
    settings: { on: { instanceId, driver: instanceId, model: "gpt", resumes: false } },
  });
  const picked = play([assigned, ...pausedOn, to("codex")]).state;
  expect([picked.agent?.instanceId, picked.pausedUntil]).toEqual(["codex", null]);
  expect(play([assigned, ...pausedOn, to("claude")]).state.pausedUntil).toBe(reset);
});

// witness: apps/server/src/engine/domain/decide.send.ts | agentAtLimit(b.state) ?? b.state.agent?.instanceId → b.state.agent?.instanceId
it("ED-LIMIT-PICKED-BEFORE: A message goes at once also where the other login was picked before it was written, and waits again once the one at its limit is picked back; breaks: a person signs in with a second account during a limit, picks it, writes, and the message waits for the first account's reset", () => {
  const login = (instanceId: string): Command => ({
    _tag: "AssignAgent",
    agent: { ...claude, instanceId },
  });
  const wrote = (...picks: ReadonlyArray<Command>) =>
    play([login("claude"), ...pausedOn, ...picks, send("go on here")]).state;
  const picked = wrote(login("claude-second"));
  expect([picked.pausedUntil, picked.runs[r(2)]?.state]).toEqual([null, "admitted"]);
  expect(wrote(login("claude-second"), login("claude")).pausedUntil).toBe(reset);
  // Hit in a turn the agent started itself, which no admission prepared.
  const ownLimited = [
    ...proofRunning,
    ended(1),
    signal({ kind: "turn-started", turn: T(9), origin: "self", providerTurnId: "own-1" }),
    signal({ kind: "usage-limit", resetsAt: reset, credentialFingerprint: "A" }),
  ];
  const own = play([login("claude"), ...ownLimited]).state;
  expect([own.pausedUntil, own.runs[r(2)]?.preparedFor]).toEqual([reset, null]);
  const went = play([
    login("claude"),
    ...ownLimited,
    login("claude-second"),
    send("go on here"),
  ]).state;
  expect([went.pausedUntil, went.runs[r(3)]?.state]).toEqual([null, "admitted"]);
});

// witness: apps/server/src/engine/domain/decide.usage.ts | if (!paused(b.state)) return admitNext(b); → if (!paused(b.state)) return;
it("ED-PICKED-GOES: A message sent with another agent picked goes at once when no usage limit holds the conversation; breaks: it stays queued behind nothing, until the server restarts or the person writes again", () => {
  const assigned: Command = { _tag: "AssignAgent", agent: claude };
  const picked: Command = {
    _tag: "Send",
    text: "go on here",
    settings: { on: { instanceId: "codex", driver: "codex", model: "gpt", resumes: false } },
  };
  const at = (steps: Parameters<typeof play>[0], run: number) => {
    const { state } = play([assigned, ...steps]);
    return [state.agent?.instanceId, state.runs[r(run)]?.state, state.queue];
  };
  const goes = ["codex", "admitted", []];
  const rested = [...proofRunning, ended(1)];
  expect(at([picked], 1)).toEqual(goes);
  expect(at([...rested, picked], 2)).toEqual(goes);
  expect(at([...rested, fired("session-idle", "s1", T0 + 30 * MINUTE), closed, picked], 2)).toEqual(
    goes,
  );
  // A limit of the agent they left, its reset known or not, holds nothing of it.
  expect(at([...pausedOn, picked], 2)).toEqual(goes);
  expect(at([...proofRunning, unknownLimit, picked], 2)).toEqual(goes);
  // Behind a turn that runs it waits, and goes as that turn ends.
  expect(at([...proofRunning, picked], 2)).toEqual(["codex", "queued", [r(2)]]);
  expect(at([...proofRunning, picked, ended(1)], 2)).toEqual(goes);
});

// witness: apps/server/src/engine/domain/decide.send.ts | if (!isLive(run) || run.sessionId === null) { → if (!isLive(run) && run.sessionId !== null) {
it("ED58: A held message withdrawn ends stopped, unsent, and the next held message moves up", () => {
  const { state } = play([...held, send("and this"), stop(2)]);
  expect(state.runs[r(2)]).toMatchObject({ end: { kind: "stopped" }, endSource: "stop-asked" });
  expect(state.runs[r(2)]?.startedAt ?? null).toBeNull();
  expect(state.queue).toEqual([r(3)]);
  const resumed = play([...held, send("and this"), stop(2), continued]);
  expect(resumed.state.runs[r(3)]?.state).toBe("admitted");
});

// witness: apps/server/src/engine/domain/decide.signals.ts | if (signal.parks === true → if (signal.parks !== true
it("ED59: A usage limit that parks its turn closes the session; the resume opens a new one", () => {
  const at = T0 + 60 * MINUTE;
  const parks = signal({ kind: "usage-limit", turn: T(1), resetsAt: at, parks: true });
  const scene = play([...running, parks]);
  expect(scene.effects.map((effect) => effect.kind)).toEqual(["session.close"]);
  const resumed = play([
    ...running,
    parks,
    settled("s1", "session.close", { kind: "ok" }),
    fired("usage-resume", r(1), at),
    prepared(2),
  ]);
  expect(resumed.effects).toMatchObject([
    { kind: "session.open", payload: { resume: "native-1" } },
  ]);
});

// witness: apps/server/src/engine/domain/decide.ts | closeSession(b, "usage-limit"); → void 0;
it("ED-LIMIT-OLD-SESSION: When another account lifts a usage limit, a session still open from the account that met it closes first, and the held message goes once, on the next session; breaks: Codex, whose process keeps the account it started with, answers the message with the old account's limit again", () => {
  const met = [
    ...proofRunning,
    ended(1, {
      kind: "usage-limited",
      resetsAt: DateTime.formatIso(DateTime.makeUnsafe(reset)),
      credentialFingerprint: "A",
    }),
    send("still there?"),
  ];
  expect(play(met).state).toMatchObject({ pausedUntil: reset, closing: null });
  expect(play([...met, usage([], T0 + MINUTE, "A")]).effects).toEqual([]);
  const lifted = [...met, usage([], T0 + MINUTE, "B"), prepared(2)];
  expect(play(lifted.slice(0, -1)).effects.map((effect) => effect.kind)).toContain("session.close");
  const next = [...lifted, settled("s1", "session.close", { kind: "ok" })];
  expect(play(next).effects).toMatchObject([
    { kind: "session.open", payload: { resume: "native-1" } },
  ]);
  const gone = play([...next, opened(2, { session: "s2" })]);
  expect(gone.effects).toMatchObject([{ kind: "provider.send" }]);
  expect(gone.state).toMatchObject({ activeRunId: r(2), queue: [], pausedUntil: null });
});

// witness: apps/server/src/engine/domain/decide.runs.ts | const held = paused(b.state) || b.state.heldBy !== null || b.state.archived; → const held = paused(b.state) || Object.keys(b.state.requests).length > 0;
it("ED-CONTINUE-UNDER-ASK: Continue during a usage limit goes on at once while something is asked of the person, and leaves the ask open; breaks: work the limit holds waits for an answer that has nothing to do with it", () => {
  const value = {
    kind: "vault",
    key: "SMTP_PASSWORD",
    scope: { kind: "shared" },
    sensitive: true,
    reason: "Mail goes out through it.",
  } as const;
  const asks = [
    { ask: value },
    { ask: { kind: "question", questions: [], dismissible: true } },
    { ask: { kind: "question", questions: [], dismissible: false }, byHelper: true },
  ] as const;
  for (const [index, each] of asks.entries()) {
    const { state } = play([
      ...proofRunning,
      signal({ kind: "request-opened", turn: T(1), key: `ask-${index}`, ...each }),
      signal({ kind: "usage-limit", resetsAt: reset, credentialFingerprint: "A" }),
      send("and this"),
      continued,
    ]);
    expect(state.pausedUntil, each.ask.kind).toBeNull();
    expect(state.activeRunId, each.ask.kind).toBe(r(2));
    expect(Object.keys(state.requests), each.ask.kind).toHaveLength(1);
  }
});
