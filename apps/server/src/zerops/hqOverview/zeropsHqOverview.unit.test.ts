import { expect, it } from "@effect/vitest";
import {
  ConversationRow,
  CrewSnapshot,
  OrchestrationThreadShell,
  ServerProvider,
  ZeropsAgentAuthSnapshot,
  type ZeropsLogin,
  ZeropsUserId,
  ServerSettingsError,
} from "@t3tools/contracts";
import {
  KeyLinkUp,
  linkFrameBytes,
  MATE_LINK_TEXT_MAX,
  MateOperator,
  MateOverview,
  type OverviewIdentity,
} from "@t3tools/shared/mateLink";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import type { ProviderProbeSnapshot } from "../../spi/providerInstances.ts";
import type { EngineChat } from "../engineOverview.ts";
import { zcpChangesProtocol, zcpPreviewsProtocol } from "../zeropsMateUpdateParse.ts";
import { heldRuns } from "../zeropsSetupSteps.ts";
import type { ZcpStatus } from "../ZeropsZcpStatus.ts";
import { parseZcpStatus } from "../ZeropsZcpStatus.ts";
import { mateOverviewFeed } from "./mateOverviewFeed.ts";
import { emptySummaryOutbox, summaryFrameOf } from "./summaryOutbox.ts";
import { mateOperatorOf, mateOverviewOf } from "./zeropsHqOverview.ts";

const decodeShell = Schema.decodeUnknownSync(OrchestrationThreadShell);
const decodeCrew = Schema.decodeUnknownSync(CrewSnapshot);
const decodeAuth = Schema.decodeUnknownSync(ZeropsAgentAuthSnapshot);
const decodeProvider = Schema.decodeUnknownSync(ServerProvider);
/** Every overview here must be one the link can send: decoded by the contract. */
const decodeOverview = Schema.decodeUnknownSync(MateOverview);
/** Every operator value here must be one the link can send. */
const decodeOperator = Schema.decodeUnknownSync(MateOperator);
const decodeRow = Schema.decodeUnknownSync(ConversationRow);
const linkWire = Schema.fromJsonString(KeyLinkUp);
const encodeFrame = Schema.encodeSync(linkWire);
const decodeFrame = Schema.decodeUnknownSync(linkWire);

/** An engine conversation's row, at rest unless `extra` says otherwise. */
const row = (id: string, extra: object = {}) =>
  decodeRow({
    conversationId: id,
    agent: null,
    revision: { environmentId: "env-1", epoch: 1, seq: 1 },
    state: { kind: "idle" },
    activeRunId: null,
    latestRun: null,
    subject: `Task ${id}`,
    snippet: null,
    at: 1_791_000_000_000,
    askedAt: null,
    ...extra,
  });

const chat = (
  id: string,
  extra: object = {},
  state: EngineChat["state"] = { kind: "idle" },
): EngineChat => ({
  state,
  shell: decodeShell({
    id,
    projectId: "project-1",
    title: id,
    modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5" },
    runtimeMode: "approval-required",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: "2026-10-01T00:00:00Z",
    updatedAt: "2026-10-01T00:00:00Z",
    session: null,
    latestUserMessageAt: null,
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    ...extra,
  }),
});

const APPROVAL = { kind: "waiting", on: "approval", words: null } satisfies EngineChat["state"];
const QUESTION = { kind: "waiting", on: "question", words: null } satisfies EngineChat["state"];
const WORKING = { kind: "working", waitsOnHelpers: false, since: 1 } satisfies EngineChat["state"];
const FAILED = { kind: "failed", errorLine: "boom" } satisfies EngineChat["state"];

const IDENTITY: OverviewIdentity = Schema.decodeUnknownSync(MateOverview.fields.identity)({
  environmentId: "env-1",
  serverVersion: "0.11.90",
});
const NO_LOGINS: ZeropsAgentAuthSnapshot = { available: true, agents: [] };

const CREW_OFF_SNAPSHOT: CrewSnapshot = {
  crewId: "main",
  crews: [],
  status: "off",
  seq: 0,
  crew: null,
  crewmates: [],
  hosts: [],
  board: { tasks: [] },
  run: null,
  attention: [],
  devHosts: [],
  landedNotDelivered: 0,
  lastError: null,
};

const overviewOf = (threads: ReadonlyArray<EngineChat>, crew: CrewSnapshot = CREW_OFF_SNAPSHOT) =>
  decodeOverview(
    mateOverviewOf({ identity: IDENTITY, threads, conversations: [], auth: NO_LOGINS, crew }),
  );

// witness: apps/server/src/zerops/hqOverview/mateOverviewFeed.ts | ...signInAnswer, → ...{},
it.effect(
  "HO44: The overview carries the Mate's observed sign-in answer and whether it can run without sign-in, leaving both absent on restart while the only seat is checking; breaks: a restart reports a sign-out or a real sign-out goes unreported",
  () =>
    Effect.gen(function* () {
      const provider = decodeProvider({
        instanceId: "opencode",
        driver: "opencode",
        enabled: true,
        installed: false,
        version: null,
        status: "warning",
        auth: { status: "unknown" },
        checkedAt: "2026-12-02T00:00:00Z",
        models: [],
      });
      const ready: ServerProvider = {
        ...provider,
        installed: true,
        status: "ready",
        auth: { status: "authenticated" },
        models: [
          { slug: "nebius/some-model", name: "Some model", isCustom: false, capabilities: null },
        ],
      };
      const starting = { provider, probe: "pending" } as const;
      const keyed = { provider: ready, probe: "answered" } as const;
      const noStandIn = {
        provider: { ...ready, models: [] },
        probe: "answered",
      } as const;
      const login = {
        id: "claude-work",
        agent: "claude-code",
        label: "Work",
        kind: "subscription",
        default: false,
        token: false,
        signedInBy: ZeropsUserId.make("user-1"),
      } as const;
      const signedIn = {
        ...login,
        state: "authorized",
        verification: { status: "authenticated" },
      } as const;
      const checking = {
        ...login,
        state: "registering",
        verification: { status: "checking" },
      } as const;
      const signedOut = {
        ...login,
        state: "not-authorized",
        verification: { status: "unauthenticated" },
      } as const;
      const usesOpenCode = { signIn: "not-needed", runsWithoutSignIn: true } as const;
      const usesLogin = { signIn: "not-needed", runsWithoutSignIn: false } as const;
      const needsLogin = { signIn: "needed", runsWithoutSignIn: false } as const;
      const cases = [
        ["OpenCode answered before restart", keyed, [], true, usesOpenCode],
        ["OpenCode pending after restart", starting, [], true, {}],
        ["same OpenCode key confirmed", keyed, [], false, usesOpenCode],
        ["extra login answered before restart", noStandIn, [signedIn], true, usesLogin],
        ["extra login checking after restart", noStandIn, [checking], true, {}],
        ["same extra login confirmed", noStandIn, [signedIn], false, usesLogin],
        ["only login signed out", noStandIn, [signedOut], false, needsLogin],
        ["only login signed in again", noStandIn, [signedIn], false, usesLogin],
      ] as const;
      const probes = yield* Ref.make<ReadonlyArray<ProviderProbeSnapshot>>([]);
      const extras = yield* Ref.make<ReadonlyArray<ZeropsLogin>>([]);
      const engine = { protocol: 1 };
      const feed = yield* mateOverviewFeed({
        environmentId: IDENTITY.environmentId,
        serverVersion: IDENTITY.serverVersion,
        providers: {
          probes: Ref.get(probes),
          defaultModel: Effect.succeed(null),
          changes: Stream.empty,
        },
        chats: Effect.succeed({ threads: [], conversations: [] }),
        engine,
        crew: { snapshot: () => Stream.empty },
        agentAuth: { latest: Effect.succeed(NO_LOGINS), changes: Stream.empty },
        agentLogin: { latest: Effect.succeed({}), changes: Stream.empty },
        logins: { latest: Ref.get(extras), changes: Stream.empty },
        update: { current: Effect.undefined, changes: Stream.empty },
        domainEvents: Stream.empty,
      });
      for (const [scenario, probe, rows, full, answer] of cases) {
        yield* Ref.set(probes, [probe]);
        yield* Ref.set(extras, rows);
        const overview = Option.getOrThrow(yield* feed.report).summary;
        const frame = decodeFrame(
          encodeFrame({
            type: "values",
            overview: full
              ? { full, overview }
              : { full, sections: { identity: overview.identity, logins: overview.logins } },
          }),
        );
        const identity =
          frame.type === "values" && frame.overview !== undefined
            ? frame.overview.full
              ? frame.overview.overview.identity
              : frame.overview.sections.identity
            : undefined;
        expect(identity, scenario).toStrictEqual({ ...IDENTITY, engine, ...answer });
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/hqOverview/mateOverviewFeed.ts | ...(answersMates === undefined ? {} : { answersMates }), → ...(answersMates ? { answersMates } : {}),
it.effect(
  "HO-ANSWERSMATES: The overview says whether another Mate's ask would run here, and says nothing while that is unread; breaks: HQ tells an asker a Mate will answer whose sign-in is a colleague's, or that one still reading its sign-ins will not",
  () =>
    Effect.gen(function* () {
      const verdict = yield* Ref.make<boolean | undefined>(undefined);
      const feed = yield* mateOverviewFeed({
        environmentId: IDENTITY.environmentId,
        serverVersion: IDENTITY.serverVersion,
        answersMates: { read: Ref.get(verdict), changes: Stream.empty },
        chats: Effect.succeed({ threads: [], conversations: [] }),
        engine: { protocol: 1 },
        crew: { snapshot: () => Stream.empty },
        agentAuth: { latest: Effect.succeed(NO_LOGINS), changes: Stream.empty },
        agentLogin: { latest: Effect.succeed({}), changes: Stream.empty },
        logins: { latest: Effect.succeed([]), changes: Stream.empty },
        update: { current: Effect.undefined, changes: Stream.empty },
        domainEvents: Stream.empty,
      });
      for (const [said, sent] of [
        [undefined, {}],
        [true, { answersMates: true }],
        [false, { answersMates: false }],
      ] as const) {
        yield* Ref.set(verdict, said);
        const overview = Option.getOrThrow(yield* feed.report).summary;
        const frame = decodeFrame(
          encodeFrame({ type: "values", overview: { full: true, overview } }),
        );
        expect(
          frame.type === "values" && frame.overview?.full
            ? frame.overview.overview.identity
            : undefined,
        ).toStrictEqual({ ...IDENTITY, engine: { protocol: 1 }, ...sent });
      }
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/hqOverview/mateOverviewFeed.ts | ...(sources.answersMates === undefined ? [] : [sources.answersMates.changes]), → ...[],
it.live(
  "HO-OWNERMOVED: Another owner alone sends HQ a new overview, since whose sign-in answers another Mate's ask goes with the owner; breaks: a Mate handed to another person goes on telling HQ it answers other Mates until something else in it moves",
  () =>
    Effect.gen(function* () {
      const feed = yield* mateOverviewFeed({
        environmentId: IDENTITY.environmentId,
        serverVersion: IDENTITY.serverVersion,
        answersMates: { read: Effect.succeed(true), changes: Stream.make("owner") },
        chats: Effect.succeed({ threads: [], conversations: [] }),
        engine: { protocol: 1 },
        crew: { snapshot: () => Stream.empty },
        agentAuth: { latest: Effect.succeed(NO_LOGINS), changes: Stream.empty },
        agentLogin: { latest: Effect.succeed({}), changes: Stream.empty },
        logins: { latest: Effect.succeed([]), changes: Stream.empty },
        update: { current: Effect.undefined, changes: Stream.empty },
        domainEvents: Stream.empty,
      });
      const first = yield* Stream.runHead(feed.changes).pipe(Effect.timeoutOption("1 second"));
      expect(Option.flatten(first)).toStrictEqual(Option.some("owner"));
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/hqOverview/mateOverviewFeed.ts | const defaultModel = yield* sources.providers.defaultModel; → const defaultModel = yield* Effect.orElseSucceed(sources.providers.defaultModel, () => null);
it.effect(
  "HO-MODELUNREAD: While the Mate cannot read its default model it sends HQ no overview, and sends one again once the model reads; breaks: HQ shows a Mate whose settings could not be read as one with no model chosen, waiting on its person's sign-in",
  () =>
    Effect.gen(function* () {
      const readable = yield* Ref.make(false);
      const feed = yield* mateOverviewFeed({
        environmentId: IDENTITY.environmentId,
        serverVersion: IDENTITY.serverVersion,
        providers: {
          probes: Effect.succeed([]),
          defaultModel: Effect.flatMap(Ref.get(readable), (read) =>
            read
              ? Effect.succeed(null)
              : Effect.fail(
                  new ServerSettingsError({
                    settingsPath: "settings.json",
                    operation: "read-file",
                    cause: "unread",
                  }),
                ),
          ),
          changes: Stream.empty,
        },
        chats: Effect.succeed({ threads: [], conversations: [] }),
        engine: { protocol: 1 },
        crew: { snapshot: () => Stream.empty },
        agentAuth: { latest: Effect.succeed(NO_LOGINS), changes: Stream.empty },
        agentLogin: { latest: Effect.succeed({}), changes: Stream.empty },
        logins: { latest: Effect.succeed([]), changes: Stream.empty },
        update: { current: Effect.undefined, changes: Stream.empty },
        domainEvents: Stream.empty,
      });
      expect(Option.isNone(yield* feed.report)).toBe(true);
      yield* Ref.set(readable, true);
      expect(Option.isSome(yield* feed.report)).toBe(true);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/zeropsMateUpdateParse.ts | ? MATE_CHANGES_PROTOCOL.newParts → ? MATE_CHANGES_PROTOCOL.next
it("HO-NEWPARTS: The Mate reads changes at protocol 4 only while its zcp lists change-new-parts; breaks: HQ refuses the recipe repository joining the Draft of a Mate whose zcp writes a new part's tier entries there, or lets it join for a zcp that cannot write them", () => {
  const protocolOf = (capabilities: ReadonlyArray<string>) =>
    zcpChangesProtocol({
      installed: "1.0.0",
      latest: "1.0.0",
      contract: 2,
      updateAvailable: false,
      checkedAt: "2026-12-18T10:00:00Z",
      capabilities,
    });
  expect({
    newParts: protocolOf(["change-new-parts"]),
    next: protocolOf(["change-numbers", "change-repos", "change-next"]),
  }).toStrictEqual({ newParts: 4, next: undefined });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | ({ role, count }) → ({ role, count: 1 })
it("HO39: HQ is told how many connections are open in the Mate by the role each holds and how many entries the Mate itself refused by code with the last one's time, eight rows of each at most, and never who; breaks: HQ's operator cannot see that people are in a Mate or that it turns them away, or a person's id leaves the Mate in a report", () => {
  const cases = [
    {
      counts: {
        roles: ["OWNER", "BASIC_USER", "OWNER"],
        refused: [{ code: "ticket_refused", count: 2, lastAtMs: 1_000 }],
      },
      expected: {
        open: [
          { role: "BASIC_USER", count: 1 },
          { role: "OWNER", count: 2 },
        ],
        refused: [{ code: "ticket_refused", count: 2, lastAt: "1970-01-01T00:00:01.000Z" }],
      },
    },
    { counts: { roles: [], refused: [] }, expected: { open: [], refused: [] } },
    { counts: undefined, expected: undefined },
  ] as const;
  for (const { counts, expected } of cases) {
    const result = mateOperatorOf({
      update: null,
      ...(counts === undefined ? {} : { connections: counts }),
    });
    expect(decodeOperator(result)).toEqual(result);
    if (expected === undefined) expect(result).not.toHaveProperty("connections");
    else expect(JSON.parse(JSON.stringify(result.connections))).toEqual(expected);
  }
  const future = {
    open: [{ role: "LATER_ROLE", count: 1 }],
    refused: [{ code: "later_refusal", count: 1, lastAt: "1970-01-01T00:00:01.000Z" }],
  };
  const older = mateOperatorOf({ update: null });
  expect(decodeOperator({ ...older, connections: future }).connections).toEqual(future);
});

/** A crewmate on the wire, its current stint's chat `thread`. */
const crewmate = (
  handle: string,
  kind: "lead" | "writer",
  thread: string | null,
  login: { readonly id: string; readonly agent: string },
) => ({
  handle,
  displayName: handle === "lead" ? "Lead" : "Backend",
  tint: handle === "lead" ? "violet" : "sky",
  kind,
  jobFirstLine: "",
  jobVersion: 1,
  promptVersions: { running: null, current: { brief: 1, job: 1 } },
  login: { ...login, label: "" },
  model: null,
  effort: null,
  readOnly: kind !== "writer",
  host: kind === "writer" ? "appdev" : null,
  currentThreadId: thread,
  stints:
    thread === null
      ? []
      : [
          {
            stint: 1,
            threadId: thread,
            state: "active",
            reason: null,
            lastCompactSummary: null,
            startedAt: "2026-10-02T08:00:00Z",
            retiredAt: null,
          },
        ],
  context: null,
  compactions: 0,
  memory: { entries: 0, unfiled: 0 },
  openTaskId: null,
  queuedTaskIds: [],
  lane:
    kind === "writer"
      ? {
          branch: `crew/${handle}`,
          ahead: 0,
          insertions: 0,
          deletions: 0,
          check: null,
          state: "ready",
          detail: null,
        }
      : null,
  app: kind === "writer" ? { state: "none", port: null, url: null } : null,
});

const task = (id: string, owner: string, state: string) => ({
  id,
  number: 1,
  title: id,
  owner,
  state,
  source: "you",
  createdBy: null,
  createdAt: "2026-10-02T08:00:00Z",
  dependsOn: [],
  fresh: false,
  brief: "",
  doneWhen: "",
  attempts: 0,
  reason: null,
  question: null,
  waitingOn: [],
  diffStat: null,
  report: null,
  check: null,
  review: null,
  landedCommit: null,
  delivered: false,
});

/** An applied crew: the lead on the default Claude login, a writer on a second one. */
const CREW = decodeCrew({
  ...CREW_OFF_SNAPSHOT,
  status: "applied",
  crew: { name: "Shop", briefTitle: "", briefVersion: 1, briefExcerpt: "" },
  crewmates: [
    crewmate("lead", "lead", "crew-lead-1", { id: "claudeAgent", agent: "claude-code" }),
    crewmate("backend", "writer", null, { id: "claudeAgent-work", agent: "claude-code" }),
  ],
  board: { tasks: [task("task-1", "backend", "ready"), task("task-2", "backend", "working")] },
  attention: [
    {
      id: "question:task-2",
      kind: "question",
      handle: "backend",
      taskId: "task-2",
      text: "Which table?",
      paths: [],
      host: null,
      at: "2026-10-02T09:00:00Z",
    },
    {
      id: "ready-to-land:task-1",
      kind: "ready-to-land",
      handle: "backend",
      taskId: "task-1",
      text: null,
      paths: [],
      host: null,
      at: "2026-10-02T09:10:00Z",
    },
  ],
});

const RUNNING = {
  session: {
    threadId: "main",
    status: "running",
    providerName: null,
    activeTurnId: "turn-1",
    lastError: null,
    updatedAt: "2026-10-02T10:00:00Z",
  },
  latestTurn: {
    turnId: "turn-1",
    state: "running",
    requestedAt: "2026-10-02T10:00:00Z",
    startedAt: "2026-10-02T10:00:01Z",
    completedAt: null,
    assistantMessageId: null,
  },
};

const engineOverview = (rows: ReadonlyArray<ConversationRow>, maxBytes?: number) =>
  decodeOverview(
    mateOverviewOf(
      {
        identity: { ...IDENTITY, engine: { protocol: 1 } },
        threads: [chat("main")],
        auth: NO_LOGINS,
        crew: CREW_OFF_SNAPSHOT,
        conversations: rows,
      },
      maxBytes,
    ),
  );

// witness: apps/server/src/zerops/hqOverview/summaryOutbox.ts | if (held !== outbox.version) outbox.sections.clear(); →
it("HO47: The overview goes up whole the first time in a server run and whenever HQ holds another version of it than the run last sent, while HQ holds the last one only its changed sections go with a raised version, and nothing changed sends no frame; breaks: every relink sends HQ the whole Mate, or HQ is sent sections of a summary it never held", () => {
  const before = overviewOf([chat("main")]);
  const after = overviewOf([chat("main"), chat("other")]);
  const outbox = emptySummaryOutbox();
  expect(summaryFrameOf(before, outbox, undefined)).toEqual({
    type: "overview",
    full: true,
    overview: before,
    version: 1,
  });
  expect(summaryFrameOf(before, outbox, 1)).toBeUndefined();
  const changed = summaryFrameOf(after, outbox, 1);
  expect(changed).toMatchObject({ type: "overview", full: false, version: 2 });
  expect(changed !== undefined && !changed.full ? Object.keys(changed.sections) : []).not.toContain(
    "identity",
  );
  expect(summaryFrameOf(after, outbox, 1)).toEqual({
    type: "overview",
    full: true,
    overview: after,
    version: 3,
  });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | latestUserMessagePreview: previewOf(thread.latestUserMessagePreview?.text), → latestUserMessagePreview: previewOf(thread.latestMessagePreview?.text),
it("HO1: HQ shows a Mate's main chat as the Mate's own menu row does: its session, its latest turn, the person's and the agent's last words, the plan's step and what the running turn is on", () => {
  const main = chat(
    "main",
    {
      ...RUNNING,
      updatedAt: "2026-10-02T10:00:05Z",
      latestUserMessageAt: "2026-10-02T10:00:00Z",
      latestUserMessagePreview: {
        role: "user",
        text: "Add a login page",
        createdAt: "2026-10-02T10:00:00Z",
      },
      latestMessagePreview: {
        role: "assistant",
        text: "Reading the router",
        createdAt: "2026-10-02T10:00:04Z",
      },
      planProgress: { step: "Wire the form", completedSteps: 1, totalSteps: 3 },
      liveStep: { kind: "thinking", since: "2026-10-02T10:00:04Z" },
      usagePause: null,
    },
    WORKING,
  );
  const overview = overviewOf([main, chat("other")]);
  expect(overview.main).toEqual({
    id: "main",
    title: "main",
    hasPendingApprovals: false,
    hasPendingUserInput: false,
    hasActionableProposedPlan: false,
    interactionMode: "default",
    backgroundLiveness: null,
    session: { status: "running", lastError: null },
    latestTurn: {
      turnId: "turn-1",
      state: "running",
      requestedAt: "2026-10-02T10:00:00Z",
      startedAt: "2026-10-02T10:00:01Z",
      completedAt: null,
    },
    latestUserMessageAt: "2026-10-02T10:00:00Z",
    updatedAt: "2026-10-02T10:00:05Z",
    latestUserMessagePreview: { text: "Add a login page" },
    latestMessagePreview: { role: "assistant", text: "Reading the router" },
    planProgress: { step: "Wire the form" },
    pendingQuestion: null,
    refusal: null,
    usagePause: null,
    liveStep: { kind: "thinking", since: "2026-10-02T10:00:04Z" },
  });
  expect(overview.identity).toEqual(IDENTITY);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | completedAt: thread.latestTurn?.completedAt ?? null, → completedAt: thread.latestTurn?.startedAt ?? null,
it("HO2: A chat the Mate finished a turn in reads idle to HQ, never done or woke, with the turn's completion beside it; a chat that asks, runs or broke reads approval, working or failed", () => {
  const completed = {
    turnId: "turn-9",
    state: "completed",
    requestedAt: "2026-10-02T09:00:00Z",
    startedAt: "2026-10-02T09:00:01Z",
    completedAt: "2026-10-02T09:05:00Z",
    assistantMessageId: null,
  };
  const overview = overviewOf([
    chat("asks", { hasPendingApprovals: true }, APPROVAL),
    chat("runs", RUNNING, WORKING),
    chat("finished", { latestTurn: completed }),
    chat("broke", { session: { ...RUNNING.session, status: "error", lastError: "boom" } }, FAILED),
  ]);
  const digest = (id: string) => overview.threads.list.find((entry) => entry.id === id);
  expect(digest("asks")?.kind).toBe("approval");
  expect(digest("runs")?.kind).toBe("working");
  expect(digest("broke")?.kind).toBe("failed");
  expect(digest("finished")).toEqual({
    id: "finished",
    title: "finished",
    kind: "idle",
    turnId: "turn-9",
    turnState: "completed",
    completedAt: "2026-10-02T09:05:00Z",
  });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | .slice(0, MATE_OVERVIEW_THREADS_MAX) → .slice(0, MATE_OVERVIEW_THREADS_MAX - 1)
it("HO3: HQ lists every chat that is not idle, then the newest idle ones up to forty, and counts the rest", () => {
  const at = (minute: number) => `2026-10-02T10:${String(minute).padStart(2, "0")}:00Z`;
  const waiting = ["w1", "w2", "w3"].map((id) =>
    chat(id, { hasPendingUserInput: true, updatedAt: at(0) }, QUESTION),
  );
  const resting = Array.from({ length: 45 }, (_, index) =>
    chat(`r${String(index + 1)}`, { updatedAt: at(index + 1) }),
  );
  const { threads } = overviewOf([...resting, ...waiting]);
  const newest = Array.from({ length: 37 }, (_, index) => `r${String(45 - index)}`);
  expect(threads.list.map((entry) => entry.id)).toEqual(["w1", "w2", "w3", ...newest]);
  expect(threads.omitted).toBe(8);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | if (crew === undefined) return { status: "off" }; → if (crew === undefined) return { status: "none" };
it("HO4: The crew reads off until the crew engine is heard from, and carries no digest until a crew is applied", () => {
  const crewOf = (crew: CrewSnapshot | undefined) =>
    decodeOverview(
      mateOverviewOf({ identity: IDENTITY, threads: [], conversations: [], auth: NO_LOGINS, crew }),
    ).crew;
  expect(crewOf(CREW_OFF_SNAPSHOT)).toEqual({ status: "off" });
  expect(crewOf({ ...CREW_OFF_SNAPSHOT, status: "none" })).toEqual({ status: "none" });
  expect(crewOf(undefined)).toEqual({ status: "off" });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | thread.archivedAt === null && thread.crew === undefined; → thread.archivedAt === null;
it("HO5: A crewmate's chat is never listed among the person's chats; the crew digest shows each crewmate with its chat's kind and its login, the crew's attention, with the crew each row is of, and its ready tasks each with the title of the work it waits on, and whether the person lands", () => {
  const leadsChat = chat(
    "crew-lead-1",
    {
      hasPendingApprovals: true,
      crew: { crew: "Shop", crewmate: "lead", stint: 1 },
    },
    APPROVAL,
  );
  const overview = overviewOf([chat("main"), leadsChat], CREW);
  expect(overview.threads.list.map((entry) => entry.id)).toEqual(["main"]);
  expect(overview.crew).toEqual({
    status: "applied",
    crewmates: [
      {
        handle: "lead",
        displayName: "Lead",
        tint: "violet",
        lead: true,
        threadId: "crew-lead-1",
        threadKind: "approval",
        loginKey: "claude-code",
      },
      {
        handle: "backend",
        displayName: "Backend",
        tint: "sky",
        lead: false,
        threadId: null,
        threadKind: null,
        loginKey: "claudeAgent-work",
      },
    ],
    attention: [
      { id: "question:task-2", kind: "question", handle: "backend", title: "task-2", crew: "main" },
      {
        id: "ready-to-land:task-1",
        kind: "ready-to-land",
        handle: "backend",
        title: "task-1",
        crew: "main",
      },
    ],
    readyTasks: [{ id: "task-1", owner: "backend", title: "task-1" }],
    waits: [
      {
        id: "question:task-2",
        crew: "main",
        kind: "question",
        handle: "backend",
        since: "2026-10-02T09:00:00Z",
        title: "task-2",
      },
      {
        id: "ready-to-land:task-1",
        crew: "main",
        kind: "ready-to-land",
        handle: "backend",
        since: "2026-10-02T09:10:00Z",
        task: "task-1",
        title: "task-1",
        login: "claudeAgent-work",
      },
      {
        id: "lead",
        crew: "main",
        kind: "chat",
        handle: "lead",
        since: "2026-10-01T00:00:00Z",
      },
    ],
    personLands: true,
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | older !== "none" && older !== "up-next"; → older !== "none" && older !== "up-next" && older !== "wrapping-up";
it("HO-WRAPPINGUP: A run whose work is on its way into its Draft reads in the crew digest as it did at work, whoever lands included; breaks: the menu says the person lands every piece of a run its lead lands for as long as the push takes", () => {
  const lands = (state: "running" | "finishing") => {
    const { runs, crews, personLands } = crewDigestOf(
      [],
      [
        decodeCrew({
          ...CREW,
          pulse: { kind: "works", step: "landing", who: [], since: "2026-10-02T09:00:00Z" },
          run: {
            id: "run-1",
            state,
            draft: { number: 2, branch: "draft" },
            reason: null,
            reasonDetail: null,
            startedBy: "user-1",
            startedAt: "2026-10-02T08:00:00Z",
            elapsedMs: 0,
            spentUsd: 0,
            usagePercent: null,
            options: { stopAtUsagePercent: null, landing: "lead", devGrant: false },
          },
        }),
      ],
    );
    return { runs, crews, personLands };
  };
  const wrapping = lands("finishing");
  expect(wrapping).toEqual(lands("running"));
  expect(wrapping.runs?.map(({ draft }) => draft)).toEqual([2]);
  expect(wrapping.crews?.map(({ crew }) => crew)).toEqual(["main"]);
  expect(wrapping.personLands).toBe(false);
});

/** What the digest of these crews says waits, the first of them the one it shows. */
const crewDigestOf = (threads: ReadonlyArray<EngineChat>, crews: ReadonlyArray<CrewSnapshot>) => {
  const { crew } = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads,
      conversations: [],
      auth: NO_LOGINS,
      crew: crews[0]!,
      crews,
    }),
  );
  if (crew.status !== "applied") throw new Error("The digest shows no crew.");
  return crew;
};

/** A row of a stopped piece, as the crew's record raises it. */
const stalledRow = (id: string, handle: string | null) => ({
  id: `stalled:${id}`,
  kind: "stalled" as const,
  handle,
  taskId: id,
  text: null,
  paths: [],
  host: null,
  at: "2026-10-02T09:30:00Z",
});

const crewOfTwo = (crewId: string, fields: object) =>
  decodeCrew({ ...CREW_OFF_SNAPSHOT, crewId, status: "applied", crew: CREW.crew, ...fields });

const SEAT_LOGIN = { id: "claudeAgent", agent: "claude-code" } as const;

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts |   return waits.slice(0, MATE_CREW_BOUNDS.waits); →   return waits.slice(0, MATE_CREW_BOUNDS.attention);
it("HO-WAITSALL: The digest lists nine stopped pieces before another crew's chat and keeps eight rows for older readers; breaks: the ninth piece and the other crew's question go unseen", () => {
  const pieces = Array.from({ length: 9 }, (_, index) => `task-${String(index + 1)}`);
  const digest = crewDigestOf(
    [chat("builder-chat", { hasPendingUserInput: true }, QUESTION)],
    [
      crewOfTwo("main", {
        crewmates: [crewmate("backend", "writer", null, SEAT_LOGIN)],
        board: { tasks: pieces.map((id) => task(id, "backend", "working")) },
        attention: pieces.map((id) => stalledRow(id, "backend")),
      }),
      crewOfTwo("crew2", {
        crewmates: [crewmate("builder", "writer", "builder-chat", SEAT_LOGIN)],
      }),
    ],
  );
  expect(digest.waits?.map(({ id, crew, kind, title }) => [id, crew, kind, title])).toEqual([
    ...pieces.map((id) => [`stalled:${id}`, "main", "stalled", id]),
    ["crew2/builder", "crew2", "chat", undefined],
  ]);
  expect(digest.attention).toHaveLength(8);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | settled.has(handle) || !CHAT_ASKS.has(crewmateKindOf(chat)) → !CHAT_ASKS.has(crewmateKindOf(chat))
it("HO-WAITSONCE: Each conversation that asks is one wait, two for a crewmate seated in two crews. A row or a running turn silences the conversation of its own crew alone, and an unassigned row is its crew's lead's; breaks: a question in the second crew goes unseen, or a busy crewmate reads as waiting", () => {
  const seat = (crew: string, handle: string, kind: "lead" | "writer" = "writer") =>
    crewmate(handle, kind, `${crew}-${handle}`, SEAT_LOGIN);
  const main = [
    seat("main", "lead", "lead"),
    ...["builder", "writer", "active"].map((handle) => seat("main", handle)),
  ];
  const second = [
    seat("crew2", "other", "lead"),
    ...["builder", "writer", "active"].map((handle) => seat("crew2", handle)),
  ];
  const asking = [...main, ...second].map((mate) =>
    chat(mate.currentThreadId!, { hasPendingUserInput: true }, QUESTION),
  );
  const digest = crewDigestOf(asking, [
    crewOfTwo("main", {
      crewmates: main,
      board: { tasks: [task("task-1", "writer", "working"), task("task-2", "writer", "working")] },
      attention: [stalledRow("task-1", "writer"), stalledRow("task-2", null)],
    }),
    crewOfTwo("crew2", {
      crewmates: second,
      pulse: { kind: "works", since: "2026-10-02T09:00:00Z", who: ["active"] },
      attention: [stalledRow("task-3", "lead")],
    }),
  ]);
  expect(digest.waits?.map(({ id, crew, handle }) => [id, crew, handle])).toEqual([
    ["stalled:task-1", "main", "writer"],
    ["stalled:task-2", "main", "lead"],
    ["builder", "main", "builder"],
    ["active", "main", "active"],
    ["crew2/stalled:task-3", "crew2", "other"],
    ["crew2/builder", "crew2", "builder"],
    ["crew2/writer", "crew2", "writer"],
  ]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | if (piece === null && handle !== null) settled.add(handle); → if (handle !== null) settled.add(handle);
it("HO-WAITSBUILT: A finished piece leaves its builder's own question listed beside it; breaks: a builder who finished one piece and asks about the next reads as waiting for a review only", () => {
  const digest = crewDigestOf(
    [chat("builder-chat", { hasPendingUserInput: true }, QUESTION)],
    [
      crewOfTwo("main", { crewmates: [crewmate("lead", "lead", null, SEAT_LOGIN)] }),
      crewOfTwo("crew2", {
        crewmates: [crewmate("builder", "writer", "builder-chat", SEAT_LOGIN)],
        board: { tasks: [task("task-1", "builder", "ready")] },
        attention: [
          { ...stalledRow("task-1", "builder"), id: "ready-to-land:task-1", kind: "ready-to-land" },
        ],
      }),
    ],
  );
  expect(digest.waits?.map(({ id, kind, task, login }) => [id, kind, task, login])).toEqual([
    ["crew2/ready-to-land:task-1", "ready-to-land", "crew2/task-1", SEAT_LOGIN.agent],
    ["crew2/builder", "chat", undefined, undefined],
  ]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | if (!seated.has(mate.handle) && !others.has(mate.handle)) others.set(mate.handle, mate); → if (!others.has(mate.handle)) others.set(mate.handle, mate);
it("HO-CREWS: A Mate with several crews names in its crew digest, after the crew it sends, its other crews' crewmates that crew does not seat, each once, in the order the crews were made and each crew in seat order; breaks: the menu draws one crew of a Mate with several while the app bar draws them all", () => {
  const seated = (handle: string, kind: "lead" | "writer" | "reader") => ({
    ...crewmate(handle, kind === "lead" ? "lead" : "writer", null, {
      id: "claudeAgent",
      agent: "claude-code",
    }),
    kind,
    displayName: handle,
  });
  const other = (crewId: string, crewmates: ReadonlyArray<ReturnType<typeof seated>>) =>
    decodeCrew({ ...CREW_OFF_SNAPSHOT, crewId, status: "applied", crew: CREW.crew, crewmates });
  const crews = [
    CREW,
    other("crew2", [seated("backend", "writer"), seated("ines", "reader"), seated("theo", "lead")]),
    other("crew3", [seated("mira", "writer"), seated("theo", "writer")]),
  ];
  const digest = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads: [],
      conversations: [],
      auth: NO_LOGINS,
      crew: CREW,
      crews,
    }),
  ).crew;
  expect(
    digest.status === "applied" ? digest.others?.map((mate) => [mate.handle, mate.lead]) : null,
  ).toEqual([
    ["theo", true],
    ["ines", false],
    ["mira", false],
  ]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts |   const waiting = [crew, ...crews.filter((other) => other.crewId !== crew.crewId)] →   const waiting = [crew]
it("HO-CREWNEEDS: A Mate's crew digest carries what waits on the person in every crew, the crew it sends first, another crew's rows and ready pieces under ids that name that crew; breaks: a crew whose run stopped with a piece left keeps its amber Help on the Crew tab while Needs you lists nothing, since the Mate sends its first crew", () => {
  const stopped = decodeCrew({
    ...CREW_OFF_SNAPSHOT,
    crewId: "crew2",
    status: "applied",
    crew: CREW.crew,
    crewmates: [crewmate("theo", "writer", null, { id: "claudeAgent", agent: "claude-code" })],
    board: { tasks: [task("task-1", "theo", "ready"), task("task-2", "theo", "working")] },
    attention: [
      {
        id: "ready-to-land:task-1",
        kind: "ready-to-land",
        handle: "theo",
        taskId: "task-1",
        text: null,
        paths: [],
        host: null,
        at: "2026-10-02T09:20:00Z",
      },
      {
        id: "stalled:task-2",
        kind: "stalled",
        handle: "theo",
        taskId: "task-2",
        text: null,
        paths: [],
        host: null,
        at: "2026-10-02T09:30:00Z",
      },
    ],
  });
  const digest = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads: [],
      conversations: [],
      auth: NO_LOGINS,
      crew: CREW,
      crews: [CREW, stopped],
    }),
  ).crew;
  expect(
    digest.status === "applied"
      ? {
          attention: digest.attention.map((row) => [row.id, row.handle]),
          ready: digest.readyTasks.map((piece) => [piece.id, piece.owner]),
        }
      : null,
  ).toEqual({
    attention: [
      ["question:task-2", "backend"],
      ["ready-to-land:task-1", "backend"],
      ["crew2/ready-to-land:task-1", "theo"],
      ["crew2/stalled:task-2", "theo"],
    ],
    ready: [
      ["task-1", "backend"],
      ["crew2/task-1", "theo"],
    ],
  });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts |           .filter((task) => crewPieceRead(task).stage === "ready" && personLandsPiece(of, task.id)) →           .filter((task) => crewPieceRead(task).stage === "ready")
it("HO-READYWAITS: A crew digest's ready pieces are those its crew's own record asks the person to land, never one its run lands by itself; breaks: Needs you and the bell ask the person to land a piece its run is about to land, once the web reads every crew's pieces without one crew's landing setting", () => {
  const landsItself = decodeCrew({
    ...CREW,
    board: { tasks: [...CREW.board.tasks, task("task-3", "backend", "ready")] },
  });
  const digest = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads: [],
      conversations: [],
      auth: NO_LOGINS,
      crew: landsItself,
    }),
  ).crew;
  expect(digest.status === "applied" ? digest.readyTasks.map((piece) => piece.id) : null).toEqual([
    "task-1",
  ]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | step.calls.slice(-MATE_LIVE_STEP_BOUNDS.calls) → step.calls.slice(0, MATE_LIVE_STEP_BOUNDS.calls)
it("HO6: A running turn's live step keeps its four newest calls, each of their words cut to what a row shows", () => {
  const call = (index: number) => ({
    id: `call-${String(index)}`,
    activityKind: "tool.updated",
    itemType: "command_execution",
    title: "Command run",
    detail: `Bash: ${"x".repeat(400)}`,
    toolName: "Bash",
    command: "y".repeat(300),
    input: Object.fromEntries(
      Array.from({ length: 6 }, (_, key) => [`key${String(key)}`, "z".repeat(200)]),
    ),
    files: ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts"],
    startedAt: "2026-10-02T10:00:00Z",
  });
  const main = chat(
    "main",
    {
      ...RUNNING,
      liveStep: {
        kind: "calls",
        since: "2026-10-02T10:00:05Z",
        calls: Array.from({ length: 6 }, (_, index) => call(index + 1)),
      },
    },
    WORKING,
  );
  const step = overviewOf([main]).main?.liveStep;
  if (step?.kind !== "calls") throw new Error("expected calls");
  expect(step.calls.map((entry) => entry.id)).toEqual(["call-3", "call-4", "call-5", "call-6"]);
  const [first] = step.calls;
  expect(first?.detail?.length).toBe(280);
  expect(first?.command?.length).toBe(200);
  expect(Object.keys(first?.input ?? {})).toEqual(["key0", "key1", "key2", "key3"]);
  expect(Object.values(first?.input ?? {}).every((value) => value.length === 120)).toBe(true);
  expect(first?.files).toEqual(["a.ts", "b.ts", "c.ts"]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | textOf(title, MATE_TITLE_MAX) ?? "…" → cut(title.trim(), MATE_TITLE_MAX) || "…"
it("HO7: A secret in a chat's title never leaves the Mate, in the main chat or in the list", () => {
  const secret = "DATABASE_PASSWORD=hunter2-rotated";
  const overview = overviewOf([chat("main", { title: `Rotate ${secret}` })]);
  expect(overview.main?.title).not.toContain("hunter2");
  expect(overview.threads.list[0]?.title).not.toContain("hunter2");
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts |         .replace(/[\uD800-\uDBFF]$/, "") →         .replace(/$^/, "")
it("HO-WHOLECHAR: A title cut where an emoji stands leaves the whole emoji out; breaks: half a character makes HQ's database refuse the Mate's whole report, and close its link, at every reconnect", () => {
  const title = overviewOf([chat("main", { title: `${"a".repeat(118)}😀 and more` })]).main?.title;
  expect(title).toBe(`${"a".repeat(118)}…`);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | .filter((login) => !login.default) → .filter((login) => login.default)
it("HO8: Each login reaches HQ under the key its signer goes by, the agents' own first and the default logins left out, with who signed it in, whether its credential is there and whether it is an API key", () => {
  const agent = (agentId: "claude-code" | "codex", extra: object) => ({
    agentId,
    credPresent: false,
    flagOAuth: false,
    flagToken: false,
    providerAuth: "unknown",
    state: "not-authorized",
    ...extra,
  });
  const auth = decodeAuth({
    available: true,
    agents: [
      agent("claude-code", {
        credPresent: true,
        state: "authorized",
        authorizedBy: { subject: "user-ada" },
      }),
      agent("codex", { flagToken: true, state: "authorized-token" }),
    ],
    logins: [
      {
        id: "claudeAgent",
        agent: "claude-code",
        label: "",
        kind: "subscription",
        default: true,
        state: "authorized",
        token: false,
      },
      {
        id: "claudeAgent-work",
        agent: "claude-code",
        label: "work",
        kind: "subscription",
        default: false,
        state: "needs-reauth",
        token: false,
        signedInBy: "user-bo",
      },
    ],
  });
  const { logins } = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads: [],
      conversations: [],
      auth,
      crew: CREW_OFF_SNAPSHOT,
    }),
  );
  expect(Object.keys(logins)).toEqual(["claude-code", "codex", "claudeAgent-work"]);
  expect(logins["claude-code"]).toMatchObject({
    signedInBy: "user-ada",
    present: true,
    token: false,
  });
  expect(logins.codex).toMatchObject({ signedInBy: null, present: false, token: true });
  expect(logins["claudeAgent-work"]).toMatchObject({
    signedInBy: "user-bo",
    present: true,
    token: false,
  });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | signedInBy: agent.authorizedBy?.subject ?? null, → signedInBy: agent.authorizedBy?.subject ?? lastSigners?.[agent.agentId] ?? null,
it("HO9: A signed-out login keeps its last signer for display and is signed in by nobody", () => {
  const auth = decodeAuth({
    available: true,
    agents: [
      {
        agentId: "claude-code",
        credPresent: false,
        flagOAuth: false,
        flagToken: false,
        providerAuth: "unknown",
        state: "not-authorized",
      },
    ],
  });
  const overview = decodeOverview(
    mateOverviewOf({
      identity: IDENTITY,
      threads: [],
      conversations: [],
      auth,
      crew: CREW_OFF_SNAPSHOT,
      lastSigners: { "claude-code": ZeropsUserId.make("user-ada") },
    }),
  );
  expect(Object.keys(overview.logins)).toEqual(["claude-code"]);
  expect(overview.logins["claude-code"]).toMatchObject({
    signedInBy: null,
    lastSignedInBy: "user-ada",
    present: false,
    token: false,
  });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | let oldest = list.findLastIndex(isResting); → let oldest = list.findIndex(isResting);
it("HO10: An overview over the link's frame bound drops idle chats, oldest first, and counts them; the main chat and every chat that is not idle stay", () => {
  const at = (minute: number) => `2026-10-02T10:${String(minute).padStart(2, "0")}:00Z`;
  const threads = [
    chat("waits", { hasPendingUserInput: true, updatedAt: at(0) }, QUESTION),
    ...Array.from({ length: 5 }, (_, index) =>
      chat(`r${String(index + 1)}`, { updatedAt: at(index + 1) }),
    ),
  ];
  const fitted = (maxBytes: number) =>
    decodeOverview(
      mateOverviewOf(
        {
          identity: IDENTITY,
          threads,
          conversations: [],
          auth: NO_LOGINS,
          crew: CREW_OFF_SNAPSHOT,
        },
        maxBytes,
      ),
    );
  const frameBytes = (overview: MateOverview) =>
    linkFrameBytes(JSON.stringify({ type: "overview", full: true, overview }));
  const whole = frameBytes(fitted(Number.MAX_SAFE_INTEGER));

  const tight = fitted(whole - 1);
  expect(frameBytes(tight)).toBeLessThanOrEqual(whole - 1);
  expect(tight.threads.list.map((entry) => entry.id)).toEqual(["waits", "r5", "r4", "r3", "r2"]);
  expect(tight.threads.omitted).toBe(1);

  // The main chat and the chats that wait are never dropped, whatever the bound.
  const none = fitted(1);
  expect(none.threads.list.map((entry) => entry.id)).toEqual(["waits"]);
  expect(none.threads.omitted).toBe(5);
  expect(none.main).not.toBeNull();
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | conversations: rows, → ...(rows.length === 0 ? {} : { conversations: rows }),
it("HO46: A Mate whose engine has no conversation rows sends an empty list in its overview, so HQ can tell the engine answered", () => {
  const overview = mateOverviewOf({
    identity: { ...IDENTITY, engine: { protocol: 1 } },
    threads: [],
    conversations: [],
    auth: NO_LOGINS,
    crew: CREW_OFF_SNAPSHOT,
  });
  const frame = decodeFrame(encodeFrame({ type: "values", overview: { full: true, overview } }));
  expect(frame).toMatchObject({ overview: { full: true, overview: { conversations: [] } } });
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | .slice(0, MATE_OVERVIEW_CONVERSATIONS_MAX) → .slice(0, MATE_OVERVIEW_CONVERSATIONS_MAX - 1)
it("HO12: An engine Mate's overview carries every conversation that is not idle, then the newest, up to forty", () => {
  const rows = [
    row("old", { at: 1 }),
    row("works", { at: 2, state: { kind: "working", since: 2, waitsOnHelpers: false } }),
    ...Array.from({ length: 45 }, (_, n) => row(`r${String(n)}`, { at: 100 + n })),
  ];
  const overview = engineOverview(rows);
  expect(overview.identity.engine).toEqual({ protocol: 1 });
  const ids = overview.conversations?.map((each) => each.conversationId) ?? [];
  expect(ids).toHaveLength(40);
  expect(ids.slice(0, 3)).toEqual(["works", "r44", "r43"]);
  expect(ids).not.toContain("old");
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | cut(maskSecrets(value).trim(), MATE_LINK_TEXT_MAX) → cut(value.trim(), MATE_LINK_TEXT_MAX)
it("HO13: A conversation's error line and the words it waits on are masked and cut before they leave the Mate", () => {
  const secret = "sk-ant-api03-" + "x".repeat(40);
  const overview = engineOverview([
    row("fails", { state: { kind: "failed", errorLine: `${secret} ${"e".repeat(400)}` } }),
    row("asks", { state: { kind: "waiting", on: "question", words: "w".repeat(400) } }),
  ]);
  const [fails, asks] = overview.conversations ?? [];
  const errorLine = fails?.state.kind === "failed" ? fails.state.errorLine : "";
  expect(errorLine).toHaveLength(280);
  expect(errorLine).not.toContain(secret);
  expect(asks?.state.kind === "waiting" ? asks.state.words : "").toHaveLength(280);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | ? row.latestRun → ? row.latestRun === null ? null : { id: row.latestRun.id, end: row.latestRun.end, endedAt: row.latestRun.endedAt, turnState: row.latestRun.turnState }
it("HO38: HQ is told since when a conversation's run stopped answering, on that conversation's row; breaks: the mark stays in the Mate and its operator sees a working chat", () => {
  const secret = "sk-ant-api03-" + "x".repeat(40);
  const overview = engineOverview([
    row("working", {
      at: 2000,
      state: { kind: "working", since: 100, waitsOnHelpers: false },
      latestRun: {
        id: "run-1",
        end: null,
        endedAt: null,
        turnState: "running",
        unresponsiveSince: 1000,
      },
    }),
    row("failed", {
      at: 1000,
      state: { kind: "failed", errorLine: "Failed" },
      latestRun: {
        id: "run-2",
        end: { kind: "failed", reason: `Unable to run: ${secret}`, next: null },
        endedAt: 900,
        turnState: "error",
      },
    }),
  ]);
  const [working, failed] = overview.conversations ?? [];
  expect(working?.latestRun?.unresponsiveSince).toBe(1000);
  expect(failed?.latestRun?.end).toEqual({
    kind: "failed",
    reason: "Unable to run: ••••••",
    next: null,
  });
  expect(failed?.latestRun).not.toHaveProperty("unresponsiveSince");
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | restingRow(row) && (row.conversationId as string) !== overview.main?.id; → restingRow(row);
it("HO14: Over the frame bound, idle conversations go oldest first after the idle chats; the main chat's conversation and every one that is not idle stay", () => {
  const rows = [
    row("main", { at: 0 }),
    row("works", { at: 1, state: { kind: "working", since: 1, waitsOnHelpers: false } }),
    ...Array.from({ length: 4 }, (_, n) => row(`r${String(n)}`, { at: 10 + n })),
  ];
  const ids = (maxBytes: number) =>
    engineOverview(rows, maxBytes).conversations?.map((each) => each.conversationId);
  expect(ids(Number.MAX_SAFE_INTEGER)).toEqual(["works", "r3", "r2", "r1", "r0", "main"]);
  expect(ids(1)).toEqual(["works", "main"]);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | PROVIDER_DISPLAY_NAMES[ProviderDriverKind.make(providerName)] → undefined
it("HO15: A usage pause reaches HQ with its provider and its reset, or a null reset when the engine does not know it", () => {
  const resetsAt = "2026-10-08T16:00:00Z";
  for (const reset of [resetsAt, null]) {
    const overview = overviewOf([
      chat(
        "main",
        {
          session: {
            ...RUNNING.session,
            providerName: "claudeAgent",
            status: "ready",
            activeTurnId: null,
          },
          usagePause:
            reset === null
              ? null
              : {
                  resetsAt: reset,
                  window: "usage",
                  held: 1,
                  pausedAt: "2026-10-08T14:20:00Z",
                  autoResume: true,
                },
        },
        { kind: "paused" },
      ),
    ]);
    expect(overview.main?.refusal).toEqual({ turnId: null, provider: "Claude", resetsAt: reset });
    expect(overview.main?.usagePause).toEqual(reset === null ? null : { resetsAt: reset });
  }
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | state.kind === "paused" → state.kind === "paused" || thread.latestTurn?.state === "interrupted"
it("HO16: The pause and refusal clear when the row leaves its pause, and a turn admitted afterwards reads working", () => {
  const interrupted = {
    ...RUNNING.latestTurn,
    state: "interrupted",
    completedAt: "2026-10-02T10:01:00Z",
  };
  const cleared = overviewOf([chat("main", { latestTurn: interrupted })]);
  expect(cleared.main).toMatchObject({ refusal: null, usagePause: null });
  const admitted = overviewOf([chat("main", RUNNING, WORKING)]);
  expect(admitted.main).toMatchObject({ refusal: null, usagePause: null });
  expect(admitted.threads.list[0]?.kind).toBe("working");
});

type ZcpStandUp = NonNullable<ZcpStatus["standup"]>;

const zcpStandUp = (state: ZcpStandUp["state"], extra: Partial<ZcpStandUp> = {}): ZcpStatus => ({
  runtimes: undefined,
  standup: {
    state,
    phase: "",
    startedAt: "2026-11-25T20:00:00Z",
    callStartedAt: "2026-11-25T20:00:00Z",
    endedAt: "2026-11-25T20:01:00Z",
    error: "",
    services: [],
    process: undefined,
    verdict: undefined,
    ...extra,
  },
});

const operatorWithStatus = (zcpStatus: ZcpStatus | null) =>
  decodeOperator(mateOperatorOf({ update: null, zcpStatus }));

const failedService = {
  hostname: "appdev",
  step: "deploy",
  state: "failed",
  processId: "",
  at: "",
  error: "deploy refused",
} as const;

// witness: apps/server/src/zerops/ZeropsZcpStatus.ts | error: text(standup["error"]), → error: "",
it("HO40: HQ receives zcp's stand-up error when one was written, masked and cut to 280 characters, and no error when none was written; breaks: an operator cannot see why a stand-up failed, or credentials leave the Mate", () => {
  const fromStatus = (extra: object) =>
    operatorWithStatus(
      parseZcpStatus({
        version: 1,
        standup: { state: "failed", endedAt: "2026-11-25T20:01:00Z", ...extra },
      }) ?? null,
    ).standUp;
  const failed = { state: "failed", at: "2026-11-25T20:01:00Z", failed: [], omitted: 0 };

  expect(fromStatus({ error: "the project's recipe is not merged yet" })).toEqual({
    ...failed,
    error: "the project's recipe is not merged yet",
  });
  expect(fromStatus({})).toEqual(failed);
  expect(fromStatus({ error: "" })).toEqual(failed);
  expect(fromStatus({ state: "done", error: "a note from zcp" })).toEqual({
    ...failed,
    state: "done",
    error: "a note from zcp",
  });

  const secret = "sk-ant-api03-" + "x".repeat(40);
  expect(fromStatus({ error: `build ${secret} refused` })).toEqual({
    ...failed,
    error: "build •••••• refused",
  });
  expect(fromStatus({ error: "w".repeat(330) })).toEqual({
    ...failed,
    error: `${"w".repeat(279)}…`,
  });
});

// witness: apps/server/src/zerops/zeropsSetupSteps.ts | ): ReadonlyArray<HqRun> | undefined => status?.runs ?? held; → ): ReadonlyArray<HqRun> | undefined => status?.runs;
it("HO48: zcp's status file replaces what runs for the application with the runs array it gives, an empty one included, and keeps the held runs where it gives none, gives one it cannot read or cannot be read itself, the rest of the file still read; breaks: a deleted preview stays open in the change's card, or a broken entry clears every run or loses the stand-up", () => {
  const file = {
    version: 1,
    standup: { state: "done", endedAt: "2026-11-25T20:01:00Z" },
  };
  const main = {
    slot: "main",
    repo: "app",
    part: "appstage",
    host: "appstage",
    commit: "a".repeat(40),
    address: "https://appstage-a001-3000.prg1.zerops.app",
    state: "running",
  } as const;
  const preview = {
    slot: "preview",
    repo: "app",
    part: "appstage",
    host: "appc15",
    change: 15,
    role: "changed",
    commit: "b".repeat(40),
    state: "building",
  } as const;
  const held = [main];
  const cases = [
    { label: "array", raw: { ...file, runs: [preview, main] }, expected: [preview, main] },
    { label: "empty array", raw: { ...file, runs: [] }, expected: [] },
    { label: "absent", raw: file, expected: held },
    {
      label: "unknown slot",
      raw: { ...file, runs: [preview, { ...main, slot: "stage" }] },
      expected: held,
    },
    { label: "unreadable file", raw: undefined, expected: held },
  ];
  for (const { label, raw, expected } of cases) {
    const status = parseZcpStatus(raw);
    expect(heldRuns(held, status ?? null), label).toEqual(expected);
    if (raw !== undefined) expect(status?.standup?.state, label).toBe("done");
  }
});

/**
 * The runs value of zcp's status file with the pages of each service, as zcp's spec says it
 * (docs/spec-mate.md §1.0a, §2.8e and §2.8g): built here until zcp records its status.runs.json
 * with pages; replace it with that recording then.
 */
const RUNS_WITH_PAGES = {
  dev: {
    slot: "dev",
    repo: "app",
    part: "appdev",
    host: "devpool-3",
    branch: "orders",
    commit: "c".repeat(40),
    address: "https://devpool-3-a001-3000.prg1.zerops.app",
    state: "running",
    serviceId: "Sx3kQ0pLTgW1d2v4",
    acquiredAt: "2026-12-16T09:30:00Z",
    listeners: [
      { server: "web", port: 3000, state: "running" },
      { port: 5173, state: "building" },
    ],
    pages: {
      state: "described",
      name: "Orders",
      usual: "shop",
      pages: [
        { key: "shop", purpose: "app", path: "/" },
        {
          key: "admin",
          label: "Orders admin",
          purpose: "admin",
          path: "/admin?tab=orders",
          port: 3000,
          stated: { on: "2026-12-15", say: "The admin a shop keeper opens." },
        },
      ],
    },
    pagesAt: { commit: "c".repeat(40), dirty: true },
  },
  main: {
    slot: "main",
    repo: "app",
    part: "appstage",
    host: "appstage",
    commit: "a".repeat(40),
    address: "https://appstage-a001-3000.prg1.zerops.app",
    state: "running",
    serviceId: "Mn7Rq2cZTe0b8yHk",
    appVersionId: "Av2Lp9xQRk1f3sDw",
    pages: { state: "undescribed" },
    pagesAt: { commit: "a".repeat(40) },
  },
  preview: {
    slot: "preview",
    repo: "app",
    part: "appstage",
    host: "appc15",
    change: 15,
    role: "changed",
    commit: "b".repeat(40),
    state: "building",
    serviceId: "Pv5Kd8nWTa3c6zXq",
  },
} as const;

// witness: apps/server/src/zerops/ZeropsZcpStatus.ts | return read ? { ...kept, pagesAt: at } : { ...kept, pages: PAGES_UNKNOWN }; → return { ...kept, pagesAt: at };
it("HO-RUNSDOOR: Each run of zcp's status file reaches HQ with its service, version, acquisition, listeners and pages as zcp read them, a member that breaks HQ's rules for its kind of run left out and pages that cannot be trusted sent as unknown, and no run lost for either; breaks: one bad page of a dev copy makes HQ refuse every run of the Mate, or a stale read of a page file shows as its pages", () => {
  const { dev, main, preview } = RUNS_WITH_PAGES;
  const read = (runs: ReadonlyArray<unknown>) => parseZcpStatus({ version: 1, runs })?.runs;
  const cases = [
    { label: "whole", runs: [dev, main, preview], expected: [dev, main, preview] },
    {
      label: "pages of a preview",
      runs: [{ ...preview, pages: main.pages, pagesAt: main.pagesAt }],
      expected: [{ ...preview, pages: main.pages, pagesAt: main.pagesAt }],
    },
    {
      label: "a page path naming a credential",
      runs: [
        {
          ...dev,
          pages: { ...dev.pages, pages: [{ key: "shop", purpose: "app", path: "/?token=x" }] },
        },
      ],
      expected: [{ ...dev, pagesAt: undefined, pages: { state: "unknown" } }],
    },
    {
      label: "usual naming no page",
      runs: [{ ...dev, pages: { ...dev.pages, usual: "cart" } }],
      expected: [{ ...dev, pagesAt: undefined, pages: { state: "unknown" } }],
    },
    {
      label: "pages with no commit read at",
      runs: [{ ...main, pagesAt: undefined }],
      expected: [{ ...main, pagesAt: undefined, pages: { state: "unknown" } }],
    },
    {
      label: "a dirty read of main",
      runs: [{ ...main, pagesAt: { commit: main.commit, dirty: true } }],
      expected: [{ ...main, pagesAt: undefined, pages: { state: "unknown" } }],
    },
    {
      label: "unknown pages with a read",
      runs: [{ ...main, pages: { state: "unknown" } }],
      expected: [{ ...main, pagesAt: undefined, pages: { state: "unknown" } }],
    },
    {
      label: "an app version on dev, an acquisition on main",
      runs: [
        { ...dev, appVersionId: "Av2Lp9xQRk1f3sDw" },
        { ...main, acquiredAt: "2026-12-16T09:30:00Z" },
      ],
      expected: [dev, main],
    },
    {
      label: "a listener on port 0, a service id with a space",
      runs: [
        { ...dev, listeners: [{ port: 0, state: "running" }] },
        { ...preview, serviceId: "not an id" },
      ],
      expected: [
        { ...dev, listeners: undefined },
        { ...preview, serviceId: undefined },
      ],
    },
  ];
  const defined = (run: object) =>
    Object.fromEntries(Object.entries(run).filter(([, value]) => value !== undefined));
  for (const { label, runs, expected } of cases)
    expect(read(runs), label).toStrictEqual(expected.map(defined));
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | standup.state === "running" ? standup.callStartedAt : standup.endedAt → standup.state === "running" ? standup.startedAt : standup.endedAt
it("HO36: HQ is told how zcp's stand-up of the Mate stands, running, done, failed or idle, with zcp's own stamp of it, and nothing of a section zcp never wrote or a status the Mate cannot read; breaks: a failure stays at HQ after nothing needs a stand-up anymore, a Mate whose stand-up failed looks set up to HQ, or one that never stood up looks failed", () => {
  const failed = [{ hostname: "appdev", step: "deploy", cause: "deploy refused" }];
  const cases = [
    { label: "unreadable", status: null, expected: null },
    {
      label: "no stand-up",
      status: { runtimes: undefined, standup: undefined },
      expected: null,
    },
    {
      label: "idle",
      status: zcpStandUp("idle"),
      expected: { state: "idle", at: "", failed: [], omitted: 0 },
    },
    { label: "unknown", status: zcpStandUp(undefined), expected: null },
    {
      label: "running",
      status: zcpStandUp("running", {
        callStartedAt: "2026-11-25T20:00:30Z",
        services: [failedService],
      }),
      expected: { state: "running", at: "2026-11-25T20:00:30Z", failed, omitted: 0 },
    },
    {
      label: "done",
      status: zcpStandUp("done", { services: [failedService] }),
      expected: { state: "done", at: "2026-11-25T20:01:00Z", failed: [], omitted: 0 },
    },
    {
      label: "failed",
      status: zcpStandUp("failed", { services: [failedService] }),
      expected: { state: "failed", at: "2026-11-25T20:01:00Z", failed, omitted: 0 },
    },
  ];
  for (const { label, status, expected } of cases) {
    expect(operatorWithStatus(status).standUp, label).toEqual(expected);
  }
  const older = decodeOperator(mateOperatorOf({ update: null }));
  expect("standUp" in older).toBe(false);
  const future = {
    state: "future",
    at: "",
    failed: [{ hostname: "appdev", step: "future", class: "future", cause: "" }],
    omitted: 0,
  };
  expect(decodeOperator({ ...older, standUp: future }).standUp).toEqual(future);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | rowText(row.cause) → row.cause
it("HO37: A failed stand-up names to HQ each service zcp failed with where it failed, zcp's class and the source's words, the pooled rows first, eight at most and the rest counted, a credential in the words masked and long words cut; breaks: the source's words never reach HQ's operator, or a token in a build line leaves the Mate", () => {
  const pooled = {
    hostname: " apppool ",
    kind: "pool",
    commit: "",
    state: "failed",
    appVersionId: "",
    processId: "",
    cause: " resource refused ",
    next: "",
  } as const;
  const operator = operatorWithStatus(
    zcpStandUp("failed", {
      verdict: {
        headline: "failed",
        rows: [
          { ...pooled, class: "refused" },
          { ...pooled, hostname: "appstage", kind: "stage", state: "building" },
        ],
      },
      services: [failedService, { ...failedService, hostname: "apidev", state: "done" }],
    }),
  );
  expect(operator.standUp).toEqual({
    state: "failed",
    at: "2026-11-25T20:01:00Z",
    failed: [
      { hostname: "apppool", step: "pool", class: "refused", cause: "resource refused" },
      { hostname: "appdev", step: "deploy", cause: "deploy refused" },
    ],
    omitted: 0,
  });

  const many = operatorWithStatus(
    zcpStandUp("failed", {
      verdict: {
        headline: "failed",
        rows: Array.from({ length: 10 }, (_, n) => ({ ...pooled, hostname: `app${String(n)}` })),
      },
    }),
  ).standUp;
  expect(many?.failed).toEqual(
    Array.from({ length: 8 }, (_, n) => ({
      hostname: `app${String(n)}`,
      step: "pool",
      cause: "resource refused",
    })),
  );
  expect(many?.omitted).toBe(2);

  const secret = "sk-ant-api03-" + "x".repeat(40);
  const sensitive = operatorWithStatus(
    zcpStandUp("failed", {
      verdict: {
        headline: "failed",
        rows: [
          { ...pooled, cause: `build ${secret} refused` },
          { ...pooled, hostname: "appstage", cause: "w".repeat(MATE_LINK_TEXT_MAX + 50) },
        ],
      },
    }),
  ).standUp;
  expect(sensitive?.failed[0]?.cause).toBe("build •••••• refused");
  expect(sensitive?.failed[1]?.cause).toBe(`${"w".repeat(MATE_LINK_TEXT_MAX - 1)}…`);
});

// witness: apps/server/src/zerops/hqOverview/zeropsHqOverview.ts | return kind === "failed" ? "idle" : kind; → return kind;
it("HO41: A crewmate whose chat's last turn failed rests on its face in the crew digest, its failure left to the crew's own row; breaks: Needs you asks the person to answer a crewmate that asked nothing, with an Answer that opens nothing, long after its task was dropped", () => {
  const leadsChat = chat(
    "crew-lead-1",
    {
      session: { ...RUNNING.session, status: "error", lastError: "boom" },
      crew: { crew: "Shop", crewmate: "lead", stint: 1 },
    },
    FAILED,
  );
  const crew = overviewOf([chat("main"), leadsChat], CREW).crew;
  expect(crew.status === "applied" ? crew.crewmates[0]?.threadKind : undefined).toBe("idle");
});

// witness: apps/server/src/zerops/zeropsMateUpdateParse.ts | status?.capabilities?.includes("stage-hold") → status?.capabilities?.includes("previews-handover")
it("HO-STAGEHOLD: The overview says the Mate builds previews at protocol 7 only while its zcp lists stage-hold; breaks: HQ lets a person hold the stage of a Mate whose zcp still deploys every main to it", () => {
  const protocolOf = (capabilities: ReadonlyArray<string>) =>
    zcpPreviewsProtocol({
      installed: "1.0.0",
      latest: "1.0.0",
      contract: 2,
      updateAvailable: false,
      checkedAt: "2026-12-17T10:00:00Z",
      capabilities,
    });
  expect({
    stageHold: protocolOf(["stage-hold"]),
    handover: protocolOf(["previews", "previews-wake", "pools-sleep", "previews-handover"]),
  }).toStrictEqual({ stageHold: 7, handover: undefined });
});
