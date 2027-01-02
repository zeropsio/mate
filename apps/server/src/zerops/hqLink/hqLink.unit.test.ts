import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, expect, it } from "@effect/vitest";
import {
  ConversationId,
  ConversationRow,
  CrewSnapshot,
  EnvironmentId,
  MATE_BOARD_PROTOCOL,
  MATE_ENGINE_PROTOCOLS,
  MATE_MESSAGES_PROTOCOL,
  type MateAttention,
  type MateHealth,
  OrchestrationThreadShell,
  ProjectId,
  ServerProvider,
  type ThreadId,
  ZeropsUserId,
} from "@t3tools/contracts";
import {
  KEY_UNRESOLVED,
  LINK_COMMAND_PROTOCOL,
  MATE_INVENTORY_LINES_MAX,
  linkFrameBytes,
  MATE_LINK_FRAME_MAX,
  type HqMateState,
  type MateOperator,
  type MateOverview,
  type TaskStopAckUp,
} from "@t3tools/shared/mateLink";
import type { HqRun } from "@t3tools/shared/hqChanges";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Statement from "effect/sql/Statement";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";
import * as Random from "effect/Random";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as NodeSqliteClient from "../../persistence/NodeSqliteClient.ts";
import { sqliteWithEngineTables } from "../../engine/testing/fixtures.ts";
import { makeRecords } from "../../engine/wire/records.ts";
import { beginLoaderAttempt, commitUpdateCandidate } from "../../update/UpdateCandidate.ts";
import { inertMateEngine } from "../../engine/testing/inertEngine.ts";
import { ProcessRunner } from "../../processRunner.ts";
import { makeDraftMerged } from "../draftMerged.ts";
import type { EngineChat } from "../engineOverview.ts";
import type { InventoryWriters } from "../hqInventory/composeInventory.ts";
import { mateOverviewFeed } from "../hqOverview/mateOverviewFeed.ts";
// zcp 046e9c2bc539ec6f1505a92f92da82a4a62ca09b:internal/tools/testdata/mate-contract/inventory.json
import inventoryFixture from "../hqInventory/inventory.fixture.json" with { type: "json" };
import { make as makeZeropsCli, type ZcpInventory } from "../ZeropsCli.ts";
import type { TaskLink } from "../ZeropsTasks.ts";
import type { UsageLane, UsageLink } from "../../usage/UsageLink.ts";
import { hqKeyOf, type LinkSocket, lookupIpv6, makeZeropsHqLink } from "../ZeropsHqLink.ts";
import { type LinkValues, memoryLinkValues } from "../ZeropsLinkValues.ts";
import {
  type AttentionEvent,
  makeZeropsMateAttention,
  nextMateEpoch,
} from "../ZeropsMateAttention.ts";
import { make, requestWithMateKey } from "../ZeropsMateKey.ts";
import { makeMateStateFile, type MateWake } from "../ZeropsMateStateFile.ts";
import { makeSignInAttempts } from "../zeropsSignInAttempts.ts";
import { zcpChangesProtocol, zcpPreviewsProtocol } from "../zeropsMateUpdateParse.ts";

const decodeJson = Schema.decodeSync(Schema.fromJsonString(Schema.Unknown));
const encodeHeard = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

// witness: apps/server/src/zerops/ZeropsCli.ts | ({ holder: _holder, writes: _writes, ...fields }) → ({ address: _address, holder: _holder, writes: _writes, ...fields })
it.effect(
  "HL20: The Mate reads the contract 2 inventory from zcp's last stdout line with all its copy facts; breaks: HQ loses the address of a running copy",
  () =>
    Effect.gen(function* () {
      const cli = yield* makeZeropsCli({ command: "zcp", baseArgs: [], cwd: "/fixture" });
      expect(yield* cli.inventory).toEqual(inventoryFixture);
    }).pipe(
      Effect.provideService(ProcessRunner, {
        run: ({ args }) =>
          args.join(" ") !== "inventory --json"
            ? Effect.die(new Error(`Unexpected zcp verb: ${args.join(" ")}`))
            : Effect.succeed({
                code: ChildProcessSpawner.ExitCode(0),
                stdout: `notice\n${JSON.stringify(inventoryFixture)}\n`,
                stderr: "",
                timedOut: false,
                stdoutTruncated: false,
                stderrTruncated: false,
                stdoutInvalidUtf8: false,
                stderrInvalidUtf8: false,
              }),
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | { error: answer.value.error } → {}
it.effect(
  "HL-INVENTORY-REASON: An inventory zcp could not read gives no observation and writes zcp's reason to the container's log; breaks: a Mate whose inventory never reaches HQ logs only an exit code",
  () => {
    const logged: Array<string> = [];
    const logger = Logger.make(({ message }) => void logged.push(JSON.stringify(message)));
    return Effect.gen(function* () {
      const cli = yield* makeZeropsCli({ command: "zcp", baseArgs: [], cwd: "/fixture" });
      expect(yield* cli.inventory).toBeUndefined();
      expect(logged.some((line) => line.includes("inventory: list repositories: denied"))).toBe(
        true,
      );
    }).pipe(
      Effect.provideService(ProcessRunner, {
        run: () =>
          Effect.succeed({
            code: ChildProcessSpawner.ExitCode(1),
            stdout: `${JSON.stringify({ error: "inventory: list repositories: denied" })}\n`,
            stderr: "",
            timedOut: false,
            stdoutTruncated: false,
            stderrTruncated: false,
            stdoutInvalidUtf8: false,
            stderrInvalidUtf8: false,
          }),
      }),
      Effect.provide(Logger.layer([logger], { mergeWithExisting: false })),
    );
  },
);

type Sent = { readonly type: string } & Readonly<Record<string, unknown>>;

/** A `values` frame's members, in the order the Mate writes them. */
const VALUE_MEMBERS = ["overview", "operator", "health", "attention", "inventory", "runs"] as const;

/** HQ's end of one link, as the test plays it. */
class FakeSocket implements LinkSocket {
  readonly url: string;
  /** The frames the Mate sent, as they went. */
  readonly wire: Array<Sent> = [];
  /** What the Mate told, a `values` frame read as the frames of its members, as HQ reads it. */
  readonly sent: Array<Sent> = [];
  readonly listeners = new Map<
    string,
    Array<
      (event: { readonly data: unknown; readonly code: number; readonly reason: unknown }) => void
    >
  >();
  closed = false;
  /** The socket is going away: a `key-refused` sent on it is lost. */
  failRefusal = false;
  constructor(url: string) {
    this.url = url;
  }
  addEventListener(
    type: string,
    listener: (event: {
      readonly data: unknown;
      readonly code: number;
      readonly reason: unknown;
    }) => void,
  ) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  send(data: string) {
    if (this.failRefusal && data.includes("key-refused")) throw new Error("socket closed");
    const frame = decodeJson(data) as Sent;
    this.wire.push(frame);
    if (frame.type !== "values") this.sent.push(frame);
    else
      for (const kind of VALUE_MEMBERS) {
        const member = frame[kind];
        if (member !== undefined) this.sent.push({ type: kind, ...(member as object) });
      }
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: unknown = undefined) {
    for (const listener of this.listeners.get(type) ?? [])
      listener({ data, code: 1006, reason: "" });
  }
  /** The dial fails before the socket opens, as Node's socket says why. */
  failDial(message: string) {
    for (const listener of this.listeners.get("error") ?? [])
      (listener as unknown as (event: { readonly message: string }) => void)({ message });
  }
  /** HQ closes the link with `code` and `reason`. */
  closeWith(code: number, reason = "") {
    for (const listener of this.listeners.get("close") ?? [])
      listener({ data: undefined, code, reason });
  }
  hear(message: unknown) {
    this.emit("message", encodeHeard(message));
  }
}

/** A Mate whose one conversation, `conversation`, is its own. */
const overview = (conversation: string): MateOverview => ({
  identity: {
    environmentId: "env-1" as MateOverview["identity"]["environmentId"],
    serverVersion: "0.11.90",
  },
  mainConversation: conversation,
  conversations: [],
  logins: {},
  crew: { status: "off" },
});

/** The admission of the project's key HQ names in each welcome. */
const ADMISSION = "6d0c2f4e-3b1a-4c8d-9e7f-5a2b1c0d9e8f";

/** HQ's welcome, with a ping period no case outlives unless it names its own. */
const WELCOME = {
  type: "welcome",
  admission: ADMISSION,
  pingIntervalMs: 1_000_000_000,
  relinkSpreadMs: 0,
} as const;

/** The server run the rig's link names. */
const RUN = "run-1";

/** The `n`th delivery id the rig's link draws. */
const deliveryIdOf = (n: number) => `6d0c2f4e-3b1a-4c8d-9e7f-${String(n).padStart(12, "0")}`;

/**
 * The hello a link opens with: the project's key, the service it is labelled by, the Mate's public
 * origin, its run and the down values it holds (none unless a test names them).
 */
const hello = (key: string, acked: Readonly<Record<string, number>> = {}) => ({
  type: "hello",
  key,
  serviceId: "svc-mate",
  origin: "https://mate-1234.prg1.zerops.app",
  run: RUN,
  acked,
});

/** HQ's `acked` on a link: what it holds of the run `run`'s up values. */
const hqHolds = (socket: FakeSocket, values: Readonly<Record<string, number>> = {}, run = RUN) =>
  socket.hear({ type: "acked", run, values });

/** HQ admits the key: its welcome on the link, then what it holds of this run (nothing). */
const admit = (socket: FakeSocket, values: Readonly<Record<string, number>> = {}) => {
  socket.hear(WELCOME);
  hqHolds(socket, values);
};

/** A link over a fake HQ, a socket per connect, the project's key `zk-1` unless a test takes it. */
const engineRig = (
  options: {
    /** The container holds no key until the test gives it one. */
    readonly keyless?: boolean;
    readonly everyMs?: number;
    readonly reconnectDelaysMs?: ReadonlyArray<number>;
    readonly serverVersion?: string | undefined;
    readonly serviceId?: string;
    /** The Mate's public origin; its container's own unless a test takes it away. */
    readonly publicOrigin?: string | undefined;
    readonly observeCredential?: (credential: string | null) => Effect.Effect<boolean>;
    readonly overview?: () => MateOverview;
    readonly operator?: () => MateOperator;
    readonly runs?: () => ReadonlyArray<HqRun>;
    /** One link's side of the tasks, given its sender of taken stop acknowledgments; none: the Mate works none. */
    readonly tasks?:
      | TaskLink
      | ((sendStopAck: (ack: TaskStopAckUp) => Effect.Effect<void>) => TaskLink);
    readonly crewsLetGo?: (taskId: string) => Effect.Effect<boolean>;
    readonly inventory?: Parameters<typeof makeZeropsHqLink>[0]["inventory"];
    readonly attention?: Stream.Stream<MateAttention>;
    readonly health?: Stream.Stream<MateHealth>;
    /** The report cannot be read. */
    readonly unread?: boolean;
    /** The down values the Mate kept, shared across rigs that stand for one Mate's restarts. */
    readonly values?: LinkValues;
    readonly run?: string;
    readonly signIns?: Parameters<typeof makeZeropsHqLink>[0]["signIns"];
    readonly signInAttempts?: Parameters<typeof makeZeropsHqLink>[0]["signInAttempts"];
    readonly mateState?: Parameters<typeof makeZeropsHqLink>[0]["mateState"];
    readonly draftMerged?: Parameters<typeof makeZeropsHqLink>[0]["draftMerged"];
    /** Where the key came from; none: the container's own. */
    readonly keySource?: () => "handed" | "store";
    readonly chief?: Parameters<typeof makeZeropsHqLink>[0]["chief"];
    readonly automation?: Parameters<typeof makeZeropsHqLink>[0]["automation"];
    readonly mateRecord?: Parameters<typeof makeZeropsHqLink>[0]["mateRecord"];
    readonly organization?: Parameters<typeof makeZeropsHqLink>[0]["organization"];
    readonly usage?: UsageLink;
    readonly closeForBrowser?: Effect.Effect<void>;
    readonly end?: Parameters<typeof makeZeropsHqLink>[0]["end"];
    readonly loaderWake?: Parameters<typeof makeZeropsHqLink>[0]["loaderWake"];
    readonly loaderMissedHq?: Effect.Effect<boolean>;
    readonly valuesMoved?: Effect.Effect<void>;
    readonly zeropsTakesKey?: Effect.Effect<boolean>;
  } = {},
) =>
  Effect.gen(function* () {
    const key = yield* Ref.make<string | undefined>(options.keyless === true ? undefined : "zk-1");
    const values = options.values ?? (yield* memoryLinkValues());
    /** How often the link read the overview. */
    const reads = { count: 0 };
    const changes = yield* PubSub.unbounded<void>();
    // The env store the key is read from, as `ZeropsMateKey` tells its changes.
    let storeRevision = 0;
    const storeChanged = yield* PubSub.unbounded<void>();
    const keyStore = {
      lastSource: Effect.sync(() => options.keySource?.() ?? "snapshot"),
      revision: Effect.sync(() => storeRevision),
      changedSince: (mark: number) =>
        Effect.scoped(
          Effect.gen(function* () {
            const told = yield* PubSub.subscribe(storeChanged);
            while (storeRevision <= mark) yield* PubSub.take(told);
          }),
        ),
    };
    /** A write to the env store (its key or HQ origin), as zcp's configure or a token edit makes. */
    const writeStore = Effect.gen(function* () {
      storeRevision += 1;
      yield* PubSub.publish(storeChanged, undefined);
    });
    const sockets: Array<FakeSocket> = [];
    const dials: Array<Readonly<Record<string, string>>> = [];
    let deliveries = 0;
    const taskLink = options.tasks;
    const link = yield* makeZeropsHqLink({
      hqOrigin: "https://hq.test/",
      serviceId: options.serviceId ?? "svc-mate",
      ...(options.serverVersion === undefined ? {} : { serverVersion: options.serverVersion }),
      publicOrigin:
        "publicOrigin" in options ? options.publicOrigin : "https://mate-1234.prg1.zerops.app",
      readKey: Ref.get(key),
      keyStore,
      connect: (url, headers) => {
        dials.push(headers);
        const socket = new FakeSocket(url);
        sockets.push(socket);
        return socket;
      },
      report: Effect.sync(() => {
        reads.count += 1;
        if (options.unread === true) return Option.none();
        return Option.some({
          summary: options.overview?.() ?? overview("Add a login page"),
          ...(options.operator === undefined ? {} : { operator: options.operator() }),
          ...(options.runs === undefined ? {} : { runs: options.runs() }),
        });
      }),
      deliveryId: Effect.sync(() => deliveryIdOf(++deliveries)),
      ...(taskLink === undefined
        ? {}
        : {
            tasks: {
              open: (_sendReport, sendStopAck) =>
                Effect.succeed(typeof taskLink === "function" ? taskLink(sendStopAck) : taskLink),
            },
          }),
      ...(options.crewsLetGo === undefined ? {} : { crewsLetGo: options.crewsLetGo }),
      changes: Stream.fromPubSub(changes),
      ...(options.inventory === undefined ? {} : { inventory: options.inventory }),
      attention: options.attention ?? Stream.never,
      ...(options.health === undefined ? {} : { health: options.health }),
      ...(options.observeCredential === undefined
        ? {}
        : { observeCredential: options.observeCredential }),
      values,
      run: options.run ?? RUN,
      ...(options.signIns === undefined ? {} : { signIns: options.signIns }),
      ...(options.signInAttempts === undefined ? {} : { signInAttempts: options.signInAttempts }),
      ...(options.mateState === undefined ? {} : { mateState: options.mateState }),
      ...(options.draftMerged === undefined ? {} : { draftMerged: options.draftMerged }),
      ...(options.chief === undefined ? {} : { chief: options.chief }),
      ...(options.automation === undefined ? {} : { automation: options.automation }),
      ...(options.organization === undefined ? {} : { organization: options.organization }),
      ...(options.mateRecord === undefined ? {} : { mateRecord: options.mateRecord }),
      ...(options.usage === undefined ? {} : { usage: options.usage }),
      ...(options.closeForBrowser === undefined
        ? {}
        : { closeForBrowser: options.closeForBrowser }),
      ...(options.end === undefined ? {} : { end: options.end }),
      ...(options.loaderWake === undefined ? {} : { loaderWake: options.loaderWake }),
      ...(options.loaderMissedHq === undefined ? {} : { loaderMissedHq: options.loaderMissedHq }),
      ...(options.valuesMoved === undefined ? {} : { valuesMoved: options.valuesMoved }),
      ...(options.zeropsTakesKey === undefined ? {} : { zeropsTakesKey: options.zeropsTakesKey }),
      reconnectDelaysMs: options.reconnectDelaysMs ?? [20],
      ...(options.everyMs === undefined ? {} : { overviewEveryMs: options.everyMs }),
    });
    return { link, key, values, changes, sockets, dials, reads, writeStore };
  });

const emptyDatabase = NodeSqliteClient.layer({ filename: ":memory:" });
const rig = (options?: Parameters<typeof engineRig>[0]) =>
  engineRig(options).pipe(Effect.provide(emptyDatabase));

/** Opens the newest socket the link made, on the test's clock. */
const opened = (sockets: ReadonlyArray<FakeSocket>, index: number) =>
  Effect.gen(function* () {
    yield* TestClock.adjust(Duration.zero);
    const socket = sockets[index];
    if (socket === undefined) return yield* Effect.die(`no socket ${String(index)} yet`);
    socket.emit("open");
    yield* TestClock.adjust(Duration.zero);
    return socket;
  });

/** Opens the newest socket the link made and HQ admits it, on the test's clock. */
const linked = (sockets: ReadonlyArray<FakeSocket>, index: number) =>
  Effect.gen(function* () {
    const socket = yield* opened(sockets, index);
    admit(socket);
    yield* TestClock.adjust(Duration.zero);
    return socket;
  });

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const store = yield* readLinkStore; → const store = undefined;
it.effect("HL-STORE: The first committed hello names the engine store that holds the message", () =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO engine_work_message VALUES ('ask', '{}')`;
    const { sockets } = yield* engineRig();
    const origin = yield* (yield* makeRecords).origin;
    expect((yield* opened(sockets, 0)).sent[0]).toEqual({ ...hello("zk-1"), store: origin });
  }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | ...(store === undefined ? {} : { store }), → ...(store === undefined || admitted !== undefined ? {} : { store }),
it.effect(
  "HL-STORE-REDIAL: A redial keeps the store read before the first dial even if the origin becomes unreadable",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const store = yield* (yield* makeRecords).origin;
      let reads = 0;
      yield* Effect.gen(function* () {
        const { sockets } = yield* engineRig();
        const first = yield* linked(sockets, 0);
        expect(reads).toBe(1);
        yield* sql`DROP TABLE engine_origin`;
        first.closeWith(1012);
        const next = yield* opened(sockets, 1);
        expect(next.sent[0]).toHaveProperty("store", store);
        expect(reads).toBe(1);
      }).pipe(
        Effect.provideService(Statement.CurrentTransformer, (statement) => {
          if (statement.compile()[0].includes("FROM engine_origin")) reads++;
          return Effect.succeed(statement);
        }),
      );
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const run = options.run; → const run = store ?? options.run;
it.effect("HL-STORE-RUN: A new run on the same database keeps its store name", () =>
  Effect.gen(function* () {
    const origin = yield* (yield* makeRecords).origin;
    for (const run of [RUN, "run-2"]) {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* engineRig({ run });
          expect((yield* opened(sockets, 0)).sent[0]).toMatchObject({ run, store: origin });
        }),
      );
    }
  }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | return isLinkStore(origin) ? origin : undefined; → return isLinkStore(origin) ? origin : "0000000000000000";
it.effect(
  "HL-STORE-UNKNOWN: An empty, malformed or unreadable origin leaves the hello without a store and the link opens",
  () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const check = Effect.gen(function* () {
        const { sockets, link } = yield* engineRig();
        const socket = yield* linked(sockets, 0);
        expect(socket.sent[0]).toEqual(hello("zk-1"));
        expect(yield* link.standing).toMatchObject({ kind: "linked" });
      }).pipe(Effect.scoped);
      for (const value of [
        "",
        "none",
        "ABCDEF0123456789",
        "0123456789abcde",
        "0123456789abcdef0",
        "0123456789abcdeg",
      ]) {
        yield* sql`UPDATE engine_origin SET origin = ${value}`;
        yield* check;
      }
      yield* sql`DELETE FROM engine_origin`;
      yield* check;
      yield* sql`DROP TABLE engine_origin`;
      yield* check;
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | yield* awaitUpdateCommitted; → yield* Effect.void;
it.effect(
  "HL-STORE-CANDIDATE: A candidate with the database open waits for commitment before its first dial",
  () =>
    Effect.gen(function* () {
      yield* Effect.addFinalizer(() => Effect.sync(() => beginLoaderAttempt(undefined)));
      beginLoaderAttempt({
        id: "12.ab12cd34.a",
        kind: "candidate",
        slot: "a",
        watchdogFd: undefined,
        statePath: undefined,
      });
      const store = yield* (yield* makeRecords).origin;
      const { sockets } = yield* engineRig();
      yield* TestClock.adjust(Duration.zero);
      const before = sockets.length;
      commitUpdateCandidate(0);
      expect(before).toBe(0);
      expect((yield* opened(sockets, 0)).sent[0]).toHaveProperty("store", store);
    }).pipe(Effect.provide(sqliteWithEngineTables)),
);

const ZCP_READ_AT = "2026-11-29T08:00:00Z";
const NEXT_ZCP_READ_AT = "2026-11-29T08:00:01Z";
const REPORT_AT = "2026-11-29T08:10:00.000Z";
const NEXT_REPORT_AT = "2026-11-29T08:10:00.001Z";
const INVENTORY_CHAT = ConversationId.make("checkout-chat");
const INVENTORY_LEASE = {
  kind: "lease",
  repo: "app",
  host: "pool-1",
  alias: "pool-1",
  branch: "navigation",
  head: "0123456789012345678901234567890123456789",
  unsaved: 2,
  unpushed: 1,
} as const;
const INVENTORY_READ: ZcpInventory = {
  readAt: ZCP_READ_AT,
  hosts: [{ host: INVENTORY_LEASE.host, answered: true }],
  lines: [INVENTORY_LEASE],
};
const INVENTORY_WRITER: InventoryWriters = {
  bindings: [
    {
      alias: INVENTORY_LEASE.alias,
      branch: INVENTORY_LEASE.branch,
      conversationId: INVENTORY_CHAT,
    },
  ],
  runs: [{ conversationId: INVENTORY_CHAT, running: true, helpersOnDraft: false }],
  crew: [],
};
const inventoryFrame = (at: string, running: boolean, version = 1) => ({
  type: "inventory",
  version,
  at,
  lines: [
    {
      ...INVENTORY_LEASE,
      holder: { conversationId: INVENTORY_CHAT },
      ...(running ? { writes: INVENTORY_LEASE.branch } : {}),
    },
  ],
  unobserved: [],
});
const inventories = (socket: FakeSocket) => socket.sent.filter(({ type }) => type === "inventory");

const inventoryRig = (capabilities: ReadonlyArray<string> = ["inventory"]) =>
  Effect.gen(function* () {
    yield* TestClock.setTime(Date.parse(REPORT_AT));
    const observations = yield* Ref.make<ZcpInventory | undefined>(INVENTORY_READ);
    const writers = yield* Ref.make(INVENTORY_WRITER);
    const changes = yield* PubSub.unbounded<"refresh" | "writers" | "settled">();
    /** How often an older zcp was asked for inventory. */
    const unknownAsks = yield* Ref.make(0);
    const status = yield* Ref.make<{ readonly capabilities: ReadonlyArray<string> } | undefined>({
      capabilities,
    });
    const { sockets } = yield* rig({
      inventory: {
        status: Ref.get(status),
        read: capabilities.includes("inventory")
          ? Ref.get(observations)
          : Ref.update(unknownAsks, (count) => count + 1).pipe(Effect.as(undefined)),
        writers: Ref.get(writers),
        changes: Stream.fromPubSub(changes),
      },
    });
    return { sockets, observations, writers, changes, unknownAsks, status };
  });

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const known = reports !== undefined; → const known = true;
it.effect(
  "HL-INVENTORYLATE: A zcp whose status was not read as the Mate started is asked again at the next change, any kind, and its copies go up then; breaks: one missed answer hides a Mate's copies until its next restart",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, changes, status } = yield* inventoryRig();
        yield* Ref.set(status, undefined);
        const socket = yield* linked(sockets, 0);
        expect(inventories(socket)).toEqual([]);
        yield* Ref.set(status, { capabilities: ["inventory"] });
        yield* PubSub.publish(changes, "writers");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([inventoryFrame(REPORT_AT, true)]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | : Deferred.await(overviewSent).pipe( → : Deferred.await(answered).pipe(
it.effect(
  "HL21: zcp's whole inventory is read once in a server run and again at its lease answers, never because a link opened, and goes up after the overview, with a later time than the prior report, to each link whose HQ does not hold it; breaks: every relink asks zcp for the whole inventory, or the Mate speaks before the overview",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations } = yield* inventoryRig();
        const first = yield* opened(sockets, 0);
        first.hear(WELCOME);
        yield* TestClock.adjust(Duration.zero);
        expect(first.sent.map(({ type }) => type)).toEqual(["hello"]);
        hqHolds(first);
        yield* TestClock.adjust(Duration.zero);
        expect(first.sent.map(({ type }) => type)).toEqual(["hello", "overview", "inventory"]);
        expect(inventories(first)).toEqual([inventoryFrame(REPORT_AT, true)]);

        first.emit("close");
        yield* Ref.set(observations, {
          ...INVENTORY_READ,
          readAt: NEXT_ZCP_READ_AT,
          hosts: [...INVENTORY_READ.hosts, { host: "pool-2", answered: false }],
        });
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        yield* TestClock.setTime(Date.parse(REPORT_AT) - 1);
        admit(second);
        yield* TestClock.adjust(Duration.zero);
        expect(second.sent.map(({ type }) => type)).toEqual(["hello", "overview", "inventory"]);
        expect(inventories(second)).toEqual([inventoryFrame(NEXT_REPORT_AT, true)]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (same && to.hq.get("inventory") === held?.version) return; → if (false) return;
it.effect(
  "HL22: An equal inventory waits for a changed line or host; breaks: a fresh read time alone floods the link",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations, changes } = yield* inventoryRig();
        const socket = yield* linked(sockets, 0);
        yield* Ref.set(observations, { ...INVENTORY_READ, readAt: NEXT_ZCP_READ_AT });
        yield* TestClock.adjust(Duration.millis(1));
        yield* PubSub.publish(changes, "refresh");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([inventoryFrame(REPORT_AT, true)]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const at = Math.max(now, lastSentAt + 1); → const at = Math.max(now, lastSentAt);
it.effect(
  "HL23: A writer stopping sends the last inventory with a later time and the writer withdrawn; breaks: a writer-only change asks zcp or leaves a ready Draft working",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations, writers, changes } = yield* inventoryRig();
        const socket = yield* linked(sockets, 0);
        yield* Ref.set(observations, {
          ...INVENTORY_READ,
          readAt: NEXT_ZCP_READ_AT,
          lines: [{ ...INVENTORY_LEASE, unsaved: 0 }],
        });
        yield* Ref.set(writers, { ...INVENTORY_WRITER, runs: [] });
        yield* PubSub.publish(changes, "writers");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([
          inventoryFrame(REPORT_AT, true),
          inventoryFrame(NEXT_REPORT_AT, false, 2),
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (read === undefined) return; → if (read === undefined) return yield* publish();
it.effect(
  "HL24: A failed inventory read leaves the link and the last report standing; breaks: zcp going down clears HQ's work or takes the Mate offline",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations, writers, changes } = yield* inventoryRig();
        const socket = yield* linked(sockets, 0);
        yield* Ref.set(observations, undefined);
        yield* Ref.set(writers, { ...INVENTORY_WRITER, runs: [] });
        yield* PubSub.publish(changes, "refresh");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([inventoryFrame(REPORT_AT, true)]);
        socket.hear({ type: "ping" });
        yield* TestClock.adjust(Duration.zero);
        expect(socket.sent.at(-1)).toEqual({ type: "pong" });
        yield* TestClock.adjust(Duration.millis(10));
        yield* PubSub.publish(changes, "writers");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([
          inventoryFrame(REPORT_AT, true),
          inventoryFrame("2026-11-29T08:10:00.010Z", false, 2),
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | status.capabilities?.includes("inventory") === true; → status.capabilities?.includes("previews") === true;
it.effect(
  "HL25: An older zcp is never asked for inventory and sends no frame; breaks: every run asks an older zcp for an unknown verb",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, changes, unknownAsks } = yield* inventoryRig(["previews"]);
        const socket = yield* linked(sockets, 0);
        yield* PubSub.publish(changes, "settled");
        socket.hear({ type: "ping" });
        yield* TestClock.adjust(Duration.zero);
        expect(socket.sent.map(({ type }) => type)).toEqual(["hello", "overview", "pong"]);
        expect(socket.closed).toBe(false);
        expect(yield* Ref.get(unknownAsks)).toBe(0);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const bytes = linkFrameBytes(frame); → const bytes = frame.length;
it.effect(
  "HL26: An inventory over the byte limit leaves the entire report at HQ standing; breaks: an oversized frame closes the link",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations, changes } = yield* inventoryRig();
        const socket = yield* linked(sockets, 0);
        yield* Ref.set(observations, {
          ...INVENTORY_READ,
          readAt: NEXT_ZCP_READ_AT,
          lines: [{ ...INVENTORY_LEASE, repo: "€".repeat(MATE_LINK_FRAME_MAX / 2) }],
        });
        yield* PubSub.publish(changes, "refresh");
        yield* TestClock.adjust(Duration.zero);
        expect(inventories(socket)).toEqual([inventoryFrame(REPORT_AT, true)]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (value.lines.length > MATE_INVENTORY_LINES_MAX) { → if (value.lines.length > MATE_INVENTORY_LINES_MAX + 1) {
it.effect(
  "HL27: An inventory over the line limit leaves the link and the entire previous report standing; breaks: HQ forgets omitted copies or the sender closes the link",
  () => {
    const logged: Array<string> = [];
    const logger = Logger.make(({ message }) => void logged.push(JSON.stringify(message)));
    return Effect.scoped(
      Effect.gen(function* () {
        const { sockets, observations, changes } = yield* inventoryRig();
        const socket = yield* linked(sockets, 0);
        yield* Ref.set(observations, {
          ...INVENTORY_READ,
          readAt: NEXT_ZCP_READ_AT,
          lines: Array.from({ length: MATE_INVENTORY_LINES_MAX + 1 }, () => INVENTORY_LEASE),
        });
        yield* PubSub.publish(changes, "refresh");
        yield* TestClock.adjust(Duration.zero);
        socket.hear({ type: "ping" });
        yield* TestClock.adjust(Duration.zero);
        expect(socket.sent.at(-1)).toEqual({ type: "pong" });
        expect(inventories(socket)).toEqual([inventoryFrame(REPORT_AT, true)]);
        expect(logged.some((line) => line.includes("line limit"))).toBe(true);
      }),
    ).pipe(Effect.provide(Logger.layer([logger], { mergeWithExisting: false })));
  },
);

/** The admission HQ names for the key, and a later one: a new admission, even of the same key. */
const ADMISSION_A = "0b6f3c1e-2d4a-4e5f-8a7b-9c0d1e2f3a4b";
const ADMISSION_B = "7e8f9a0b-1c2d-4e3f-a4b5-c6d7e8f9a0b1";

/** The hello of a link whose key is read from the env store. */
const storeHello = (key: string) => ({
  type: "hello",
  key,
  serviceId: "zcp",
  origin: "https://mate.test",
  run: RUN,
  acked: {},
});

/** A link whose key and its refusals come from the env store's reader, its first socket open. */
const keyRig = Effect.gen(function* () {
  let store = '{"ZCP_API_KEY":"old-key"}';
  const storePath = "/test/env-store.json";
  const fs = FileSystem.makeNoop({
    readFileString: () => Effect.sync(() => store),
    writeFileString: (_path, value) =>
      Effect.sync(() => {
        store = value;
      }),
  });
  const reader = yield* make({
    fs,
    storePath,
    snapshot: undefined,
    watch: () => ({ dispose: () => {} }),
  });
  const sockets: Array<FakeSocket> = [];
  const connected = yield* Queue.unbounded<FakeSocket>();
  const ended: Array<unknown> = [];
  /** What Zerops answers the Mate's own read with its key. */
  const zerops = { status: 200, asked: 0 };
  yield* makeZeropsHqLink({
    hqOrigin: "https://hq.test",
    serviceId: "zcp",
    publicOrigin: "https://mate.test",
    end: (subject) => Effect.sync(() => void ended.push(subject)),
    readKey: Effect.andThen(reader.invalidate, reader.read),
    ...(reader.refusal === undefined ? {} : { keyRefusal: reader.refusal }),
    zeropsTakesKey: Effect.suspend(() =>
      requestWithMateKey(reader, () =>
        Effect.sync(() => {
          zerops.asked += 1;
          return { status: zerops.status };
        }),
      ),
    ).pipe(Effect.map(({ response }) => response?.status === 200)),
    connect: (url) => {
      const socket = new FakeSocket(url);
      sockets.push(socket);
      Queue.offerUnsafe(connected, socket);
      return socket;
    },
    report: Effect.succeed(Option.none()),
    deliveryId: Effect.die("no delivery on this link"),
    changes: Stream.never,
    attention: Stream.never,
    run: RUN,
    reconnectDelaysMs: [20],
  }).pipe(Effect.provide(emptyDatabase));
  const socket = yield* Queue.take(connected);
  socket.emit("open");
  yield* TestClock.adjust(Duration.zero);
  return { reader, sockets, connected, fs, storePath, ended, zerops };
});

/** HQ's welcome on a link whose key is read from the env store, naming `admission`. */
const hearWelcome = (socket: FakeSocket, admission: string) =>
  socket.hear({ ...WELCOME, admission });

const decodeShell = Schema.decodeUnknownSync(OrchestrationThreadShell);

const PROJECT = ProjectId.make("project-1");

const chat = (
  id: string,
  extra: object = {},
  state: EngineChat["state"] = { kind: "idle" },
): EngineChat => ({
  state,
  shell: decodeShell({
    id,
    projectId: PROJECT,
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

/** A projection the service reads, its chats by id, and each chat read alone (`one`). */
const projectionOf = (threads: ReadonlyArray<EngineChat>) => ({
  rows: new Map(threads.map((thread) => [thread.shell.id as string, thread])),
  asked: { one: [] as Array<string> },
  /** The chats whose read fails. */
  failing: new Set<string>(),
  /** Told as each chat's read starts. */
  reading: (_id: string): Effect.Effect<void> => Effect.void,
});

/** The service over `projection`, started by a first read. */
const attentionFor = (projection: ReturnType<typeof projectionOf>) =>
  Effect.gen(function* () {
    const events = yield* PubSub.unbounded<AttentionEvent>();
    const attention = yield* makeZeropsMateAttention({
      environmentId: EnvironmentId.make("env-1"),
      epoch: 1,
      incarnation: "boot-1",
      project: Effect.succeed(Option.some(PROJECT)),
      threadsOf: (projectId) =>
        Effect.sync(() =>
          [...projection.rows.values()].filter((thread) => thread.shell.projectId === projectId),
        ),
      thread: (threadId: ThreadId) =>
        Effect.gen(function* () {
          projection.asked.one.push(threadId);
          yield* projection.reading(threadId);
          if (projection.failing.has(threadId)) return yield* Effect.fail("projection unavailable");
          return Option.fromNullishOr(projection.rows.get(threadId));
        }),
      domainEvents: Stream.fromPubSub(events),
    });
    const threadMoved = (threadId: string) =>
      PubSub.publish(events, { aggregateKind: "thread", aggregateId: threadId as ThreadId });
    yield* attention.current;
    return { attention, threadMoved };
  });

/** The first value the service publishes at `revision`. */
const atRevision = (changes: Stream.Stream<MateAttention>, revision: number) =>
  changes.pipe(
    Stream.filter((value) => value.source.revision === revision),
    Stream.runHead,
    Effect.map(Option.getOrThrow),
  );

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (trimmed !== undefined && /^[A-Za-z0-9._+-]{1,64}$/u.test(trimmed)) { → if (trimmed !== undefined) {
it.effect(
  "HL18: The dial names the Mate's version and service to HQ in its upgrade headers, and leaves out one that is empty or holds a character outside a plain version's; breaks: HQ cannot tell which build a refused Mate runs, or a stray character in a version fails every dial and the Mate never links",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const examples = [
          {
            serverVersion: "1.2.3-dev.abc",
            serviceId: "svc_1",
            expected: { "X-Mate-Version": "1.2.3-dev.abc", "X-Mate-Service": "svc_1" },
          },
          { serverVersion: "1.2 3\n", serviceId: "", expected: {} },
          {
            serverVersion: "v".repeat(65),
            serviceId: "svc_1",
            expected: { "X-Mate-Service": "svc_1" },
          },
          {
            serverVersion: "  1.2.3-dev_1+abc  ",
            serviceId: "\tsvc_1 ",
            expected: { "X-Mate-Version": "1.2.3-dev_1+abc", "X-Mate-Service": "svc_1" },
          },
          {
            serverVersion: undefined,
            serviceId: "svc_1",
            expected: { "X-Mate-Service": "svc_1" },
          },
          {
            serverVersion: "v".repeat(64),
            serviceId: "svc/1",
            expected: { "X-Mate-Version": "v".repeat(64) },
          },
        ];
        for (const { serverVersion, serviceId, expected } of examples) {
          const { dials } = yield* rig({ serverVersion, serviceId });
          yield* TestClock.adjust(Duration.zero);
          assert.deepStrictEqual(dials[0], expected);
        }
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const url = `${options.hqOrigin.replace(/^http/u, "ws").replace(/\/+$/u, "")}/api/mate/link`; → const url = `${options.hqOrigin.replace(/^http/u, "ws").replace(/\/+$/u, "")}/api/mate/link/${options.serviceId}`;
it.effect(
  "HL1: A link opens at HQ's link address with the project's key in its first frame and nothing in the URL, answers only pings until HQ's welcome and what it holds of the run, then sends the whole overview, and the next link presents the key the container holds then",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { link, key, sockets } = yield* rig();
        const first = yield* opened(sockets, 0);
        assert.strictEqual(first.url, "wss://hq.test/api/mate/link");
        first.hear({ type: "ping" });
        yield* TestClock.adjust(Duration.seconds(1));
        assert.deepStrictEqual(first.sent, [hello("zk-1"), { type: "pong" }]);
        assert.deepStrictEqual(yield* link.standing, { kind: "not-linked" });
        admit(first);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(first.sent.slice(2), [
          { type: "overview", full: true, overview: overview("Add a login page"), version: 1 },
        ]);
        assert.deepStrictEqual(yield* link.standing, { kind: "linked" });
        yield* Ref.set(key, "zk-2");
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        assert.deepStrictEqual(second.sent, [hello("zk-2")]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const acked = yield* values.acked; → const acked = {};
it.effect(
  "HL2: A link's hello names the server's run and the version of each down value the Mate holds, read at every dial: a value HQ sends is held at its version once its writer kept it, and named in the next hello, and one of a kind it does not know is passed by; breaks: HQ sends every value again on each link, or names one the Mate never kept",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, values } = yield* rig({
          observeCredential: (credential) => Effect.succeed(credential !== "refused"),
        });
        const first = yield* linked(sockets, 0);
        assert.deepStrictEqual(first.sent[0], hello("zk-1"));
        first.hear({ type: "owner", version: 3, userId: "jan" });
        first.hear({ type: "chief", version: 2, chief: { projectId: "chief-project" } });
        // An HQ of an earlier release still sends it: this build does not know the kind.
        first.hear({ type: "git-credential", credential: "ORG.secret", version: 4 });
        first.hear({ type: "observe-credential", id: "o-1", credential: "refused", version: 5 });
        first.hear({ type: "provider-keys", keys: [], version: 0 });
        yield* TestClock.adjust(Duration.zero);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const acked = { owner: 3, chief: 2, "provider-keys": 0 };
        assert.deepStrictEqual((yield* opened(sockets, 1)).sent, [hello("zk-1", acked)]);
        assert.deepStrictEqual(yield* values.acked, acked);
      }),
    ),
);

/** The Mate's attention as `ZeropsMateAttention.changes` gives it: its current value on each subscription. */
const ATTENTION: MateAttention = {
  source: {
    environmentId: EnvironmentId.make("env-1"),
    epoch: 1,
    incarnation: "run-1",
    revision: 1,
  },
  mainThreadId: null,
  lastThreadId: null,
  working: 0,
  waiting: 0,
  results: [],
  questions: [],
  truncated: false,
};

const HEALTH: MateHealth = {
  source: ATTENTION.source,
  sampledAt: "2026-11-29T08:00:00.000Z",
  evidence: {
    status: "ok",
    severity: "warning",
    resources: [],
    memory: null,
    io: null,
    disk: { free: 5, total: 10 },
    unavailable: [],
  },
};

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (ready === undefined) return sendValues(values); → if (true) return sendValues(values);
it.effect(
  "HL-FIRSTFRAME: A link's first frame carries the overview, the attention and the health together, and an attention that moves after it goes at once in its own frame; breaks: every Mate that relinks after a release makes HQ store and announce it three times, or a question waits behind the overview's window",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const attention = yield* SubscriptionRef.make(ATTENTION);
        const { sockets } = yield* rig({
          attention: SubscriptionRef.changes(attention),
          health: Stream.concat(Stream.make(HEALTH), Stream.never),
        });
        const socket = yield* linked(sockets, 0);
        const values = () => socket.wire.filter(({ type }) => type === "values");
        expect(values()).toEqual([
          {
            type: "values",
            overview: { full: true, overview: overview("Add a login page"), version: 1 },
            attention: { attention: ATTENTION, version: 1 },
            health: { health: HEALTH, version: 1 },
          },
        ]);
        const asked = { ...ATTENTION, truncated: true };
        yield* SubscriptionRef.set(attention, asked);
        yield* TestClock.adjust(Duration.zero);
        expect(values().slice(1)).toEqual([
          { type: "values", attention: { attention: asked, version: 2 } },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (linkFrameBytes(frame) <= MATE_LINK_FRAME_MAX) { → if (false) {
it.effect(
  "HL-FEWFRAMES: A first report over the byte limit goes in as few frames as hold it, the small values together; breaks: a Mate with a large report makes HQ store it once per value after every release",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const operator: MateOperator = { update: null, standUp: null };
        const page = { label: "x".repeat(100), purpose: "app" as const, path: "/" };
        const bytesOf = (pages: ReadonlyArray<unknown>) => linkFrameBytes(JSON.stringify(pages));
        const pages = Array.from(
          {
            length: Math.floor(
              (MATE_LINK_FRAME_MAX - 300) / bytesOf([{ key: "page-100", ...page }]),
            ),
          },
          (_, i) => ({ key: `page-${100 + i}`, ...page }),
        );
        const large: HqRun = {
          ...mainRun,
          pages: { state: "described", pages },
          pagesAt: { commit: "c".repeat(40) },
        };
        const { sockets } = yield* rig({
          runs: () => [large],
          operator: () => operator,
          attention: Stream.make(ATTENTION),
          health: Stream.concat(Stream.make(HEALTH), Stream.never),
        });
        const socket = yield* linked(sockets, 0);
        const values = socket.wire.filter(({ type }) => type === "values");
        expect(
          values.map(({ type: _type, ...members }) => Object.keys(members).toSorted()),
        ).toEqual([["attention", "health", "operator", "overview"], ["runs"]]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (Option.isNone(report)) return yield* tellReport({}); → if (Option.isNone(report)) return;
it.effect(
  "HL-UNREAD: A Mate whose report cannot be read still tells its attention; breaks: a question the Mate asks its person never reaches HQ while its settings cannot be read",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets } = yield* rig({ unread: true, attention: Stream.make(ATTENTION) });
        const socket = yield* linked(sockets, 0);
        expect(socket.sent.slice(1)).toEqual([
          { type: "attention", attention: ATTENTION, version: 1 },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (hq.get(kind) === version) return undefined; → if (false) return undefined;
it.effect(
  "HL29: A relink sends only the up values HQ's acked does not hold of this run: one it holds at the last version goes in no frame, one it holds at another goes again, and the overview changed meanwhile goes as its sections; breaks: every relink sends HQ the whole Mate, or HQ misses a value it never stored",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let title = "Add a login page";
        const { sockets } = yield* rig({
          overview: () => overview(title),
          attention: Stream.make(ATTENTION),
        });
        const first = yield* linked(sockets, 0);
        expect(first.sent.slice(1)).toEqual([
          { type: "overview", full: true, overview: overview(title), version: 1 },
          { type: "attention", attention: ATTENTION, version: 1 },
        ]);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        admit(second, { summary: 1, attention: 1 });
        yield* TestClock.adjust(Duration.zero);
        expect(second.sent).toEqual([hello("zk-1")]);

        second.emit("close");
        title = "Add a sign-up page";
        yield* TestClock.adjust(Duration.seconds(1));
        const third = yield* opened(sockets, 2);
        admit(third, { summary: 1, attention: 0 });
        yield* TestClock.adjust(Duration.zero);
        expect(third.sent.slice(1)).toEqual([
          {
            type: "overview",
            full: false,
            sections: { mainConversation: title, conversations: [] },
            version: 2,
          },
          { type: "attention", attention: ATTENTION, version: 1 },
        ]);
      }),
    ),
);

const mainRun: HqRun = {
  slot: "main",
  repo: "app",
  part: "appstage",
  host: "appstage",
  commit: "a".repeat(40),
  address: "https://appstage-a001-3000.prg1.zerops.app",
  state: "running",
};
const previewRun: HqRun = {
  slot: "preview",
  repo: "app",
  part: "appstage",
  host: "appc15",
  change: 15,
  role: "changed",
  commit: "b".repeat(40),
  state: "building",
};

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (hq.get("runs") === version) return undefined; → if (hq.get("runs") !== undefined) return undefined;
it.effect(
  "HL42: What runs for the application goes up whole as the runs value after the overview, again with a raised version and a later time when it changes, in no frame while it holds, and on a relink only when HQ does not hold its version; breaks: a change's card opens a preview the Mate deleted, or every relink sends HQ runs it holds",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let runs: ReadonlyArray<HqRun> = [mainRun];
        const { sockets, changes } = yield* rig({ runs: () => runs });
        const runsOf = (socket: FakeSocket) => socket.sent.filter(({ type }) => type === "runs");
        const first = yield* linked(sockets, 0);
        runs = [previewRun, mainRun];
        yield* PubSub.publish(changes, undefined);
        yield* TestClock.adjust(Duration.seconds(1));
        runs = runs.map((run) => ({ ...run }));
        yield* PubSub.publish(changes, undefined);
        yield* TestClock.adjust(Duration.seconds(1));
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        admit(second, { summary: 1, runs: 2 });
        yield* TestClock.adjust(Duration.zero);
        second.emit("close");
        yield* TestClock.adjust(Duration.seconds(1));
        const third = yield* opened(sockets, 2);
        admit(third, { summary: 1, runs: 1 });
        yield* TestClock.adjust(Duration.zero);
        const told = [...runsOf(first), ...runsOf(second), ...runsOf(third)];
        expect(first.sent[1]?.type).toBe("overview");
        expect(told.map((frame) => [frame["version"], frame["runs"]])).toEqual([
          [1, [mainRun]],
          [2, [previewRun, mainRun]],
          [2, [previewRun, mainRun]],
        ]);
        const times = told.map((frame) => Date.parse(String(frame["at"])));
        expect(times[0]! < times[1]! && times[1]! < times[2]!).toBe(true);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | trimmed[index] = pagesLeftOut(trimmed[index]!); → trimmed.splice(index, 1);
it.effect(
  "HL-RUNSFIT: A runs report over a frame's bound goes up within it with the largest pages sent as unknown, the smaller ones and every run kept; breaks: one copy's long page file leaves HQ with no runs at all, or a run vanishes from its change's card",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const pagesOf = (count: number, at: string): HqRun => ({
          ...mainRun,
          pages: {
            state: "described",
            pages: Array.from({ length: count }, (_, i) => ({
              key: `page-${i}`,
              label: "x".repeat(255),
              purpose: "app" as const,
              path: `/${"p".repeat(200)}/${i}`,
            })),
          },
          pagesAt: { commit: at },
        });
        const large = { ...pagesOf(200, "c".repeat(40)), slot: "dev" as const, host: "devpool-3" };
        const small = pagesOf(2, "a".repeat(40));
        const { sockets } = yield* rig({ runs: () => [large, small, previewRun] });
        const socket = yield* linked(sockets, 0);
        const frame = socket.sent.find(({ type }) => type === "runs");
        expect(linkFrameBytes(JSON.stringify(frame))).toBeLessThanOrEqual(MATE_LINK_FRAME_MAX);
        expect(frame?.["runs"]).toEqual([
          { ...mainRun, slot: "dev", host: "devpool-3", pages: { state: "unknown" } },
          small,
          previewRun,
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (frame.run === run) → if (true)
it.effect(
  "HL30: After the server restarts with a new run every up value goes whole from version 1, whatever HQ holds of another run; breaks: a restarted Mate leaves HQ on the values of the run before",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets } = yield* rig({ run: "run-2", attention: Stream.make(ATTENTION) });
        const socket = yield* opened(sockets, 0);
        socket.hear(WELCOME);
        hqHolds(socket, { summary: 1, attention: 1 }, "run-1");
        yield* TestClock.adjust(Duration.zero);
        expect(socket.sent.slice(1)).toEqual([
          { type: "overview", full: true, overview: overview("Add a login page"), version: 1 },
          { type: "attention", attention: ATTENTION, version: 1 },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (userId === undefined || toldSignIns.get(login) === at) continue; → if (userId === undefined) continue;
it.effect(
  "HL31: A sign-in this run watched goes to HQ as a signed-in delivery with its login, signer and time, one made while no link was up on the next link, again on each link until HQ acknowledges it, and none from before the run; breaks: HQ never learns who signed a login in, or hears the same sign-in on every link",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const JAN = ZeropsUserId.make("jan");
        const signers = yield* Ref.make<Record<string, ZeropsUserId>>({ old: JAN });
        const at = yield* Ref.make<Record<string, string>>({ old: "2026-12-01T08:00:00.000Z" });
        const moved = yield* PubSub.unbounded<void>();
        const { sockets } = yield* rig({
          signIns: {
            lastSigners: Ref.get(signers),
            signedAt: Ref.get(at),
            changes: Stream.fromPubSub(moved),
          },
        });
        yield* Ref.update(signers, (current) => ({ ...current, work: JAN }));
        yield* Ref.update(at, (current) => ({ ...current, work: "2026-12-08T09:00:00.000Z" }));
        const first = yield* linked(sockets, 0);
        const signedIn = (socket: FakeSocket) =>
          socket.sent.filter(({ type }) => type === "signed-in");
        const told = {
          type: "signed-in",
          delivery: deliveryIdOf(1),
          login: "work",
          userId: JAN,
          at: "2026-12-08T09:00:00.000Z",
        };
        expect(signedIn(first)).toEqual([told]);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* linked(sockets, 1);
        expect(signedIn(second)).toEqual([told]);
        second.hear({ type: "delivery-ack", id: deliveryIdOf(1) });
        yield* TestClock.adjust(Duration.zero);
        second.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const third = yield* linked(sockets, 2);
        expect(signedIn(third)).toEqual([]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | options.signInAttempts?.told(frame.id) ?? Effect.void, → Effect.void,
it.effect(
  "HL-SIGN-IN-ENDED: An attempt to sign an agent in goes to HQ once it ended, with its agent, how far it got, how it ended and how long it took, and nobody named, again on each link until HQ acknowledges it; breaks: HQ never learns where people stop, or counts an attempt on every link",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const id = "00000000-0000-4000-8000-0000000000aa";
        const signInAttempts = yield* makeSignInAttempts({
          kept: [],
          keep: () => Effect.void,
          id: Effect.succeed(id),
        });
        const { sockets } = yield* rig({ signInAttempts });
        const first = yield* linked(sockets, 0);
        const startedAt = yield* DateTime.now;
        yield* signInAttempts.begin({
          key: "claude-work",
          agentId: "claude-code",
          startedAt,
          startedBy: ZeropsUserId.make("jan"),
        });
        yield* signInAttempts.reach("claude-work", "page");
        yield* TestClock.adjust(Duration.seconds(5));
        const ended = (socket: FakeSocket) =>
          socket.sent.filter(({ type }) => type === "sign-in-ended");
        expect(ended(first)).toEqual([]);
        yield* signInAttempts.end("claude-work", "cancelled");
        yield* TestClock.adjust(Duration.zero);
        const told = {
          type: "sign-in-ended",
          delivery: id,
          login: "claude-code",
          reached: "page",
          ended: "cancelled",
          ms: 5000,
        };
        expect(ended(first)).toEqual([told]);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* linked(sockets, 1);
        expect(ended(second)).toEqual([told]);
        second.hear({ type: "delivery-ack", id });
        yield* TestClock.adjust(Duration.zero);
        second.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const third = yield* linked(sockets, 2);
        expect(ended(third)).toEqual([]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (options.publicOrigin === undefined) return Result.fail("no_public_origin" as const); → if (options.publicOrigin === "") return Result.fail("no_public_origin" as const);
it.effect(
  "HL3: A Mate whose public origin is unknown dials nothing and says its link is withheld for it",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { link, sockets } = yield* rig({ publicOrigin: undefined });
          yield* TestClock.adjust(Duration.seconds(1));
          assert.lengthOf(sockets, 0);
          assert.deepStrictEqual(yield* link.standing, {
            kind: "not-linked",
            withheld: "no_public_origin",
          });
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (ended === "no_key") { → if (ended === "no_public_origin") {
it.effect(
  "HL45: A Mate whose container holds no key dials nothing, and dials the moment its env store changes to hold one, never after a timer; breaks: a claimed pool Mate links seconds after its key landed, its owner watching it come up",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { key, sockets, writeStore } = yield* rig({
          keyless: true,
          reconnectDelaysMs: [60_000],
        });
        // Its retries would climb to the longest wait while it waits for its owner.
        yield* TestClock.adjust(Duration.days(1));
        assert.lengthOf(sockets, 0);
        yield* Ref.set(key, "zk-1");
        yield* writeStore;
        yield* TestClock.adjust(Duration.zero);
        assert.lengthOf(sockets, 1);
        const socket = yield* opened(sockets, 0);
        assert.deepStrictEqual(socket.sent, [hello("zk-1")]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const HQ_HANDSHAKE_BUDGET = Duration.seconds(30); → const HQ_HANDSHAKE_BUDGET = Duration.seconds(60);
it.effect(
  "HL4: A link whose HQ sends no welcome within 30 s of opening is closed and dialled again, its pings answered meanwhile, while an admitted link is kept until it closes",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ everyMs: 10_000_000, reconnectDelaysMs: [100, 1_000] });
          const first = yield* opened(sockets, 0);
          assert.deepStrictEqual(first.sent, [hello("zk-1")]);
          yield* TestClock.adjust(Duration.seconds(29));
          first.hear({ type: "ping" });
          yield* TestClock.adjust(Duration.millis(999));
          assert.deepStrictEqual(first.sent.at(-1), { type: "pong" });
          assert.isFalse(first.closed);
          assert.lengthOf(sockets, 1);
          yield* TestClock.adjust(Duration.millis(1));
          assert.isTrue(first.closed);
          yield* TestClock.adjust(Duration.millis(130));
          const next = yield* opened(sockets, 1);
          assert.deepStrictEqual(next.sent, [hello("zk-1")]);
          yield* TestClock.adjust(Duration.seconds(30));
          assert.isTrue(next.closed);
          yield* TestClock.adjust(Duration.millis(130));
          assert.lengthOf(sockets, 2);
          yield* TestClock.adjust(Duration.millis(1_120));
          const admitted = yield* opened(sockets, 2);
          assert.deepStrictEqual(admitted.sent, [hello("zk-1")]);
          admit(admitted);
          yield* TestClock.adjust(Duration.minutes(31));
          assert.isFalse(admitted.closed);
          assert.lengthOf(sockets, 3);
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ everyMs: 10_000_000 });
          const first = yield* linked(sockets, 0);
          yield* TestClock.adjust(Duration.minutes(5));
          assert.lengthOf(sockets, 1);
          assert.isFalse(first.closed);
          first.emit("close");
          yield* TestClock.adjust(Duration.millis(30));
          assert.isTrue(first.closed);
          const failed = sockets[1]!;
          failed.emit("error");
          yield* TestClock.adjust(Duration.millis(30));
          assert.isTrue(failed.closed);
          const next = yield* linked(sockets, 2);
          assert.deepStrictEqual(next.sent[0], hello("zk-1"));
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const remaining = 3 * period - elapsed; → const remaining = 4 * period - elapsed;
it.effect(
  "HL5: A link that hears nothing for three of the ping intervals HQ announced is closed and dialled again though its socket never reports closed, and a superseded link's deadline never closes its successor",
  () =>
    Effect.gen(function* () {
      // Both the normal cadence and a supported slow HQ: no client-side default.
      for (const pingIntervalMs of [20_000, 600_000]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const { sockets } = yield* rig({ everyMs: 10_000_000 });
            yield* TestClock.adjust(Duration.zero);
            const socket = yield* opened(sockets, 0);
            socket.hear({ ...WELCOME, pingIntervalMs });
            yield* TestClock.adjust(Duration.millis(3 * pingIntervalMs - 1));
            assert.isFalse(socket.closed);
            assert.lengthOf(sockets, 1);
            yield* TestClock.adjust(Duration.millis(1));
            assert.isTrue(socket.closed);
            yield* TestClock.adjust(Duration.millis(30));
            const next = yield* opened(sockets, 1);
            assert.deepStrictEqual(next.sent, [hello("zk-1")]);
          }),
        );
      }
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ everyMs: 10_000_000 });
          const first = yield* opened(sockets, 0);
          first.hear({ ...WELCOME, pingIntervalMs: 20_000 });
          yield* TestClock.adjust(Duration.seconds(10));
          first.closeWith(4409);
          yield* TestClock.adjust(Duration.millis(30));
          const successor = yield* opened(sockets, 1);
          successor.hear({ ...WELCOME, pingIntervalMs: 30_000 });
          yield* TestClock.adjust(Duration.zero);
          assert.isTrue(first.closed);
          // The old deadline passes while the successor has its own longer budget.
          yield* TestClock.adjust(Duration.millis(49_970));
          assert.isFalse(successor.closed);
          assert.lengthOf(sockets, 2);
          yield* TestClock.adjust(Duration.millis(40_029));
          assert.isFalse(successor.closed);
          yield* TestClock.adjust(Duration.millis(1));
          assert.isTrue(successor.closed);
          yield* TestClock.adjust(Duration.millis(30));
          const legacy = yield* opened(sockets, 2);
          admit(legacy);
          yield* TestClock.adjust(Duration.minutes(5));
          assert.isFalse(legacy.closed);
          assert.lengthOf(sockets, 3);
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | return (options.observeCredential?.(frame.credential) ?? Effect.succeed(false)).pipe( → return (options.observeCredential?.(frame.credential) ?? Effect.succeed(true)).pipe(
it.effect(
  "HL7: An Observe credential HQ sends is acknowledged with its writer's own receipt, and refused when the Mate has no writer for it",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({
            observeCredential: (credential) => Effect.succeed(credential !== "zobs.failed"),
          });
          const socket = yield* linked(sockets, 0);
          socket.hear({ type: "observe-credential", id: "write", credential: "zobs.delayed" });
          socket.hear({ type: "observe-credential", id: "failed", credential: "zobs.failed" });
          yield* TestClock.adjust(Duration.zero);
          assert.deepStrictEqual(
            socket.sent.filter((message) => message.type === "observe-credential-ack"),
            [
              { type: "observe-credential-ack", id: "write", ok: true },
              { type: "observe-credential-ack", id: "failed", ok: false },
            ],
          );
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig();
          const socket = yield* linked(sockets, 0);
          socket.hear({ type: "observe-credential", id: "absent", credential: "zobs.value" });
          yield* TestClock.adjust(Duration.zero);
          assert.deepStrictEqual(socket.sent.at(-1), {
            type: "observe-credential-ack",
            id: "absent",
            ok: false,
          });
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts |               Effect.forkChild({ startImmediately: true }), →               Effect.tap(() => Effect.void),
it.effect(
  "HL46: A session's close HQ sends after an Observe credential ends that session's connections and is acknowledged while that credential is still being written, and the credential's own acknowledgement still waits for its write; breaks: a person HQ signed out stays in a new Mate until its credential's file is written",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const written = yield* Deferred.make<void>();
        const ended: Array<string> = [];
        const { sockets } = yield* rig({
          observeCredential: () => Deferred.await(written).pipe(Effect.as(true)),
          end: (subject) =>
            Effect.sync(() => void ended.push("session" in subject ? subject.session : "all")),
        });
        const socket = yield* linked(sockets, 0);
        socket.hear({
          type: "observe-credential",
          id: "o-1",
          credential: "zobs.value",
          version: 1,
        });
        socket.hear({ type: "close-session", sessionId: "s-1", delivery: deliveryIdOf(7) });
        yield* TestClock.adjust(Duration.zero);
        const acks = () =>
          socket.sent.filter(
            (message) =>
              message.type === "delivery-ack" || message.type === "observe-credential-ack",
          );
        assert.deepStrictEqual(
          { ended, acks: acks() },
          { ended: ["s-1"], acks: [{ type: "delivery-ack", id: deliveryIdOf(7) }] },
        );
        yield* Deferred.succeed(written, undefined);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(acks(), [
          { type: "delivery-ack", id: deliveryIdOf(7) },
          { type: "observe-credential-ack", id: "o-1", ok: true },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (refused !== undefined || recheck) → if (true)
it.effect(
  "HL8: HQ's refusal of the key, with HQ's reason, stands until HQ next sends a welcome, and a key HQ alone refuses is dialled again once its env store changes, never on a timer; breaks: containers that are no Mates dial HQ every hour forever",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { link, sockets, writeStore } = yield* rig({ zeropsTakesKey: Effect.succeed(true) });
        const first = yield* opened(sockets, 0);
        first.closeWith(4403, "not_a_mate");
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(yield* link.standing, {
          kind: "not-linked",
          refusal: "not_a_mate",
        });
        // A day passes with the store as it was: the refused key is not dialled again.
        yield* TestClock.adjust(Duration.days(1));
        assert.lengthOf(sockets, 1);
        yield* writeStore;
        const second = yield* linked(sockets, 1);
        assert.lengthOf(sockets, 2);
        assert.deepStrictEqual(yield* link.standing, { kind: "linked" });
        second.emit("close");
      }),
    ),
);

/** A Zerops that answers the refused Mate's question by `takes`, and the minutes it was asked at. */
const askedZerops = (takes: () => boolean) => {
  const askedAt: Array<number> = [];
  return {
    askedAt,
    zeropsTakesKey: Effect.map(Clock.currentTimeMillis, (now) => {
      askedAt.push(now / 60_000);
      return takes();
    }),
  };
};

/** Each wait between two moments is 5 to 30 % shorter than its bound. */
const assertWaits = (at: ReadonlyArray<number>, bounds: ReadonlyArray<number>) => {
  assert.lengthOf(at, bounds.length);
  for (const [index, bound] of bounds.entries()) {
    const waited = (at[index] ?? 0) - (at[index - 1] ?? 0);
    assert.isAtMost(waited, bound * 0.95);
    assert.isAtLeast(waited, bound * 0.69);
  }
};

/** Runs the clock to the dial after `sockets`' last, which comes within `bound` minutes and not before 70 % of it. */
const nextDial = (sockets: ReadonlyArray<FakeSocket>, bound: number) =>
  Effect.gen(function* () {
    const before = sockets.length;
    let seconds = 0;
    while (sockets.length === before && seconds <= bound * 60) {
      yield* TestClock.adjust(Duration.seconds(1));
      seconds += 1;
    }
    assert.lengthOf(sockets, before + 1);
    assert.isAtLeast(seconds, bound * 42);
  });

// witness: packages/shared/src/mateLink.ts | "key_without_project", →
it.effect(
  "HL-PROJECT-CLOSE: The first refusal of a key without its project reaches client configuration with its reason",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { link, sockets } = yield* rig();
        (yield* opened(sockets, 0)).closeWith(4403, "key_without_project");
        yield* TestClock.adjust(Duration.zero);
        expect(hqKeyOf(yield* link.standing)).toEqual({
          state: "refused",
          reason: "key_without_project",
        });
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | heard.refusal === "key_without_project" → heard.refusal === "key_refused"
it.effect("HL-PROJECT-BACK: Giving the project back reconnects the Mate with the same key", () =>
  Effect.scoped(
    Effect.gen(function* () {
      let restored = false;
      const { link, sockets } = yield* rig({ zeropsTakesKey: Effect.sync(() => restored) });
      (yield* opened(sockets, 0)).closeWith(4403, "key_without_project");
      yield* TestClock.adjust(Duration.zero);
      restored = true;
      yield* nextDial(sockets, 1);
      expect((yield* linked(sockets, 1)).sent[0]).toMatchObject({ type: "hello", key: "zk-1" });
      expect(yield* link.standing).toEqual({ kind: "linked" });
    }),
  ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.catchCause(takesKey, () => Effect.succeed(false)) → Effect.catchCause(takesKey, () => Effect.succeed(true))
it.effect(
  "HL-PROJECT-READ: A failed project read keeps the refusal and the bounded waits without another dial",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const zerops = askedZerops(() => {
          throw new Error("Project read failed");
        });
        const { link, sockets } = yield* rig({ zeropsTakesKey: zerops.zeropsTakesKey });
        (yield* opened(sockets, 0)).closeWith(4403, "key_without_project");
        yield* TestClock.adjust(Duration.minutes(35));
        assert.lengthOf(sockets, 1);
        assert.isAtLeast(zerops.askedAt.length, 6);
        assertWaits(zerops.askedAt, [1, 2, 4, 8, 10, 10, 10].slice(0, zerops.askedAt.length));
        expect(yield* link.standing).toEqual({
          kind: "not-linked",
          refusal: "key_without_project",
        });
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const changed = Effect.as(keyStore.changedSince(mark), false); → const changed = Effect.as(keyStore.changedSince(mark + 1), false);
it.effect(
  "HL-PROJECT-CHANGED: A new key wakes the wait immediately and only the welcome clears the refusal",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { key, link, sockets, writeStore } = yield* rig({
          zeropsTakesKey: Effect.succeed(false),
        });
        (yield* opened(sockets, 0)).closeWith(4403, "key_without_project");
        yield* TestClock.adjust(Duration.millis(100));
        yield* Ref.set(key, "zk-2");
        yield* writeStore;
        yield* TestClock.adjust(Duration.zero);
        assert.lengthOf(sockets, 2);
        const next = yield* opened(sockets, 1);
        expect(next.sent[0]).toMatchObject({ type: "hello", key: "zk-2" });
        expect(yield* link.standing).toEqual({
          kind: "not-linked",
          refusal: "key_without_project",
        });
        admit(next);
        yield* TestClock.adjust(Duration.zero);
        expect(hqKeyOf(yield* link.standing)).toBeNull();
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (dead) yield* options.end → if (recheck) yield* options.end
it.effect(
  "HL-PROJECT-SESSIONS: Only a dead key ends everyone's sessions and other safety refusals wait for a variable change",
  () =>
    Effect.gen(function* () {
      for (const reason of [
        "key_too_wide",
        "key_not_sensitive",
        "key_without_project",
        "key_refused",
      ]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const ended: Array<unknown> = [];
            const zerops = askedZerops(() => false);
            const { sockets } = yield* rig({
              end: (subject) => Effect.sync(() => void ended.push(subject)),
              zeropsTakesKey: zerops.zeropsTakesKey,
            });
            const dead = reason === "key_refused";
            (yield* opened(sockets, 0)).closeWith(dead ? 4401 : 4403, reason);
            yield* TestClock.adjust(Duration.minutes(1));
            expect(ended).toEqual(dead ? [{ everyone: true }] : []);
            if (!dead && reason !== "key_without_project") {
              expect(zerops.askedAt).toEqual([]);
              assert.lengthOf(sockets, 1);
            }
          }),
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (!recheck && "refusal" in heard && !refused?.dead) refused = undefined; →
it.effect("HL-PROJECT-WIDE: If restored access is too wide, the Mate waits for a changed key", () =>
  Effect.scoped(
    Effect.gen(function* () {
      const zerops = askedZerops(() => true);
      const { sockets, writeStore } = yield* rig({ zeropsTakesKey: zerops.zeropsTakesKey });
      (yield* opened(sockets, 0)).closeWith(4403, "key_without_project");
      yield* nextDial(sockets, 1);
      (yield* opened(sockets, 1)).closeWith(4403, "key_too_wide");
      yield* TestClock.adjust(Duration.hours(1));
      expect(zerops.askedAt).toHaveLength(1);
      expect(sockets).toHaveLength(2);
      yield* writeStore;
      yield* TestClock.adjust(Duration.zero);
      expect(sockets).toHaveLength(3);
    }),
  ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | wait = Math.min(wait * 2, REFUSED_ASK_BOUND_MS); → wait = wait * 2;
it.effect(
  "HL-REFUSED-BACK: A Mate whose key Zerops refused asks Zerops after 1, 2, 4, 8 and then every ten minutes, dials HQ on none of those refusals, and once Zerops takes the key dials HQ once and is linked within ten minutes; breaks: a Mate Zerops refused by mistake stays out until somebody hands it over",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let takes = false;
        const zerops = askedZerops(() => takes);
        const { link, sockets } = yield* rig({ zeropsTakesKey: zerops.zeropsTakesKey });
        (yield* linked(sockets, 0)).closeWith(4401, "key_refused");
        yield* TestClock.adjust(Duration.minutes(35));
        assert.lengthOf(sockets, 1);
        const asked = zerops.askedAt.length;
        assert.isAtLeast(asked, 6);
        assertWaits(zerops.askedAt, [1, 2, 4, 8, 10, 10, 10].slice(0, asked));
        assert.deepStrictEqual(yield* link.standing, {
          kind: "not-linked",
          refusal: "key_refused",
        });
        takes = true;
        let seconds = 0;
        while (sockets.length === 1 && seconds < 570) {
          yield* TestClock.adjust(Duration.seconds(1));
          seconds += 1;
        }
        yield* linked(sockets, 1);
        assert.deepStrictEqual(yield* link.standing, { kind: "linked" });
        assert.lengthOf(sockets, 2);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (yield* Effect.catchCause(takesKey, () => Effect.succeed(false))) return; → yield* takesKey; return;
it.effect(
  "HL-REFUSED-DEAD: A key Zerops never takes again, or never answers for, reaches HQ no second time in thirty hours; breaks: refused Mates dial HQ a hundred times a day",
  () =>
    Effect.gen(function* () {
      for (const answer of [Effect.succeed(false), Effect.die("the read broke"), Effect.never]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const { sockets } = yield* rig({ zeropsTakesKey: answer });
            (yield* opened(sockets, 0)).closeWith(4401, "key_refused");
            yield* TestClock.adjust(Duration.hours(30));
            assert.lengthOf(sockets, 1);
          }),
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | count: (refused?.count ?? 0) + 1, → count: 1,
it.effect(
  "HL-REFUSED-HQ: Where Zerops takes the key and HQ refuses it, or admits it and refuses it soon after, HQ's own reason stands and the dials double to one an hour; breaks: a key only HQ refuses knocks on HQ every minute",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const zerops = askedZerops(() => true);
        const { link, sockets } = yield* rig({ zeropsTakesKey: zerops.zeropsTakesKey });
        (yield* opened(sockets, 0)).closeWith(4401, "key_refused");
        yield* nextDial(sockets, 1);
        (yield* opened(sockets, 1)).closeWith(4403, "key_not_sensitive");
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(yield* link.standing, {
          kind: "not-linked",
          refusal: "key_not_sensitive",
        });
        yield* nextDial(sockets, 2);
        // Admitted for a minute, then refused: the count goes on.
        const third = yield* linked(sockets, 2);
        yield* TestClock.adjust(Duration.minutes(1));
        third.closeWith(4401, "key_refused");
        yield* nextDial(sockets, 4);
        for (const [index, bound] of [8, 16, 32, 60, 60].entries()) {
          (yield* opened(sockets, 3 + index)).closeWith(4401, "key_refused");
          yield* nextDial(sockets, bound);
        }
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (heard !== undefined && ("refusal" in heard || refused !== undefined)) { → if (heard !== undefined && "refusal" in heard) {
it.effect(
  "HL-REFUSED-UNCHECKED: A refused key Zerops takes and HQ then cannot check is dialled after growing waits up to ten minutes, and a link that stood ten minutes starts the waits over; breaks: a refused Mate dials HQ every thirty seconds while HQ gets no answer",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { link, sockets } = yield* rig({ zeropsTakesKey: Effect.succeed(true) });
        (yield* opened(sockets, 0)).closeWith(4401, "key_refused");
        for (const [index, bound] of [1, 2, 4, 8, 10, 10].entries()) {
          yield* nextDial(sockets, bound);
          (yield* opened(sockets, index + 1)).closeWith(1011, KEY_UNRESOLVED);
        }
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(yield* link.standing, {
          kind: "not-linked",
          refusal: "key_refused",
        });
        yield* nextDial(sockets, 10);
        const back = yield* linked(sockets, 7);
        yield* TestClock.adjust(Duration.minutes(10));
        back.closeWith(4401, "key_refused");
        yield* nextDial(sockets, 1);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (refused?.revision !== mark || lived >= REFUSED_ASK_BOUND_MS) refused = undefined; → if (lived >= REFUSED_ASK_BOUND_MS) refused = undefined;
it.effect(
  "HL-REFUSED-KEY: A changed key ends a refused Mate's wait at once and its waits start over, and a dial HQ does not answer leaves the refusal standing and is tried again as any other; breaks: a Mate handed over waits up to an hour for its new key's first dial",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const zerops = askedZerops(() => true);
        const { link, sockets, writeStore } = yield* rig({
          zeropsTakesKey: zerops.zeropsTakesKey,
        });
        for (const [index, bound] of [1, 2, 4].entries()) {
          (yield* opened(sockets, index)).closeWith(4401, "key_refused");
          yield* nextDial(sockets, bound);
        }
        (yield* opened(sockets, 3)).closeWith(4401, "key_refused");
        yield* TestClock.adjust(Duration.zero);
        yield* writeStore;
        (yield* opened(sockets, 4)).closeWith(4401, "key_refused");
        yield* nextDial(sockets, 1);
        (yield* opened(sockets, 5)).emit("close");
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(yield* link.standing, {
          kind: "not-linked",
          refusal: "key_refused",
        });
        yield* TestClock.adjust(Duration.millis(30));
        yield* linked(sockets, 6);
        assert.deepStrictEqual(yield* link.standing, { kind: "linked" });
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | close?.code === SUPERSEDED || lived >= LINK_STABLE_MS → lived >= LINK_STABLE_MS
it.effect(
  "HL9: A link HQ superseded is followed by a new one after the shortest wait, while each link that closes right after it opened waits longer than the last",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ reconnectDelaysMs: [100, 1_000, 10_000] });
          const first = yield* opened(sockets, 0);
          first.emit("close");
          yield* TestClock.adjust(Duration.millis(130));
          const second = yield* opened(sockets, 1);
          second.closeWith(4409);
          // Two failures in a row would wait 1 s; a superseded link waits the shortest.
          yield* TestClock.adjust(Duration.millis(130));
          assert.lengthOf(sockets, 3);
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ reconnectDelaysMs: [100, 1_000, 10_000] });
          const first = yield* opened(sockets, 0);
          first.emit("close");
          yield* TestClock.adjust(Duration.millis(130));
          const second = yield* opened(sockets, 1);
          second.emit("close");
          yield* TestClock.adjust(Duration.millis(130));
          assert.lengthOf(sockets, 2);
          yield* TestClock.adjust(Duration.millis(1_200));
          assert.lengthOf(sockets, 3);
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (ran.opened && ran.stated && planned && close?.code !== SUPERSEDED) { → if (false) {
it.effect(
  "HL-REDIAL: A link HQ admitted and then closed `1012` or `1001` is dialled again at once, while one HQ closes `1012` before admitting it waits like a failure; breaks: every HQ deploy leaves each Mate unlinked for its shortest wait or longer",
  () =>
    Effect.gen(function* () {
      for (const code of [1012, 1001]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const { sockets } = yield* rig({ reconnectDelaysMs: [1_000, 10_000] });
            const first = yield* linked(sockets, 0);
            first.closeWith(code, "service restart");
            yield* TestClock.adjust(Duration.zero);
            assert.lengthOf(sockets, 2);
          }),
        );
      }
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets } = yield* rig({ reconnectDelaysMs: [1_000, 10_000] });
          const first = yield* opened(sockets, 0);
          first.closeWith(1012, "service restart");
          yield* TestClock.adjust(Duration.millis(900));
          assert.lengthOf(sockets, 1);
          yield* TestClock.adjust(Duration.millis(400));
          assert.lengthOf(sockets, 2);
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts |             yield* Effect.sleep(Duration.millis(yield* Random.nextIntBetween(0, relinkSpreadMs))); →             yield* Effect.void;
it.effect(
  "HL-RELINKSPREAD: A link HQ admitted whose welcome named a relink spread is dialled again after HQ's `1012` within that spread, at most 30 s, and after a drop within the larger of its wait's quarter and the spread; breaks: every Mate of an HQ release or a balancer's cut reaches HQ in the same instant and their openings queue on its pool",
  () =>
    Effect.gen(function* () {
      const spreadLink = (spread: number) =>
        Effect.gen(function* () {
          const { sockets } = yield* rig({ reconnectDelaysMs: [1_000, 10_000] });
          const first = yield* opened(sockets, 0);
          first.hear({ ...WELCOME, relinkSpreadMs: spread });
          hqHolds(first);
          yield* TestClock.adjust(Duration.zero);
          return { sockets, first };
        });
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets, first } = yield* spreadLink(3_000);
          first.closeWith(1012, "service restart");
          yield* TestClock.adjust(Duration.millis(2_900));
          assert.lengthOf(sockets, 1);
          yield* TestClock.adjust(Duration.millis(200));
          assert.lengthOf(sockets, 2);
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets, first } = yield* spreadLink(100_000);
          first.closeWith(1012, "service restart");
          yield* TestClock.adjust(Duration.millis(29_900));
          assert.lengthOf(sockets, 1);
          yield* TestClock.adjust(Duration.millis(200));
          assert.lengthOf(sockets, 2);
        }),
      );
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { sockets, first } = yield* spreadLink(3_000);
          first.emit("close");
          yield* TestClock.adjust(Duration.millis(3_900));
          assert.lengthOf(sockets, 1);
          yield* TestClock.adjust(Duration.millis(200));
          assert.lengthOf(sockets, 2);
        }),
      );
    }).pipe(
      Effect.provideService(Random.Random, {
        nextIntUnsafe: () => 0,
        nextDoubleUnsafe: () => 0.99999,
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | yield* Queue.take(woken); → yield* Queue.poll(woken);
it.effect(
  "HL10: A quiet link sends nothing and reads nothing: the overview is read again only when something changed",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets, changes, reads } = yield* rig();
        const socket = yield* linked(sockets, 0);
        // A change heard that changed nothing sends nothing either.
        yield* PubSub.publish(changes, undefined);
        yield* TestClock.adjust(Duration.seconds(1));
        const read = reads.count;
        yield* TestClock.adjust(Duration.minutes(2));
        assert.strictEqual(socket.sent.length, 2);
        assert.strictEqual(reads.count, read);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | lookup(hostname, { ...options, family: 6 }, (error, address, version) => { → lookup(hostname, options, (error, address, version) => {
it("HL11: HQ is resolved over IPv6 only, even when the connection asks for IPv4, and an answer that maps to IPv4 is refused", () => {
  const asked: Array<unknown> = [];
  const lookup = lookupIpv6((hostname, options, callback) => {
    asked.push({ hostname, options });
    callback(null, [
      { address: "::ffff:127.0.0.1", family: 6 },
      { address: "2001:db8::1", family: 6 },
    ]);
  });
  let answered: unknown;
  let failure: NodeJS.ErrnoException | null = null;
  lookup("hq.example", { all: true, hints: 0, family: 4 }, (error, addresses) => {
    failure = error;
    answered = addresses;
  });
  assert.deepStrictEqual(asked, [
    { hostname: "hq.example", options: { all: true, hints: 0, family: 6 } },
  ]);
  assert.isNull(failure);
  assert.deepStrictEqual(answered, [{ address: "2001:db8::1", family: 6 }]);

  for (const answer of ["::ffff:127.0.0.1", [{ address: "::ffff:7f00:1", family: 6 }]]) {
    const mapped = lookupIpv6((_hostname, _options, callback) => {
      callback(null, answer, 6);
    });
    const failures: Array<NodeJS.ErrnoException | null> = [];
    mapped("hq.example", {}, (error) => {
      failures.push(error);
    });
    assert.strictEqual(failures[0]?.code, "ENOTFOUND");
  }
});

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.flatMap((untold) => (untold ? send({ type: "key-refused" }) : Effect.void)), → Effect.flatMap(() => Effect.void),
it.effect(
  "HL12: A refusal by Zerops of the key HQ admitted, which the container still holds, is reported to HQ in one key-refused frame, and again on the next link when that send was lost, while a link after the key changed stays open",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { reader, sockets } = yield* keyRig;
          hearWelcome(sockets[0]!, ADMISSION_A);
          yield* TestClock.adjust(Duration.zero);
          yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
          yield* TestClock.adjust(Duration.zero);
          assert.deepStrictEqual(sockets[0]!.sent, [
            storeHello("old-key"),
            { type: "key-refused" },
          ]);
        }),
      );
      // An env rotation after a reported refusal keeps the replacement link open; a failed
      // key-refused send is told again on the next link.
      for (const rotate of [true, false]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const { reader, sockets, connected, fs, storePath } = yield* keyRig;
            hearWelcome(sockets[0]!, ADMISSION_A);
            yield* TestClock.adjust(Duration.zero);
            sockets[0]!.failRefusal = !rotate;
            yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
            yield* TestClock.adjust(Duration.zero);
            assert.equal(sockets[0]!.sent.length, rotate ? 2 : 1);
            if (rotate) yield* fs.writeFileString(storePath, '{"ZCP_API_KEY":"new-key"}');
            sockets[0]!.emit("close");
            yield* TestClock.adjust(Duration.millis(30));
            yield* TestClock.adjust(Duration.zero);
            assert.equal(sockets.length, 2);
            const next = yield* Queue.take(connected);
            next.emit("open");
            yield* TestClock.adjust(Duration.zero);
            hearWelcome(next, rotate ? ADMISSION_B : ADMISSION_A);
            yield* TestClock.adjust(Duration.zero);
            assert.deepStrictEqual(next.sent, [
              storeHello(rotate ? "new-key" : "old-key"),
              ...(rotate ? [] : [{ type: "key-refused" }]),
            ]);
            assert.equal(next.closed, false);
            assert.equal(sockets.length, 2);
          }),
        );
      }
      // A refusal whose send was lost on a closing link is reported again on the next link.
      yield* Effect.scoped(
        Effect.gen(function* () {
          const { reader, sockets, connected } = yield* keyRig;
          hearWelcome(sockets[0]!, ADMISSION_A);
          yield* TestClock.adjust(Duration.zero);
          yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
          yield* TestClock.adjust(Duration.zero);
          assert.equal(sockets[0]!.sent.length, 2);
          sockets[0]!.emit("close");
          yield* TestClock.adjust(Duration.millis(30));
          yield* TestClock.adjust(Duration.zero);
          const next = yield* Queue.take(connected);
          next.emit("open");
          yield* TestClock.adjust(Duration.zero);
          hearWelcome(next, ADMISSION_A);
          yield* TestClock.adjust(Duration.zero);
          assert.equal(next.sent.filter((frame) => frame.type === "key-refused").length, 1);
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | refused = notice.admission; → refused = notice.admission; void Effect.runFork(options.end!({ everyone: true }));
it.effect(
  "HL-REFUSED-ENDS-NOBODY: A Mate that hears its key refused ends nobody's connection by itself, on the link that named it or the next, and HQ closing with key_refused ends everyone's at once; breaks: one bare 401 from anywhere closes every terminal and conversation of a Mate",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { reader, sockets, connected, ended } = yield* keyRig;
        hearWelcome(sockets[0]!, ADMISSION_A);
        yield* TestClock.adjust(Duration.zero);
        yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
        yield* TestClock.adjust(Duration.minutes(1));
        sockets[0]!.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const next = yield* Queue.take(connected);
        next.emit("open");
        yield* TestClock.adjust(Duration.zero);
        hearWelcome(next, ADMISSION_A);
        yield* TestClock.adjust(Duration.minutes(1));
        assert.deepStrictEqual(ended, []);
        next.closeWith(4401, "key_refused");
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(ended, [{ everyone: true }]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.sleep(KEY_REFUSED_PAUSE)), → Effect.never),
it.effect(
  "HL-REFUSED-TOLD-AGAIN: While its key stays refused a Mate tells HQ again, at most once in ten seconds however many requests are refused; breaks: HQ that could not ask Zerops the first time never hears again, or one dead key floods HQ",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { reader, sockets } = yield* keyRig;
        hearWelcome(sockets[0]!, ADMISSION_A);
        yield* TestClock.adjust(Duration.zero);
        const told = () => sockets[0]!.sent.filter(({ type }) => type === "key-refused").length;
        const refuse = requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
        yield* refuse;
        yield* TestClock.adjust(Duration.zero);
        for (let request = 0; request < 20; request += 1) yield* refuse;
        yield* TestClock.adjust(Duration.seconds(9));
        assert.equal(told(), 1);
        yield* TestClock.adjust(Duration.seconds(1));
        assert.equal(told(), 2);
        yield* TestClock.adjust(Duration.minutes(1));
        assert.equal(told(), 2);
        yield* refuse;
        yield* TestClock.adjust(Duration.zero);
        assert.equal(told(), 3);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Stream.tap(() => askWhileRefused), → Stream.tap(() => Effect.void),
it.effect(
  "HL-REFUSED-ASKED: After one refusal the Mate asks Zerops itself and tells HQ each further refusal, until Zerops takes the key; breaks: a deleted key used once, while HQ could not ask Zerops, keeps every terminal open for good",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { reader, sockets, zerops } = yield* keyRig;
        hearWelcome(sockets[0]!, ADMISSION_A);
        yield* TestClock.adjust(Duration.zero);
        const told = () => sockets[0]!.sent.filter(({ type }) => type === "key-refused").length;
        zerops.status = 401;
        yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
        yield* TestClock.adjust(Duration.minutes(1));
        assert.equal(told(), 2);
        yield* TestClock.adjust(Duration.minutes(2));
        assert.equal(told(), 3);
        zerops.status = 200;
        yield* TestClock.adjust(Duration.minutes(10));
        zerops.status = 401;
        yield* TestClock.adjust(Duration.minutes(30));
        assert.equal(told(), 3);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (recheck) yield* stopAsking; → if (dead) yield* stopAsking;
it.effect(
  "HL-REFUSED-ONE-ASKER: Once HQ closed on a refused key the Mate asks Zerops about it on one schedule, at most twelve times in the first hour; breaks: every Mate with a dead key asks Zerops twice as often for good",
  () =>
    Effect.forEach(["reported", "unreported", "projectless"], (cause) =>
      Effect.scoped(
        Effect.gen(function* () {
          const { reader, sockets, zerops } = yield* keyRig;
          hearWelcome(sockets[0]!, ADMISSION_A);
          yield* TestClock.adjust(Duration.zero);
          zerops.status = 401;
          if (cause !== "unreported")
            yield* requestWithMateKey(reader, () => Effect.succeed({ status: 401 }));
          yield* TestClock.adjust(Duration.zero);
          if (cause === "projectless") {
            sockets[0]!.closeWith(1006);
            yield* TestClock.adjust(Duration.seconds(1));
            (yield* opened(sockets, 1)).closeWith(4403, "key_without_project");
          } else {
            sockets[0]!.closeWith(4401, "key_refused");
          }
          yield* TestClock.adjust(Duration.hours(1));
          assert.isAtLeast(zerops.asked, 6);
          assert.isAtMost(zerops.asked, 12);
        }),
      ),
    ),
);

// witness: apps/server/src/zerops/ZeropsKeyRefusal.ts | if (status === 401) → if (status === 401 || status === 403)
it.effect(
  "HL13: Only Zerops' 401 accuses the Mate key: a resource's 403, a 5xx or a timeout reports nothing and keeps the link",
  () =>
    Effect.gen(function* () {
      for (const status of [403, 503, undefined]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const { reader, sockets } = yield* keyRig;
            // HQ admitted the key, so a refusal of it would be told.
            hearWelcome(sockets[0]!, ADMISSION_A);
            yield* TestClock.adjust(Duration.zero);
            const result = yield* requestWithMateKey(reader, () =>
              status === undefined ? Effect.fail("timeout") : Effect.succeed({ status }),
            ).pipe(Effect.result);
            assert.equal(result._tag, status === undefined ? "Failure" : "Success");
            yield* TestClock.adjust(Duration.zero);
            assert.deepStrictEqual(sockets[0]!.sent, [storeHello("old-key")]);
            assert.equal(sockets.length, 1);
            assert.equal(sockets[0]!.closed, false);
          }),
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsMateAttention.ts | reads.thread(id).pipe( → reads.thread(id).pipe(Effect.orElseSucceed(() => Option.none())).pipe(
it.effect(
  "HL14: A chat whose read fails stays held in the Mate's attention, while a chat no longer active or now another project's leaves it",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const projection = projectionOf([
            chat(
              "a",
              { hasPendingApprovals: true },
              { kind: "waiting", on: "approval", words: null },
            ),
          ]);
          const { attention, threadMoved } = yield* attentionFor(projection);
          projection.rows.delete("a");
          projection.failing.add("a");
          yield* threadMoved("a");
          projection.rows.set("b", chat("b", { createdAt: "2026-10-02T00:00:00Z" }));
          yield* threadMoved("b");
          const next = yield* atRevision(attention.changes, 1);
          assert.deepStrictEqual(
            { waiting: next.waiting, asked: projection.asked.one },
            { waiting: 1, asked: ["a", "b"] },
          );
        }),
      );
      // No longer active, then another project's.
      for (const now of [undefined, { projectId: "project-2" }]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const projection = projectionOf([
              chat(
                "a",
                { hasPendingApprovals: true },
                { kind: "waiting", on: "approval", words: null },
              ),
            ]);
            const { attention, threadMoved } = yield* attentionFor(projection);
            if (now === undefined) projection.rows.delete("a");
            else
              projection.rows.set(
                "a",
                chat(
                  "a",
                  { hasPendingApprovals: true, ...now },
                  { kind: "waiting", on: "approval", words: null },
                ),
              );
            yield* threadMoved("a");
            const next = yield* atRevision(attention.changes, 1);
            assert.deepStrictEqual(
              { waiting: next.waiting, questions: next.questions, last: next.lastThreadId },
              { waiting: 0, questions: [], last: null },
            );
          }),
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsMateAttention.ts | if (next !== previous) yield* SubscriptionRef.set(attention, next); → yield* SubscriptionRef.set(attention, next);
it.effect(
  "HL15: Each attention revision is published once: an event that changes nothing publishes nothing",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const projection = projectionOf([chat("a")]);
        const { attention, threadMoved } = yield* attentionFor(projection);
        const seen = yield* attention.changes.pipe(
          Stream.take(2),
          Stream.runCollect,
          Effect.forkChild({ startImmediately: true }),
        );
        // The rename is read on its own before the next chat moves.
        const readA = yield* Deferred.make<void>();
        projection.reading = (id) =>
          id === "a" ? Effect.asVoid(Deferred.succeed(readA, undefined)) : Effect.void;
        projection.rows.set("a", chat("a", { title: "renamed" }));
        yield* threadMoved("a");
        yield* Deferred.await(readA);
        projection.rows.set("b", chat("b", { createdAt: "2026-10-02T00:00:00Z" }));
        yield* threadMoved("b");
        const revisions = Array.from(yield* Fiber.join(seen), (value) => value.source.revision);
        assert.deepStrictEqual(revisions, [0, 1]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsMateAttention.ts | if (saved !== null && !/^[1-9][0-9]*$/u.test(saved)) → if (saved !== null && !/^[0-9]+$/u.test(saved))
it.effect(
  "HL16: Each start counts its epoch one past the saved one, 1 when none is saved, and saves it before use, while a saved epoch that is no positive whole number is refused and left as it was",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      // A first start with nothing saved, a start after four, three starts in a row.
      for (const { saved, starts, epochs } of [
        { saved: undefined, starts: 1, epochs: [1] },
        { saved: "4\n", starts: 1, epochs: [5] },
        { saved: undefined, starts: 3, epochs: [1, 2, 3] },
      ]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const dir = yield* fs.makeTempDirectoryScoped();
            const path = `${dir}/mate-epoch`;
            if (saved !== undefined) yield* fs.writeFileString(path, saved);
            const seen: Array<number> = [];
            for (let start = 0; start < starts; start += 1) seen.push(yield* nextMateEpoch(path));
            assert.deepStrictEqual(
              { seen, saved: (yield* fs.readFileString(path)).trim() },
              { seen: epochs, saved: String(epochs.at(-1)) },
            );
          }),
        );
      }
      // No number, zero, a fraction.
      for (const saved of ["boot", "0", "2.5"]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const dir = yield* fs.makeTempDirectoryScoped();
            const path = `${dir}/mate-epoch`;
            yield* fs.writeFileString(path, saved);
            const exit = yield* Effect.exit(nextMateEpoch(path));
            assert.deepStrictEqual(
              { failed: exit._tag === "Failure", saved: yield* fs.readFileString(path) },
              { failed: true, saved },
            );
          }),
        );
      }
    }).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | operator === undefined ? undefined : offered("operator", encodeOperator(operator)); → operator === undefined ? undefined : offered("operator", "{}");
it.effect(
  "HL17: What only HQ's operator reads goes up beside the overview as the operator value, whole at a new version when it changed, a stand-up no longer failed included, and in no frame when it did not; breaks: HQ keeps showing a stand-up failure that was run again and stood, or each look sends the same value again",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let current: MateOperator = {
          update: null,
          standUp: {
            state: "failed",
            at: "2026-11-25T20:01:00Z",
            failed: [{ hostname: "apppool", step: "pool", class: "refused", cause: "refused" }],
            omitted: 0,
          },
        };
        const { sockets, changes } = yield* rig({ operator: () => current });
        const socket = yield* linked(sockets, 0);
        assert.deepStrictEqual(socket.sent, [
          hello("zk-1"),
          { type: "overview", full: true, overview: overview("Add a login page"), version: 1 },
          { type: "operator", operator: current, version: 1 },
        ]);
        current = { ...current, standUp: null };
        yield* PubSub.publish(changes, undefined);
        yield* TestClock.adjust(Duration.seconds(1));
        const stood = { type: "operator", operator: { update: null, standUp: null }, version: 2 };
        assert.deepStrictEqual(socket.sent.slice(3), [stood]);
        current = { update: null, standUp: null };
        yield* PubSub.publish(changes, undefined);
        yield* TestClock.adjust(Duration.seconds(1));
        assert.deepStrictEqual(socket.sent.slice(3), [stood]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (linkFrameBytes(whole) <= MATE_LINK_FRAME_MAX) return [whole]; → if (linkFrameBytes(whole) <= MATE_LINK_FRAME_MAX) return members.map(([kind, member]) => encodeUp({ type: "values", [kind]: member }));
it.effect(
  "HL-BURST: What one overview read moved of the overview, the operator and the runs goes up together in one values frame, each member its frame without its type; breaks: HQ stores and tells its readers once per value of one event",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const operator: MateOperator = { update: null, standUp: null };
        const { sockets } = yield* rig({ operator: () => operator });
        const socket = yield* linked(sockets, 0);
        assert.deepStrictEqual(socket.wire, [
          hello("zk-1"),
          {
            type: "values",
            overview: { full: true, overview: overview("Add a login page"), version: 1 },
            operator: { operator, version: 1 },
          },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | id === undefined ? Effect.void : send({ type: "delivery-ack", id }); → Effect.void;
it.effect(
  "HL32: An automated task's frame HQ sent as a delivery is answered delivery-ack once the Mate worked it, after HQ's welcome; breaks: HQ tells the task again on every link for a day, or takes it as heard before the Mate acted",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const worked: Array<string> = [];
        const tasks: TaskLink = {
          receive: (_, take) =>
            Effect.sync(() => {
              worked.push(`claim ${take}`);
              return worked.length === 2 ? ("retry" as const) : undefined;
            }),
          letGoEnded: Effect.void,
          receiveTaken: () => Effect.succeed({ heard: "sent" }),
          message: () => Effect.succeed("recorded"),
          stop: (frame) => Effect.sync(() => worked.push(frame.taskId) > 0),
          run: Effect.never,
        };
        const { sockets } = yield* rig({
          tasks,
          automation: {
            automated: Effect.succeed(true),
            known: Effect.succeed(true),
            heard: () => Effect.void,
            keysHeard: () => Effect.void,
          },
        });
        const socket = yield* opened(sockets, 0);
        const delivery = deliveryIdOf(9);
        socket.hear({ type: "task-stop", taskId: "task-1", reason: "Stopped", delivery });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { worked, sent: socket.sent },
          { worked: [], sent: [hello("zk-1")] },
        );
        admit(socket);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { worked, acks: socket.sent.filter((frame) => frame.type === "delivery-ack") },
          { worked: ["task-1"], acks: [{ type: "delivery-ack", id: delivery }] },
        );
        const brief = { ...takenBriefOf("board-7").task, limits: { minutes: 60, costUsd: null } };
        const next = deliveryIdOf(10);
        socket.hear({ type: "task", task: brief, take: 42, delivery: next });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(acksOf(socket), [{ type: "delivery-ack", id: delivery }]);
        yield* TestClock.adjust(Duration.seconds(5));
        assert.deepStrictEqual(worked, ["task-1", "claim 42", "claim 42"]);
        assert.deepStrictEqual(acksOf(socket).at(-1), { type: "delivery-ack", id: next });
        for (const take of [0, 42]) socket.hear({ type: "task", task: { id: "board-7" }, take });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          socket.sent.filter((frame) => frame.type === "task-state"),
          [
            {
              type: "task-state",
              report: {
                taskId: "board-7",
                take: 42,
                state: "failed",
                detail: "This Mate could not read the task as it was sent.",
              },
            },
          ],
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | ended ? ackDelivery(frame.delivery) : Effect.void, → ackDelivery(frame.delivery),
it.effect(
  "HL39: A taken task's stop HQ sent as a delivery is answered delivery-ack only once the Mate's crews let go of the task, right after its task-stop-ack, and one a crew still holds is left owed and worked again when HQ tells it again on the next link; breaks: HQ drops the stop from its mailbox while a crew goes on working the task, and nothing tells the Mate again",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const holding = { crew: true };
        const delivery = deliveryIdOf(5);
        const stopId = "5b1d2c3e-4f50-4a61-8b72-9c83d4e5f601";
        const { sockets } = yield* rig({
          tasks: (sendStopAck) => ({
            receive: () => Effect.void,
            letGoEnded: Effect.void,
            receiveTaken: () => Effect.succeed({ heard: "sent" }),
            message: () => Effect.succeed("recorded"),
            stop: ({ taskId, stopId }, crewsLetGo) =>
              Effect.flatMap(crewsLetGo(taskId), (letGo) =>
                letGo && stopId !== undefined
                  ? Effect.as(sendStopAck({ type: "task-stop-ack", taskId, stopId }), true)
                  : Effect.succeed(letGo),
              ),
            run: Effect.never,
          }),
          crewsLetGo: () => Effect.sync(() => !holding.crew),
        });
        const stop = { type: "task-stop", taskId: "board-7", reason: "Released", stopId, delivery };
        const acks = (socket: FakeSocket) =>
          socket.sent.filter(
            (frame) => frame.type === "delivery-ack" || frame.type === "task-stop-ack",
          );
        const first = yield* opened(sockets, 0);
        admit(first);
        first.hear(stop);
        yield* TestClock.adjust(Duration.zero);
        const whileHeld = acks(first);

        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        admit(second);
        holding.crew = false;
        second.hear(stop);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { whileHeld, afterRelink: acks(second) },
          {
            whileHeld: [],
            afterRelink: [
              { type: "task-stop-ack", taskId: "board-7", stopId },
              { type: "delivery-ack", id: delivery },
            ],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (heard === undefined || heard === "unrecorded") return; → if (heard === undefined || heard === "unrecorded") return yield* ackDelivery(delivery);
it.effect(
  "HL-FOLLOWUPOWED: A follow-up HQ sent as a delivery is answered delivery-ack only once the Mate recorded it, and one it could not record (its delivery unrecorded) is left owed and acknowledged when HQ tells it again on the next link; breaks: HQ deletes a person's follow-up the Mate never heard",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const store = { failing: true };
        const heard: Array<string> = [];
        const { sockets } = yield* rig({
          tasks: {
            receive: () => Effect.void,
            letGoEnded: Effect.void,
            receiveTaken: () => Effect.succeed({ heard: "sent" }),
            message: (_taskId, message) =>
              Effect.sync(() => {
                if (store.failing) return "unrecorded";
                heard.push(message.id);
                return "recorded";
              }),
            stop: () => Effect.succeed(true),
            run: Effect.never,
          },
        });
        const delivery = deliveryIdOf(4);
        const followUp = {
          type: "task-message",
          taskId: "task-1",
          message: { id: "m-1", from: "reply", author: "Jana", text: "Use the blue button" },
          delivery,
        };
        const first = yield* linked(sockets, 0);
        first.hear(followUp);
        yield* TestClock.adjust(Duration.zero);
        const unrecorded = acksOf(first);

        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* linked(sockets, 1);
        store.failing = false;
        second.hear(followUp);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { unrecorded, heard, toldAgain: acksOf(second) },
          { unrecorded: [], heard: ["m-1"], toldAgain: [{ type: "delivery-ack", id: delivery }] },
        );
      }),
    ),
);

const takenBriefOf = (id: string) => ({
  type: "task",
  taken: true,
  task: {
    id,
    source: { kind: "board", putBy: "user-1", title: "Cache the menu" },
    body: "Cache it.",
  },
});

/** A Mate that cannot take in "board-7" and holds any other task, and every task frame it worked. */
const unreadyMate = () => {
  const mate = {
    answer: undefined as { readonly heard: "sent" | "over" } | undefined,
    worked: [] as Array<string>,
    /** The take number each worked task frame brought. */
    takes: [] as Array<number | undefined>,
    letGo: 0,
  };
  const tasks: TaskLink = {
    receive: () => Effect.void,
    letGoEnded: Effect.sync(() => void (mate.letGo += 1)),
    receiveTaken: (task, _crewsHold, _crewTake, again) =>
      Effect.sync(() => {
        mate.worked.push(`${again === true ? "again" : "take"} ${task.id}`);
        mate.takes.push(task.take);
        return task.id !== "board-7"
          ? { heard: "held" }
          : (mate.answer ?? { heard: "not-now", why: "no agent is available" });
      }),
    message: () => Effect.succeed("recorded"),
    stop: ({ taskId }) => Effect.sync(() => mate.worked.push(`stop ${taskId}`) > 0),
    run: Effect.never,
  };
  return { mate, tasks };
};

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (answer.heard !== "not-now") { → if (answer.heard !== "not-now" || tried > 0) {
it.effect(
  "HL-TAKEAGAIN: Other tasks pass while a brief waits 5 seconds, then 30 seconds, then a minute between retries until sent, held or over",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { mate, tasks } = unreadyMate();
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        const heardAfter = (seconds: number) =>
          Effect.gen(function* () {
            mate.worked.length = 0;
            yield* TestClock.adjust(Duration.seconds(seconds));
            return [...mate.worked];
          });
        socket.hear(takenBriefOf("board-7"));
        const first = yield* heardAfter(0);
        socket.hear(takenBriefOf("board-8"));
        const between = yield* heardAfter(4);
        const waits = [
          yield* heardAfter(1),
          yield* heardAfter(29),
          yield* heardAfter(1),
          yield* heardAfter(60),
        ];
        mate.answer = { heard: "sent" };
        const taken = yield* heardAfter(60);
        const after = yield* heardAfter(600);
        mate.answer = undefined;
        socket.hear(takenBriefOf("board-7"));
        yield* heardAfter(0);
        mate.answer = { heard: "over" };
        const over = [yield* heardAfter(5), yield* heardAfter(600)];
        assert.deepStrictEqual(
          { first, between, waits, taken, after, over },
          {
            first: ["take board-7"],
            between: ["take board-8"],
            waits: [["again board-7"], [], ["again board-7"], ["again board-7"]],
            taken: ["again board-7"],
            after: [],
            over: [["again board-7"], []],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | take === undefined ? task : { ...task, take } → task
it.effect(
  "HL-TAKENUMBER: A taken brief reaches the Mate with the take number HQ sent, on each try, and with none from an HQ that sends none; breaks: the Mate has no number to return and HQ cannot tell its takes apart",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { mate, tasks } = unreadyMate();
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        socket.hear({ ...takenBriefOf("board-7"), take: Number.MAX_SAFE_INTEGER });
        yield* TestClock.adjust(Duration.seconds(5));
        socket.hear(takenBriefOf("board-8"));
        yield* TestClock.adjust(Duration.zero);
        expect(mate.takes).toEqual([Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, undefined]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | tasks === undefined ? Effect.void : taskFrame(tasks.letGoEnded) → Effect.void
it.effect(
  "HL-LETGO: Each time HQ opens the link, the Mate lets go of the taken briefs whose tasks ended meanwhile; breaks: a task marked done while the Mate was away stays its to start",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { mate, tasks } = unreadyMate();
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        yield* TestClock.adjust(Duration.zero);
        const first = mate.letGo;
        socket.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        yield* linked(sockets, 1);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual([first, mate.letGo], [1, 2]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | endAwaited(frame.taskId, frame.take), → Effect.void,
it.effect(
  "HL-TAKESTOPPED: A stop or a closed link ends a brief's retries, and a new take has only one retry pending",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { mate, tasks } = unreadyMate();
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        socket.hear(takenBriefOf("board-7"));
        yield* TestClock.adjust(Duration.zero);
        socket.hear({ type: "task-stop", taskId: "board-7", reason: "Released" });
        yield* TestClock.adjust(Duration.minutes(5));
        const stopped = [...mate.worked];
        socket.hear(takenBriefOf("board-7"));
        yield* TestClock.adjust(Duration.zero);
        socket.hear(takenBriefOf("board-7"));
        yield* TestClock.adjust(Duration.seconds(5));
        socket.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        yield* linked(sockets, 1);
        yield* TestClock.adjust(Duration.minutes(1));
        assert.deepStrictEqual(
          { stopped, again: mate.worked.slice(stopped.length) },
          {
            stopped: ["take board-7", "stop board-7"],
            again: ["take board-7", "take board-7", "again board-7"],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | yield* heard.after; → yield* inTaskLane(heard.after);
it.effect(
  "HL-STOPWAITER: A follow-up that waits for another task's run lets a stop be worked and acknowledged at once, and is itself heard and acknowledged once that run ended; breaks: a stop waits behind a message for as long as another task works",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const ended = yield* Deferred.make<void>();
        const worked: Array<string> = [];
        const { sockets } = yield* rig({
          tasks: {
            ...unreadyMate().tasks,
            message: (_taskId, message) =>
              Effect.gen(function* () {
                if (!(yield* Deferred.isDone(ended))) return { after: Deferred.await(ended) };
                worked.push(message.id);
                return "recorded" as const;
              }),
            stop: ({ taskId }) => Effect.sync(() => worked.push(`stop ${taskId}`) > 0),
          },
        });
        const socket = yield* linked(sockets, 0);
        const [first, second, stopped] = [deliveryIdOf(1), deliveryIdOf(2), deliveryIdOf(3)];
        for (const [id, delivery] of [
          ["m-1", first],
          ["m-2", second],
        ])
          socket.hear({
            type: "task-message",
            taskId: "task-1",
            message: { id, from: "reply", author: "Jana", text: "Use the blue button" },
            delivery,
          });
        socket.hear({
          type: "task-stop",
          taskId: "task-2",
          reason: "Stopped",
          delivery: stopped,
        });
        yield* TestClock.adjust(Duration.zero);
        const waiting = { worked: [...worked], acks: acksOf(socket).map(({ id }) => id) };
        yield* Deferred.succeed(ended, undefined);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { waiting, worked, acks: acksOf(socket).map(({ id }) => id) },
          {
            waiting: { worked: ["stop task-2"], acks: [stopped] },
            worked: ["stop task-2", "m-1", "m-2"],
            acks: [stopped, first, second],
          },
        );
      }),
    ),
);

/** A Mate whose first brief of each named giving stays at work until the link ends it. */
const stuckMate = (stuck: ReadonlyArray<number>) => {
  const worked: Array<string> = [];
  const tasks: TaskLink = {
    ...unreadyMate().tasks,
    receiveTaken: ({ id, take }) =>
      Effect.suspend(() => {
        worked.push(`take ${id} ${take}`);
        return stuck.includes(take ?? 0)
          ? Effect.never.pipe(
              Effect.onInterrupt(() => Effect.sync(() => worked.push(`ended ${id} ${take}`))),
            )
          : Effect.succeed({ heard: "sent" as const });
      }),
    stop: ({ taskId, take }) => Effect.sync(() => worked.push(`stop ${taskId} ${take}`) > 0),
  };
  return { worked, tasks };
};

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.andThen(Fiber.interrupt(working)), → Effect.andThen(Effect.never),
it.effect(
  "HL-STOPBRIEF: A stop, or a later giving of the same task, ends the brief at work before its own turn, and what follows is worked; breaks: a brief that waits for HQ or its pictures holds every later stop and task",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { worked, tasks } = stuckMate([1, 2]);
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        socket.hear({ ...takenBriefOf("board-7"), take: 1 });
        yield* TestClock.adjust(Duration.zero);
        socket.hear({ ...takenBriefOf("board-7"), take: 2 });
        yield* TestClock.adjust(Duration.zero);
        socket.hear({ type: "task-stop", taskId: "board-7", reason: "Released", take: 2 });
        socket.hear({ ...takenBriefOf("board-8"), take: 3 });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(worked, [
          "take board-7 1",
          "ended board-7 1",
          "take board-7 2",
          "ended board-7 2",
          "stop board-7 2",
          "take board-8 3",
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (brief === undefined || (take !== undefined && brief.take !== take)) → if (brief === undefined)
it.effect(
  "HL-STOPLATE: A late stop of an earlier giving leaves the brief of the later one waiting for its next try; breaks: a task given again never starts",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { mate, tasks } = unreadyMate();
        const { sockets } = yield* rig({ tasks });
        const socket = yield* linked(sockets, 0);
        socket.hear({ ...takenBriefOf("board-7"), take: 2 });
        yield* TestClock.adjust(Duration.zero);
        socket.hear({ type: "task-stop", taskId: "board-7", reason: "Released", take: 1 });
        yield* TestClock.adjust(Duration.seconds(5));
        assert.deepStrictEqual(mate.worked, ["take board-7", "stop board-7", "again board-7"]);
      }),
    ),
);

/** A state.json that records what the link wrote to it, every write failing while `failing`. */
const stateFile = () => {
  const file = { writes: [] as Array<string>, failing: false };
  const wrote = (what: string) =>
    Effect.sync(() => {
      if (file.failing) return false;
      file.writes.push(what);
      return true;
    });
  return {
    file,
    mateState: {
      linked: Effect.asVoid(wrote("linked")),
      notLinked: () => Effect.void,
      build: ({ id }: { readonly id: string }) => wrote(`build ${id}`),
      merged: ({
        delivery,
        repo,
        sha,
        stageHead,
      }: {
        delivery: string;
        repo: string;
        sha: string;
        stageHead?: string | null;
      }) =>
        wrote(
          `merged ${delivery} ${repo} ${sha}${stageHead === undefined ? "" : ` stage ${stageHead ?? "held"}`}`,
        ),
      stage: ({
        delivery,
        repo,
        stageHead,
      }: {
        delivery: string;
        repo: string;
        stageHead: string | null;
      }) => wrote(`stage ${delivery} ${repo} ${stageHead ?? "held"}`),
      ended: ({ delivery, number, state }: { delivery: string; number: number; state: string }) =>
        wrote(`ended ${delivery} #${number} ${state}`),
      closed: ({ delivery, number }: { delivery: string; number: number }) =>
        wrote(`closed ${delivery} #${number}`),
      wake: ({ delivery, number, previews, branch }: MateWake) =>
        wrote(`wake #${number} ${delivery} ${previews ?? "-"} ${branch ?? "-"}`),
      turn: () => Effect.void,
      chief: (projectId: string | null) => Effect.asVoid(wrote(`chief ${projectId ?? "none"}`)),
    },
  };
};

const acksOf = (socket: FakeSocket) => socket.sent.filter((frame) => frame.type === "delivery-ack");

// witness: apps/server/src/zerops/ZeropsHqLink.ts | usage?.sender(sender) ?? Effect.void → usage?.sender(undefined) ?? Effect.void
it.effect(
  "HL33: The usage sender HQ's welcome names is handed to the link's usage lane, and a welcome that names none hands it none; breaks: a Mate captures its usage for no Mate HQ knows, or keeps reporting to a sender HQ took away",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const senders: Array<unknown> = [];
        const lane: UsageLane = {
          ping: Effect.void,
          sender: (usage) => Effect.sync(() => void senders.push(usage)),
          receive: () => Effect.void,
          run: Effect.never,
        };
        const { sockets } = yield* rig({ usage: { open: () => Effect.succeed(lane) } });
        const sender = { capture: 3, report: 2, mateId: "mate-1", orgId: "org-1" };
        const first = yield* opened(sockets, 0);
        first.hear({ ...WELCOME, usage: sender });
        yield* TestClock.adjust(Duration.zero);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        const second = yield* opened(sockets, 1);
        second.hear(WELCOME);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(senders, [sender, undefined]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | leaving.pipe(Effect.andThen(takeSender), Effect.forkIn(commands)) → takeSender
it.effect(
  "HL-MOVEDORG: A welcome that names another organization starts its sign-outs, answers HQ's ping meanwhile, and hands the usage lane its sender once they had their pass; breaks: a turn of the old organization's account counts in the new one, or HQ closes the link while the Mate signs out",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const events: Array<unknown> = [];
        const signedOut = yield* Deferred.make<void>();
        const lane: UsageLane = {
          ping: Effect.void,
          sender: (usage) => Effect.sync(() => void events.push(usage?.orgId)),
          receive: () => Effect.void,
          run: Effect.never,
        };
        const { sockets } = yield* rig({
          usage: { open: () => Effect.succeed(lane) },
          organization: (orgId) =>
            Effect.sync(() => {
              events.push(`named ${orgId}`);
              return Deferred.await(signedOut);
            }),
        });
        const socket = yield* opened(sockets, 0);
        const sender = { capture: 3, report: 2, mateId: "mate-1", orgId: "org-2" };
        socket.hear({ ...WELCOME, usage: sender });
        socket.hear({ type: "ping" });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(events, ["named org-2"]);
        assert.isTrue(socket.sent.some((frame) => frame.type === "pong"));
        yield* Deferred.succeed(signedOut, undefined);
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(events, ["named org-2", "org-2"]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.andThen(untilContainerKey(keyStore), options.mateState.linked), → options.mateState.linked,
it.effect(
  "HL-CONTAINERKEY: A link opened with a key HQ handed over is named in state.json once the container holds the key itself, and one that ended before is not; breaks: zcp asks HQ for the Mate's state before it has a key and does not ask again, or takes an ended link for one that is up",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let source: "handed" | "store" = "handed";
        const { file, mateState } = stateFile();
        const { sockets, writeStore } = yield* rig({ mateState, keySource: () => source });
        const first = yield* linked(sockets, 0);
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        yield* linked(sockets, 1);
        const before = [...file.writes];
        source = "store";
        yield* writeStore;
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual({ before, after: file.writes }, { before: [], after: ["linked"] });
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.flatMap((named) => (named ? ackDelivery(frame.delivery) : Effect.void)) → Effect.flatMap(() => ackDelivery(frame.delivery))
it.effect(
  "HL35: A build HQ delivers is named in state.json and then acknowledged, while one the file could not name is not acknowledged; breaks: zcp never takes a build HQ sent, or HQ takes as delivered a build no file names",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({ mateState });
        const socket = yield* linked(sockets, 0);
        socket.hear({ type: "build", id: "build-7", delivery: deliveryIdOf(7) });
        yield* TestClock.adjust(Duration.zero);
        file.failing = true;
        socket.hear({ type: "build", id: "build-8", delivery: deliveryIdOf(8) });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket) },
          {
            writes: ["linked", "build build-7"],
            acks: [{ type: "delivery-ack", id: deliveryIdOf(7) }],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | options.mateState?.build({ id: frame.id, delivery: frame.delivery }) ?? → Effect.succeed(true) ??
it.effect(
  "HL-NOFILE: A Mate that keeps no state.json acknowledges none of the deliveries that file carries to zcp; breaks: HQ takes a preview's build as delivered and nobody builds it",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets } = yield* rig({});
        const socket = yield* linked(sockets, 0);
        const frames = [
          { type: "build", id: "build-7" },
          { type: "merged", repo: "api", sha: "m2" },
          { type: "stage", repo: "api", stageHead: "m2" },
          { type: "change-ended", number: 15, state: "closed" },
          { type: "preview-closed", number: 16, version: 2 },
          { type: "wake", number: 17, previews: "asleep", branch: "mate/17" },
        ];
        frames.forEach((frame, index) =>
          socket.hear({ ...frame, delivery: deliveryIdOf(index + 1) }),
        );
        yield* TestClock.adjust(Duration.zero);
        const acked = new Set(acksOf(socket).map((ack) => ack.id));
        assert.deepStrictEqual(
          frames.map((frame, index) => [frame.type, acked.has(deliveryIdOf(index + 1))]),
          frames.map((frame) => [frame.type, false]),
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts |                 stageHead: frame.stageHead, →                 stageHead: "0",
it.effect(
  "HL-STAGE: A merge's stageHead and HQ's stage delivery are carried in state.json with the commit or null HQ named and then acknowledged, while one the file could not carry is not acknowledged; breaks: zcp deploys the moved main to a stage its Mate holds, never deploys a person's Update, or HQ takes as delivered a stage no file carries",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({ mateState });
        const socket = yield* linked(sockets, 0);
        socket.hear({
          type: "merged",
          repo: "api",
          sha: "m2",
          stageHead: "m1",
          delivery: deliveryIdOf(1),
        });
        socket.hear({ type: "stage", repo: "api", stageHead: "m2", delivery: deliveryIdOf(2) });
        socket.hear({ type: "stage", repo: "api", stageHead: null, delivery: deliveryIdOf(3) });
        yield* TestClock.adjust(Duration.zero);
        file.failing = true;
        socket.hear({ type: "stage", repo: "api", stageHead: "m3", delivery: deliveryIdOf(4) });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket).map((ack) => ack.id) },
          {
            writes: [
              "linked",
              `merged ${deliveryIdOf(1)} api m2 stage m1`,
              `stage ${deliveryIdOf(2)} api m2`,
              `stage ${deliveryIdOf(3)} api held`,
            ],
            acks: [deliveryIdOf(1), deliveryIdOf(2), deliveryIdOf(3)],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | return (options.mateState?.chief(projectId) ?? Effect.void).pipe( → return Effect.void.pipe(
it.effect(
  "HL-CHIEFFIRST: A Chief value HQ sends is named in state.json before the server rotates its sessions on it; breaks: a rotated session's zcp reads the old Chief from the file and serves the wrong surface until the next rotation",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({
          mateState,
          chief: (_version, projectId) =>
            Effect.sync(() => void file.writes.push(`rotated ${projectId ?? "none"}`)),
        });
        const socket = yield* linked(sockets, 0);
        socket.hear({ type: "chief", version: 2, chief: { projectId: "chief-project" } });
        socket.hear({ type: "chief", version: 3, chief: null });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(file.writes, [
          "linked",
          "chief chief-project",
          "rotated chief-project",
          "chief none",
          "rotated none",
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | sha: frame.sha, → sha: frame.repo,
it.effect(
  "HL36: A merge HQ delivers is named in state.json by its delivery with its repository and new main and then acknowledged; breaks: zcp never learns main moved or moves it to the wrong commit, or HQ takes the merge as told before the file names it",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({ mateState });
        const socket = yield* linked(sockets, 0);
        socket.hear({
          type: "merged",
          repo: "app",
          sha: "b".repeat(40),
          delivery: deliveryIdOf(7),
        });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket) },
          {
            writes: ["linked", `merged ${deliveryIdOf(7)} app ${"b".repeat(40)}`],
            acks: [{ type: "delivery-ack", id: deliveryIdOf(7) }],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const valuesMoved = options.valuesMoved ?? Effect.void; → const valuesMoved = Effect.void;
it.effect(
  "HL-VALUESMOVED: A merge and a Stage's target HQ delivers each say people's values may have moved, once named in state.json, and are acknowledged as before; breaks: a card asks on for a value a merge or a Stage's update brought, until somebody opens the conversation",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({
          mateState,
          valuesMoved: Effect.sync(() => void file.writes.push("values moved")),
        });
        const socket = yield* linked(sockets, 0);
        socket.hear({ type: "merged", repo: "api", sha: "m2", delivery: deliveryIdOf(1) });
        socket.hear({ type: "stage", repo: "api", stageHead: "m2", delivery: deliveryIdOf(2) });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket).map((ack) => ack.id) },
          {
            writes: [
              "linked",
              `merged ${deliveryIdOf(1)} api m2`,
              "values moved",
              `stage ${deliveryIdOf(2)} api m2`,
              "values moved",
            ],
            acks: [deliveryIdOf(1), deliveryIdOf(2)],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | onceAnswered(options.draftMerged?.runsChanged ?? Effect.void) → options.draftMerged?.runsChanged ?? Effect.void
it.effect(
  "HL-DRAFTWAKE: A merged Draft wakes its conversation when HQ confirms the running commit, whether the run or the welcome comes first",
  () =>
    Effect.gen(function* () {
      for (const runFirst of [true, false]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const mergedSha = "b".repeat(40);
            const later = "c".repeat(40);
            let mainHead: string | null = mergedSha;
            let run = mainRun;
            const due: Array<number> = [];
            const draftMerged = yield* makeDraftMerged({
              engine: {
                ...inertMateEngine,
                wakesOf: () =>
                  Effect.succeed([
                    {
                      conversationId: ConversationId.make("chat"),
                      key: "app/12",
                      principal: { kind: "person" as const, subject: "user" },
                      dueAt: 0,
                    },
                  ]),
                wake: ({ dueAt }) => Effect.sync(() => void due.push(dueAt)),
              },
              state: Effect.sync((): HqMateState | null => {
                if (mainHead === null) return null;
                return {
                  appId: "app",
                  standupRequestedBy: null,
                  repos: [{ name: "app", mainHead }],
                  changes: [
                    {
                      number: 12,
                      title: "Navigation",
                      state: "merged",
                      repos: [{ repo: "app", head: null, mergedSha, landedHead: null }],
                    },
                  ],
                };
              }),
              mainBranches: () => Effect.succeed(new Map<string, string>()),
              runs: Effect.sync(() => [run]),
            });
            yield* draftMerged.runsChanged;
            const { sockets } = yield* rig({ draftMerged });
            const first = yield* linked(sockets, 0);
            first.emit("close");
            mainHead = null;
            if (runFirst) {
              run = { ...mainRun, commit: later };
              yield* draftMerged.runsChanged;
            }
            yield* TestClock.adjust(Duration.millis(30));
            const next = yield* opened(sockets, 1);
            assert.deepStrictEqual(due, []);
            mainHead = later;
            admit(next);
            yield* TestClock.adjust(Duration.zero);
            const now = yield* Clock.currentTimeMillis;
            assert.deepStrictEqual(due, runFirst ? [now] : []);
            run = { ...mainRun, commit: later };
            yield* draftMerged.runsChanged;
            assert.deepStrictEqual(due, [now]);
          }),
        );
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.flatMap((missed) => (missed ? wakeLoader : Effect.void)), → Effect.asVoid,
it.effect(
  "HL-MISSEDASK: A link HQ welcomes wakes the loader when its last ask of HQ went unanswered, and only then; breaks: an update pressed while HQ was away for a few seconds waits for the loader's timer, 10 to 20 minutes",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let woken = 0;
        let missed = false;
        const { sockets } = yield* rig({
          loaderWake: Effect.sync(() => void (woken += 1)),
          loaderMissedHq: Effect.sync(() => missed),
        });
        const first = yield* linked(sockets, 0);
        const answered = woken;
        missed = true;
        first.emit("close");
        yield* TestClock.adjust(Duration.millis(30));
        yield* linked(sockets, 1);
        assert.deepStrictEqual({ answered, woken }, { answered: 0, woken: 1 });
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | : options.loaderWake.pipe(Effect.forkIn(commands), Effect.asVoid); → : Effect.void;
it.effect(
  "HL-RELEASEWAKE: A release HQ tells starts the loader's wake once per frame and answers nothing, the frames after it heard as before; breaks: a new release waits for the loader's timer, 10 to 20 minutes, though HQ told the Mate at once",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        let woken = 0;
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({
          mateState,
          loaderWake: Effect.sync(() => void (woken += 1)),
        });
        const socket = yield* linked(sockets, 0);
        socket.hear({ type: "release", component: "mate", version: "0.16.620" });
        socket.hear({ type: "release", component: "zcp", version: "9.454.0" });
        socket.hear({
          type: "merged",
          repo: "app",
          sha: "b".repeat(40),
          delivery: deliveryIdOf(7),
        });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { woken, acks: acksOf(socket), writes: file.writes },
          {
            woken: 2,
            acks: [{ type: "delivery-ack", id: deliveryIdOf(7) }],
            writes: ["linked", `merged ${deliveryIdOf(7)} app ${"b".repeat(40)}`],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | options.mateState?.ended({ → options.mateState?.closed({
it.effect(
  "HL43: A change HQ delivers as ended is named in state.json's ended and a change's previews HQ delivers as closed in its closed, each by its delivery, then acknowledged, while one the file could not name is not acknowledged; breaks: zcp keeps a merged change's previews running, stops the previews of an accepted change, or HQ takes as told what no file names",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({ mateState });
        const socket = yield* linked(sockets, 0);
        socket.hear({
          type: "change-ended",
          number: 15,
          state: "merged",
          delivery: deliveryIdOf(7),
        });
        socket.hear({
          type: "preview-closed",
          number: 16,
          version: 2,
          delivery: deliveryIdOf(8),
        });
        yield* TestClock.adjust(Duration.zero);
        file.failing = true;
        socket.hear({
          type: "change-ended",
          number: 17,
          state: "closed",
          delivery: deliveryIdOf(9),
        });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket) },
          {
            writes: [
              "linked",
              `ended ${deliveryIdOf(7)} #15 merged`,
              `closed ${deliveryIdOf(8)} #16`,
            ],
            acks: [
              { type: "delivery-ack", id: deliveryIdOf(7) },
              { type: "delivery-ack", id: deliveryIdOf(8) },
            ],
          },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.flatMap((woken) => (woken ? ackDelivery(delivery) : Effect.void)) → Effect.flatMap(() => ackDelivery(delivery))
it.effect(
  "HL47: A wake HQ delivers is named in state.json with the change it wakes and the previews and branch HQ sent with it, then acknowledged, while one the file could not name is not acknowledged; breaks: a person opens an asleep preview and it never wakes, while HQ takes the wake as told",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { file, mateState } = stateFile();
        const { sockets } = yield* rig({ mateState });
        const socket = yield* linked(sockets, 0);
        socket.hear({
          type: "wake",
          number: 15,
          previews: "asleep",
          branch: "mate/15",
          delivery: deliveryIdOf(7),
        });
        socket.hear({
          type: "wake",
          number: 14,
          previews: "run",
          branch: "mate/14",
          delivery: deliveryIdOf(6),
        });
        yield* TestClock.adjust(Duration.zero);
        file.failing = true;
        socket.hear({
          type: "wake",
          number: 16,
          previews: "asleep",
          branch: "mate/16",
          delivery: deliveryIdOf(8),
        });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { writes: file.writes, acks: acksOf(socket) },
          {
            writes: [
              "linked",
              `wake #15 ${deliveryIdOf(7)} asleep mate/15`,
              `wake #14 ${deliveryIdOf(6)} run mate/14`,
            ],
            acks: [
              { type: "delivery-ack", id: deliveryIdOf(7) },
              { type: "delivery-ack", id: deliveryIdOf(6) },
            ],
          },
        );
      }),
    ),
);

/** The turn a file is made with: none running since the epoch, and how the file says it. */
const FIRST_TURN = { running: false, at: 0 };
const AT_START = { running: false, at: "1970-01-01T00:00:00.000Z" };

/** state.json as it stands at `path`, read as zcp reads it. */
/** A merge HQ delivers as delivery `n`: app's main moved. */
const mergedOf = (n: number) => ({ delivery: deliveryIdOf(n), repo: "app", sha: "b".repeat(40) });

const stateAt = (path: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    return decodeJson(yield* fs.readFileString(path));
  });

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | merged = named(merged, delivered.delivery); → builds = named(builds, delivered.delivery);
it.effect(
  "HL40: state.json names each build and each merge HQ delivered, the latest 32 of each, the latest last and an id once; breaks: zcp never asks HQ on a merge, or the file grows with every delivery of a long run",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const path = `${dir}/state.json`;
        const file = yield* makeMateStateFile(path, FIRST_TURN);
        yield* file.build({ id: "build-1", delivery: deliveryIdOf(100) });
        yield* file.merged(mergedOf(1));
        yield* file.merged(mergedOf(2));
        yield* file.merged(mergedOf(1));
        const named = yield* stateAt(path);
        for (let n = 3; n <= 34; n += 1) yield* file.merged(mergedOf(n));
        const capped = yield* stateAt(path);
        const build = { delivery: deliveryIdOf(100), type: "build", id: "build-1" };
        const merges = (ns: ReadonlyArray<number>) =>
          ns.map((n) => ({ type: "merged", ...mergedOf(n) }));
        assert.deepStrictEqual(
          { named, capped },
          {
            named: {
              link: "not-linked",
              reason: "starting",
              builds: ["build-1"],
              merged: [deliveryIdOf(2), deliveryIdOf(1)],
              ended: [],
              closed: [],
              wake: [],
              deliveries: [build, ...merges([1, 2])],
              turn: AT_START,
            },
            capped: {
              link: "not-linked",
              reason: "starting",
              builds: ["build-1"],
              merged: Array.from({ length: 32 }, (_, n) => deliveryIdOf(n + 3)),
              ended: [],
              closed: [],
              wake: [],
              deliveries: [build, ...merges(Array.from({ length: 34 }, (_, n) => n + 1))],
              turn: AT_START,
            },
          },
        );
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | ended = named(ended, delivered.delivery); → ended = named(closed, delivered.delivery);
it.effect(
  "HL44: state.json names each ended change and each closed preview HQ delivered in its own list, the latest last and an id once; breaks: zcp's preview pass deletes the previews of a change that only had newer work, or never hears a change ended",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const path = `${dir}/state.json`;
        const file = yield* makeMateStateFile(path, FIRST_TURN);
        const endedOf = (n: number) => ({ delivery: deliveryIdOf(n), number: n, state: "merged" });
        const closed2 = { delivery: deliveryIdOf(2), number: 2, version: 1 };
        yield* file.ended(endedOf(1));
        yield* file.closed(closed2);
        yield* file.ended(endedOf(3));
        yield* file.ended(endedOf(1));
        assert.deepStrictEqual(yield* stateAt(path), {
          link: "not-linked",
          reason: "starting",
          builds: [],
          merged: [],
          ended: [deliveryIdOf(3), deliveryIdOf(1)],
          closed: [deliveryIdOf(2)],
          wake: [],
          deliveries: [
            { type: "change-ended", ...endedOf(1) },
            { type: "preview-closed", ...closed2 },
            { type: "change-ended", ...endedOf(3) },
          ],
          turn: AT_START,
        });
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | ...wake.filter(({ delivery }) => delivery !== delivered.delivery), → ...wake,
it.effect(
  "HL48: state.json carries its wake list from its first write, empty before any wake, and names each wake HQ delivered with its change, the latest last and a delivery once; breaks: zcp never puts a preview to sleep on a Mate that relays wakes, or works one wake twice",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const path = `${dir}/state.json`;
        const file = yield* makeMateStateFile(path, FIRST_TURN);
        const wakeAt = Effect.map(
          stateAt(path),
          (state) => (state as { readonly wake: unknown }).wake,
        );
        const first = yield* wakeAt;
        yield* file.wake({ delivery: deliveryIdOf(1), number: 15 });
        yield* file.wake({ delivery: deliveryIdOf(2), number: 4 });
        yield* file.wake({ delivery: deliveryIdOf(1), number: 15 });
        const named = yield* wakeAt;
        assert.deepStrictEqual(
          { first, named },
          {
            first: [],
            named: [
              { delivery: deliveryIdOf(2), number: 4 },
              { delivery: deliveryIdOf(1), number: 15 },
            ],
          },
        );
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | deliveries.some(({ delivery }) => delivery === delivered.delivery) → false
it.effect(
  "HL-DELIVERYPLACE: state.json carries each delivery's value in the order it arrived, a wake with its previews and branch, a delivery told again in its first place, the latest 64; breaks: zcp, acting on the values in file order, wakes the previews of a change whose previews a later delivery stopped, or the file grows with every delivery",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const path = `${dir}/state.json`;
        const file = yield* makeMateStateFile(path, FIRST_TURN);
        const deliveriesAt = Effect.map(
          stateAt(path),
          (state) => (state as { readonly deliveries: ReadonlyArray<unknown> }).deliveries,
        );
        const wake = { delivery: deliveryIdOf(1), number: 15, previews: "run", branch: "mate/15" };
        const closed = { delivery: deliveryIdOf(2), number: 15, version: 3 };
        yield* file.wake(wake);
        yield* file.closed(closed);
        yield* file.wake(wake);
        const ordered = yield* deliveriesAt;
        for (let n = 3; n <= 70; n += 1) yield* file.merged(mergedOf(n));
        const capped = yield* deliveriesAt;
        assert.deepStrictEqual(
          { ordered, capped },
          {
            ordered: [
              { type: "wake", ...wake },
              { type: "preview-closed", ...closed },
            ],
            capped: Array.from({ length: 64 }, (_, n) => ({ type: "merged", ...mergedOf(n + 7) })),
          },
        );
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | ...(chief === undefined ? {} : { chief }), → ...{},
it.effect(
  "HL-CHIEFFILE: state.json carries the Chief value the server holds from its first write, kept from an earlier link, and names each one HQ sends, null for none, while a server that holds none names none; breaks: every zcp serve start reads the Mate's whole state from HQ to learn its Chief, or a zcp started before the link opens reads no Chief and a Chief serves the single-project surface",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const chiefIn = (path: string) =>
          Effect.map(stateAt(path), (state) => (state as { readonly chief?: unknown }).chief);
        const none = yield* makeMateStateFile(`${dir}/none.json`, FIRST_TURN);
        const kept = yield* makeMateStateFile(`${dir}/kept.json`, FIRST_TURN, "p-kept");
        const before = {
          none: yield* chiefIn(`${dir}/none.json`),
          kept: yield* chiefIn(`${dir}/kept.json`),
        };
        yield* none.chief("p-heard");
        yield* kept.chief(null);
        const after = {
          none: yield* chiefIn(`${dir}/none.json`),
          kept: yield* chiefIn(`${dir}/kept.json`),
        };
        assert.deepStrictEqual(
          { before, after },
          {
            before: { none: undefined, kept: { projectId: "p-kept" } },
            after: { none: { projectId: "p-heard" }, kept: null },
          },
        );
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsMateStateFile.ts | link = { link: "not-linked", reason }; → link = { link: "not-linked", reason }; builds = [];
it.effect(
  "HL41: A link's opening and end change only link and reason in state.json, the builds and merges it names kept; breaks: zcp, woken by a build HQ delivered just before the link dropped, finds it no longer named and never takes it",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const dir = yield* (yield* FileSystem.FileSystem).makeTempDirectoryScoped();
        const path = `${dir}/state.json`;
        const file = yield* makeMateStateFile(path, FIRST_TURN);
        yield* file.build({ id: "build-1", delivery: deliveryIdOf(100) });
        yield* file.merged(mergedOf(1));
        yield* file.linked;
        const up = yield* stateAt(path);
        yield* file.notLinked("closed");
        const down = yield* stateAt(path);
        const ids = {
          builds: ["build-1"],
          merged: [deliveryIdOf(1)],
          ended: [],
          closed: [],
          wake: [],
          deliveries: [
            { delivery: deliveryIdOf(100), type: "build", id: "build-1" },
            { type: "merged", ...mergedOf(1) },
          ],
          turn: AT_START,
        };
        assert.deepStrictEqual(
          { up, down },
          {
            up: { link: "linked", ...ids },
            down: { link: "not-linked", reason: "closed", ...ids },
          },
        );
      }),
    ).pipe(Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | return Effect.andThen(ended, ackDelivery(frame.delivery)); → return ended;
it.effect(
  "HL37: A session HQ closes has its connections ended and the close acknowledged after; breaks: HQ tells a closed session again on every link, or a signed-out person keeps their connection",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const events: Array<string> = [];
        const { sockets } = yield* rig({
          end: (subject) =>
            Effect.sync(() => void events.push("session" in subject ? subject.session : "all")),
        });
        const socket = yield* linked(sockets, 0);
        socket.hear({ type: "close-session", sessionId: "s-1", delivery: deliveryIdOf(7) });
        yield* TestClock.adjust(Duration.zero);
        assert.deepStrictEqual(
          { events, acks: acksOf(socket) },
          { events: ["s-1"], acks: [{ type: "delivery-ack", id: deliveryIdOf(7) }] },
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (automation !== undefined && !(yield* automation.known)) { → if (automation !== undefined) {
it.effect(
  "HL38: A Mate that holds no word on whether it is automated asks HQ's state once its welcome came and keeps HQ's answer, and one that holds it asks nothing; breaks: an automated Mate never works its tasks, or every link asks HQ for the Mate's whole state",
  () =>
    Effect.gen(function* () {
      for (const known of [false, true]) {
        yield* Effect.scoped(
          Effect.gen(function* () {
            const asked = { count: 0 };
            const heard: Array<boolean | undefined> = [];
            const { sockets } = yield* rig({
              automation: {
                automated: Effect.sync(() => heard.at(-1) === true),
                known: Effect.succeed(known),
                heard: (mate) => Effect.sync(() => void heard.push(mate.automated)),
                keysHeard: () => Effect.void,
              },
              mateRecord: Effect.sync(() => {
                asked.count += 1;
                return { automated: true };
              }),
            });
            const socket = yield* opened(sockets, 0);
            yield* TestClock.adjust(Duration.zero);
            assert.strictEqual(asked.count, 0);
            admit(socket);
            yield* TestClock.adjust(Duration.zero);
            assert.deepStrictEqual(
              { asked: asked.count, heard },
              known ? { asked: 0, heard: [] } : { asked: 1, heard: [true] },
            );
          }),
        );
      }
    }),
);

/** Where the frames a Mate sends HQ are recorded, for HQ's tests to decode at the z3 commit it pins. */
const HQ_RECORDINGS = "../../../../../recordings/hq";

/** A recording of `frame` as the link sent it, with the steps that write it again. */
const recordedFrame = (capture: string, frame: unknown) =>
  `${JSON.stringify(
    {
      $provenance: {
        producer: "mate",
        target: "This build's own link and overview feed, run in process on the test's clock.",
        capture,
        command:
          "cd apps/server && vp test run src/zerops/hqLink/hqLink.unit.test.ts -t 'recordings HQ decodes' -u",
        steps: [
          "The case builds the overview with mateOverviewFeed over sources wired as on Zerops: every capability the link layer sets, the previews and change-numbering protocols of a zcp listing every capability it has, one stand-in provider, a signed-in login, a working chat, an engine conversation and an applied crew.",
          "It dials makeZeropsHqLink against a socket that keeps each frame the link sends, as JSON, and admits the link with HQ's welcome and an empty acked.",
          "Written with -u; a run without it fails while a frame differs from its recording.",
        ],
      },
      frame,
    },
    null,
    2,
  )}\n`;

/** The inputs of the recorded Mate, as its sources would read them on Zerops. */
const provider = Schema.decodeUnknownSync(ServerProvider)({
  instanceId: "opencode",
  driver: "opencode",
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-10T09:00:00Z",
  models: [{ slug: "opencode/free", name: "Free", isCustom: false, capabilities: null }],
});
const login = {
  id: "claude-work",
  agent: "claude-code",
  label: "Work",
  kind: "subscription",
  default: false,
  token: false,
  state: "authorized",
  verification: { status: "authenticated" },
  signedInBy: ZeropsUserId.make("user-1"),
} as const;
const shell = Schema.decodeUnknownSync(OrchestrationThreadShell)({
  id: "chat-1",
  projectId: "project-1",
  title: "Add a login page",
  modelSelection: { instanceId: "claudeAgent", model: "claude-opus-5" },
  runtimeMode: "approval-required",
  branch: null,
  worktreePath: null,
  latestTurn: null,
  createdAt: "2026-12-10T08:00:00Z",
  updatedAt: "2026-12-10T08:30:00Z",
  session: null,
  latestUserMessageAt: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  hasActionableProposedPlan: false,
});
const conversation = Schema.decodeUnknownSync(ConversationRow)({
  conversationId: "chat-1",
  agent: null,
  revision: { environmentId: "env-1", epoch: 1, seq: 4 },
  state: { kind: "working", since: 1_791_000_000_000, waitsOnHelpers: false },
  activeRunId: "run-1",
  latestRun: { id: "run-1", end: null, endedAt: null, turnState: "running" },
  liveStep: {
    kind: "calls",
    since: "2026-12-10T08:30:00Z",
    calls: [
      {
        id: "run-1.call",
        activityKind: "tool.updated",
        itemType: "file_change",
        title: "Edit",
        toolName: "Edit",
        startedAt: "2026-12-10T08:30:00Z",
      },
    ],
  },
  subject: "Add a login page",
  snippet: null,
  at: 1_791_000_000_000,
  askedAt: null,
});
const crew = Schema.decodeUnknownSync(CrewSnapshot)({
  crewId: "main",
  crews: [],
  status: "applied",
  seq: 1,
  crew: { name: "Shop", briefTitle: "", briefVersion: 1, briefExcerpt: "" },
  crewmates: [],
  hosts: [],
  board: { tasks: [] },
  run: null,
  attention: [],
  devHosts: [],
  landedNotDelivered: 0,
  lastError: null,
});
const zcp = {
  installed: "1.0.0",
  latest: "1.0.0",
  contract: 2,
  updateAvailable: false,
  checkedAt: "2026-12-10T09:00:00Z",
  capabilities: [
    "previews",
    "previews-wake",
    "pools-sleep",
    "previews-handover",
    "stage-hold",
    "change-numbers",
    "change-repos",
    "change-next",
    "change-new-parts",
    "serving-ask",
    "origin-answered",
  ],
};

// witness: apps/server/src/zerops/hqOverview/mateOverviewFeed.ts | ...(sources.command === undefined ? {} : { command: sources.command }), → ...(sources.command === undefined ? {} : {}),
it.effect(
  "HL50: The hello and the first whole overview a Mate wired as on Zerops sends are the recordings HQ decodes, written by this link and feed; breaks: HQ's readers pass on a frame no Mate sends while every real Mate's report is refused",
  () =>
    Effect.gen(function* () {
      const feed = yield* mateOverviewFeed({
        environmentId: EnvironmentId.make("env-1"),
        serverVersion: "0.18.0",
        providers: {
          probes: Effect.succeed([{ provider, probe: "answered" }]),
          defaultModel: Effect.succeed(null),
          changes: Stream.empty,
        },
        chats: Effect.succeed({
          threads: [{ state: { kind: "working", waitsOnHelpers: false, since: 1 }, shell }],
          conversations: [conversation],
        }),
        engine: { protocol: Math.max(...MATE_ENGINE_PROTOCOLS) },
        crew: { snapshot: () => Stream.make(crew) },
        agentAuth: {
          latest: Effect.succeed({ available: true, agents: [] }),
          changes: Stream.empty,
        },
        agentLogin: { latest: Effect.succeed({}), changes: Stream.empty },
        logins: { latest: Effect.succeed([login]), changes: Stream.empty },
        lastSigners: Effect.succeed({ "claude-work": ZeropsUserId.make("user-1") }),
        signedAt: Effect.succeed({ "claude-work": "2026-12-10T08:00:00Z" }),
        update: { current: Effect.undefined, changes: Stream.empty },
        domainEvents: Stream.empty,
        setupMarker: Effect.succeed(true),
        command: { protocol: LINK_COMMAND_PROTOCOL },
        messages: { protocol: MATE_MESSAGES_PROTOCOL },
        board: { protocol: MATE_BOARD_PROTOCOL },
        computers: {
          counted: Effect.succeed({ days: 3, byKind: { visit: 4 } }),
          changes: Stream.empty,
        },
        previews: Effect.succeed(zcpPreviewsProtocol(zcp)),
        changesProtocol: Effect.succeed(zcpChangesProtocol(zcp)),
      });
      yield* TestClock.adjust(Duration.zero);
      const { summary, operator } = Option.getOrThrow(yield* feed.report);
      expect(summary.identity.computers).toEqual({ protocol: 1 });
      expect(operator?.computers).toEqual({ days: 3, byKind: { visit: 4 } });
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE engine_origin SET origin = '3a69b0c41f762d85'`;
      const { sockets } = yield* engineRig({
        overview: () => summary,
        operator: () => operator!,
        run: "3f9b2c1e-7a4d-4e8f-9b6a-2d1c0e5f4a3b",
      });
      const socket = yield* linked(sockets, 0);
      const [hello, overview] = socket.sent;
      const frames = {
        "values.json": recordedFrame(
          "The link's first values frame after HQ's welcome and acked: the burst of its first overview read, the whole overview at version 1 in it.",
          socket.wire[1],
        ),
        "hello.json": recordedFrame(
          "The link's first frame, its hello, once its socket opened.",
          hello,
        ),
        "overview.json": recordedFrame(
          "The link's first overview frame after HQ's welcome and acked: the whole overview, version 1.",
          overview,
        ),
      };
      const fs = yield* FileSystem.FileSystem;
      // A run with -u writes each recording as the case ends; any other run holds the committed one.
      const held: Record<string, string> = {};
      for (const [name, text] of Object.entries(frames)) {
        const path = new URL(`${HQ_RECORDINGS}/${name}`, import.meta.url).pathname;
        const written = yield* Effect.promise(() =>
          expect(text)
            .toMatchFileSnapshot(path)
            .then(
              () => true,
              () => false,
            ),
        );
        held[name] = written ? text : yield* fs.readFileString(path);
      }
      expect(frames).toStrictEqual(held);
    }).pipe(Effect.scoped, Effect.provide([NodeServices.layer, sqliteWithEngineTables])),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | const UNREACHED_FAST_MS = 60_000; → const UNREACHED_FAST_MS = 0;
it.effect(
  "HL-UNREACHED: A dial that never opens, failed or unanswered for 4 s, repeats at the shortest wait for a minute and after the growing wait from then on, while a link HQ opened and closed waits longer at once, and so does any dial once HQ admitted this run; breaks: a new Mate stays unlinked for half a minute after HQ came back, or a fleet dials an HQ that is gone each second",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets } = yield* rig({ reconnectDelaysMs: [1_000, 30_000] });
        yield* TestClock.adjust(Duration.zero);
        assert.lengthOf(sockets, 1);
        for (let dial = 0; dial < 20; dial++) {
          sockets[dial]!.failDial("connect ECONNREFUSED");
          yield* TestClock.adjust(Duration.millis(1_250));
          assert.lengthOf(sockets, dial + 2);
        }
        // Unanswered: closed after 4 s and dialled again within the spread.
        yield* TestClock.adjust(Duration.millis(4_250));
        assert.isTrue(sockets[20]!.closed);
        assert.lengthOf(sockets, 22);
        for (let dial = 21; sockets.length === dial + 1 && dial < 80; dial++) {
          sockets[dial]!.failDial("connect ECONNREFUSED");
          yield* TestClock.adjust(Duration.millis(1_250));
        }
        // The minute is over: the shortest wait once more, then the longest.
        const after = sockets.length;
        assert.isBelow(after, 70);
        yield* TestClock.adjust(Duration.seconds(20));
        assert.lengthOf(sockets, after);

        const known = yield* rig({ reconnectDelaysMs: [1_000, 30_000] });
        (yield* linked(known.sockets, 0)).emit("close");
        yield* TestClock.adjust(Duration.millis(1_250));
        known.sockets[1]!.failDial("connect ECONNREFUSED");
        yield* TestClock.adjust(Duration.seconds(20));
        assert.lengthOf(known.sockets, 2);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | if (unheard !== undefined && unheard !== warned) { → if (unheard === "") {
it.effect(
  "HL-UNHEARD: A link try that fails before HQ hears it, by a throw in the dial or a socket failing before it opens, writes why to the container's log once per cause and the link keeps dialling; breaks: a Mate that never reaches HQ stands at closed with nothing in its journal and nothing at HQ",
  () => {
    const logged: Array<string> = [];
    const logger = Logger.make(({ message }) => void logged.push(JSON.stringify(message)));
    return Effect.scoped(
      Effect.gen(function* () {
        let dials = 0;
        const sockets: Array<FakeSocket> = [];
        yield* makeZeropsHqLink({
          hqOrigin: "https://hq.test",
          serviceId: "zcp",
          publicOrigin: "https://mate.test",
          readKey: Effect.succeed("zk-1"),
          connect: (url) => {
            dials += 1;
            if (dials <= 2) throw new Error("HQ link requires an IPv6 address");
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
          },
          report: Effect.succeed(Option.none()),
          deliveryId: Effect.die("no delivery on this link"),
          changes: Stream.never,
          attention: Stream.never,
          run: RUN,
          reconnectDelaysMs: [20],
        }).pipe(Effect.provide(emptyDatabase));
        yield* TestClock.adjust(Duration.millis(100));
        expect(sockets).toHaveLength(1);
        sockets[0]!.failDial("getaddrinfo ENOTFOUND hq.test");
        yield* TestClock.adjust(Duration.millis(30));
        expect(sockets).toHaveLength(2);
        sockets[1]!.failDial("getaddrinfo ENOTFOUND hq.test");
        yield* TestClock.adjust(Duration.millis(30));
        expect(sockets).toHaveLength(3);
        const said = logged.filter((line) => line.includes("zerops hq link"));
        expect(said).toHaveLength(2);
        expect(said[0]).toContain("the link failed: Error: HQ link requires an IPv6 address");
        expect(said[1]).toContain("the dial failed: getaddrinfo ENOTFOUND hq.test");
      }),
    ).pipe(Effect.provide(Logger.layer([logger], { mergeWithExisting: false })));
  },
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | }).pipe(Effect.andThen(send({ type: "message-refused", id, about: read }))); → }).pipe(Effect.asVoid);
it.effect(
  "HL-MESSAGEREFUSED: A message whose about this Mate cannot read is answered message-refused with its kind and the members its about held, and a message it reads is not; breaks: the Mate drops a notice in silence and HQ resends it on every link forever",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const { sockets } = yield* rig();
        const socket = yield* linked(sockets, 0);
        const message = {
          id: "0b6f3c1e-2d4a-4e5f-8a7b-000000000381",
          chainId: "0b6f3c1e-2d4a-4e5f-8a7b-000000000381",
          hop: 1,
          kind: "notice",
          about: { appId: "app-a", repo: "r", number: 3, branch: "main", head: "abc", newer: "x" },
          words: "Merged.",
          sentAt: "2026-12-21T00:00:00.000Z",
        };
        socket.hear({ type: "message", message });
        // A notice this build reads, a conflict's, is not refused.
        const { newer: _, ...read } = message.about;
        socket.hear({
          type: "message",
          message: {
            ...message,
            id: "0b6f3c1e-2d4a-4e5f-8a7b-000000000382",
            about: { ...read, conflict: { version: 1, paths: ["a.ts"] } },
          },
        });
        yield* TestClock.adjust(Duration.zero);
        expect(socket.sent.filter(({ type }) => type === "message-refused")).toEqual([
          {
            type: "message-refused",
            id: message.id,
            about: "notice: appId, branch, head, newer, number, repo",
          },
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsHqLink.ts | Effect.andThen(options.closeForBrowser, ackDelivery(frame.delivery)) → Effect.andThen(ackDelivery(frame.delivery), options.closeForBrowser)
it.effect(
  "HL-COMPUTERS: A new browser's delivery waits for the computers before the ack and the next frame",
  () =>
    Effect.gen(function* () {
      const closed = yield* Deferred.make<void>();
      const { sockets } = yield* rig({ closeForBrowser: Deferred.await(closed) });
      const socket = yield* linked(sockets, 0);
      const before = socket.sent.length;
      socket.hear({ type: "close-computers", delivery: deliveryIdOf(8) });
      socket.hear({ type: "ping" });
      yield* TestClock.adjust(Duration.zero);
      expect(socket.sent.slice(before)).toEqual([]);
      yield* Deferred.succeed(closed, undefined);
      yield* TestClock.adjust(Duration.zero);
      expect(socket.sent.slice(before)).toEqual([
        { type: "delivery-ack", id: deliveryIdOf(8) },
        { type: "pong" },
      ]);
    }),
);
