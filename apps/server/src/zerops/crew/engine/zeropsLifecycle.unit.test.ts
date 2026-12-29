import {
  ConversationId,
  ZeropsMateCopies,
  type ItemLifecyclePayload,
  type SpiEvent,
  type ZeropsCopyStatus,
  type ThreadId,
  type ThreadLease,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { conversationOfThread, providerThreadOf } from "../../../engine/MateEngine.ts";
import { PersistenceSqlError } from "../../../persistence/Errors.ts";
import { SqlitePersistenceMemory } from "../../../persistence/Layers/Sqlite.ts";
import * as ZeropsThreadLifecycle from "../../../persistence/ZeropsThreadLifecycle.ts";
import { applyToolCall } from "../../../spi/toolCall.ts";
import type { LeaseChange } from "../../lease/leaseBinding.ts";
import { ZEROPS_ENVELOPE_FENCE } from "../../zeropsEnvelope.ts";
import * as ZeropsLifecycle from "../../ZeropsLifecycle.ts";
import { parseZcpStatus } from "../../ZeropsZcpStatus.ts";

/** The state a new subscriber sees first: what the lifecycle answers for one conversation. */
const latestOf = (lifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"], threadId: ThreadId) =>
  Effect.scoped(Effect.map(lifecycle.subscribe(threadId), (subscription) => subscription.latest));

/** The Mate's copies a new subscriber sees first. */
const copiesOf = (lifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"]) =>
  Effect.scoped(Effect.map(lifecycle.subscribeCopies, (subscription) => subscription.latest));

const THREAD = "thread-1" as ThreadId;
const CONVERSATION = ConversationId.make("mate");
const SESSION = providerThreadOf(CONVERSATION);
const envelopeJsonText = (phase: string) =>
  JSON.stringify({
    phase,
    environment: "container",
    project: { id: "proj-1", name: "z3-eval" },
    services: [
      {
        hostname: "kanbandev",
        typeVersion: "nodejs@22",
        runtimeClass: "dynamic",
        status: "ACTIVE",
        bootstrapped: true,
      },
    ],
    generated: "2026-08-28T12:00:00Z",
  });

const envelopeBlock = (phase: string) =>
  `## Status\n\nPhase: ${phase}\n\n\`\`\`${ZEROPS_ENVELOPE_FENCE}\n${envelopeJsonText(phase)}\n\`\`\`\n`;

let eventCounter = 0;

/**
 * A Claude `item.completed`/`item.started` for one tool, with its tool call attached by
 * `applyToolCall`, the enrichment the real bus applies.
 */
const claudeEvent = (options: {
  readonly threadId?: ThreadId;
  readonly toolName?: string;
  readonly text?: string;
  readonly type?: "item.started" | "item.completed";
  readonly itemId?: string;
  readonly input?: Record<string, unknown>;
  readonly isError?: boolean;
}): SpiEvent =>
  applyToolCall({
    eventId: `evt-${(eventCounter += 1)}`,
    provider: "claudeAgent",
    threadId: options.threadId ?? THREAD,
    createdAt: "2026-08-28T12:00:00Z",
    type: options.type ?? "item.completed",
    itemId: options.itemId ?? `toolu_${options.toolName ?? "workflow"}`,
    payload: {
      itemType: "mcp_tool_call",
      status: options.type === "item.started" ? "inProgress" : "completed",
      title: "zerops",
      data: {
        toolName: options.toolName ?? "mcp__zerops__zerops_workflow",
        input: options.input ?? { action: "status" },
        ...(options.type === "item.started"
          ? {}
          : {
              result: {
                type: "tool_result",
                tool_use_id: options.itemId ?? "toolu_01",
                content: [{ type: "text", text: options.text ?? envelopeBlock("develop-active") }],
                ...(options.isError === true ? { is_error: true } : {}),
              },
            }),
      },
    } satisfies ItemLifecyclePayload,
  } as SpiEvent);

const persistence = ZeropsThreadLifecycle.layer.pipe(Layer.provideMerge(SqlitePersistenceMemory));

/** The feed over a fresh store; `ingest` is its receipt: it returns once the event is folded in. */
const withLifecycle = <A, E>(
  use: (lifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"]) => Effect.Effect<A, E, never>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
      const lifecycle = yield* ZeropsLifecycle.make({
        toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
        repository,
        threadOwner: conversationOfThread,
      });
      return yield* use(lifecycle);
    }),
  ).pipe(Effect.provide(persistence));

/** `branch` null: a lease acquired for none. */
const lease = (alias: string, state = "held", branch: string | null = "feat-x") => ({
  alias,
  pool: "webpool",
  ...(branch === null ? {} : { branch }),
  containerHostname: `node-id-${alias.split("-")[1]}.runtime.webpool.zerops`,
  state,
  unverified: false,
});
const envelopeWith = (leases: ReadonlyArray<unknown> | undefined) => ({
  ...JSON.parse(envelopeJsonText("develop-active")),
  ...(leases === undefined ? {} : { leases }),
});
/** A `zerops_lease` call's result, as zcp's JSON carrier writes it. */
const leaseCall = (options: {
  readonly input: Record<string, unknown>;
  readonly leases?: ReadonlyArray<unknown>;
  readonly envelope?: ReadonlyArray<unknown> | undefined;
  readonly threadId?: ThreadId;
}) =>
  claudeEvent({
    threadId: options.threadId ?? SESSION,
    toolName: "mcp__zerops__zerops_lease",
    input: options.input,
    text: JSON.stringify({
      action: options.input.action,
      leases: options.leases ?? [],
      envelope: envelopeWith(options.envelope),
    }),
  });
const acquire = (alias: string, held: ReadonlyArray<unknown>, branch = "feat-x") =>
  leaseCall({
    input: { action: "acquire", pool: "webpool", branch },
    leases: [lease(alias, "held", branch)],
    envelope: held,
  });
/** Any other Zerops tool whose envelope reads zcp's leases. */
const statusReading = (leases: ReadonlyArray<unknown> | undefined) =>
  claudeEvent({
    threadId: SESSION,
    toolName: "mcp__zerops__zerops_deploy",
    text: JSON.stringify({ status: "DEPLOYED", envelope: envelopeWith(leases) }),
  });

/** What a `zerops_lease action=status` call read of a lease's checkout (spec-mate §2.8a.3). */
const read = (readAt: string, lastChangeAt: string) => ({
  lastChangeAt,
  previewOpenConns: 0,
  acquiredAt: "2026-10-23T18:00:00Z",
  readAt,
});
const acquiredAt = "2026-10-23T18:00:00Z";
const unsaved = { files: [" M src/App.tsx"], fileCount: 1, unpushedCommits: 2 };
/** A `zerops_lease action=status` call, whose envelope carries what it read of each lease. */
const leaseStatus = (leases: ReadonlyArray<unknown>) =>
  leaseCall({ input: { action: "status" }, leases, envelope: leases });

interface CheckoutTold {
  readonly alias: string;
  readonly bound: Readonly<Record<string, ReadonlyArray<string>>>;
}

/**
 * The feed over conversations whose records keep all bound leases. Each checkout change records
 * who was bound to which holdings when it was told.
 */
const withConversations = <A, E>(
  use: (
    lifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"],
    checkouts: () => Effect.Effect<ReadonlyArray<CheckoutTold>>,
  ) => Effect.Effect<A, E, never>,
  copyChanges?: Stream.Stream<ZeropsCopyStatus | undefined>,
  readCopies?: Effect.Effect<ZeropsCopyStatus | undefined>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
      const records = yield* Ref.make<Readonly<Record<string, ReadonlyArray<ThreadLease>>>>({});
      const changedCheckouts = yield* Ref.make<ReadonlyArray<CheckoutTold>>([]);
      const boundAliases = Effect.map(Ref.get(records), (all) =>
        Object.fromEntries(
          Object.entries(all).map(([conversation, leases]) => [
            conversation,
            leases.map(({ alias }) => alias),
          ]),
        ),
      );
      const lifecycle = yield* ZeropsLifecycle.make({
        toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
        repository,
        ...(copyChanges === undefined ? {} : { copyChanges }),
        ...(readCopies === undefined ? {} : { readCopies }),
        threadOwner: conversationOfThread,
        leaseBindings: Effect.map(Ref.get(records), (all) => ({
          bindings: Object.entries(all).flatMap(([conversation, leases]) =>
            leases.map(({ alias, branch, repo, acquiredAt }) => ({
              conversation: conversation as ThreadId,
              alias,
              taskId: null,
              taskTitle: null,
              archived: false,
              branch,
              repo,
              acquiredAt,
            })),
          ),
          complete: true,
        })),
        recordLease: (conversation, change: LeaseChange) =>
          Ref.update(records, (all) => {
            if (change._tag === "LeaseReused") return all;
            const held = all[conversation] ?? [];
            const kept =
              change._tag === "BindLease"
                ? held.some(({ alias }) => alias === change.lease.alias)
                  ? held
                  : [...held, change.lease]
                : held.filter(({ alias }) => alias !== change.ended);
            const { [conversation]: _held, ...others } = all;
            return kept.length === 0 ? others : { ...others, [conversation]: kept };
          }),
        checkoutChanged: (alias) =>
          Effect.flatMap(boundAliases, (bound) =>
            Ref.update(changedCheckouts, (all) => [...all, { alias, bound }]),
          ),
      });
      return yield* use(lifecycle, () => Ref.get(changedCheckouts));
    }),
  ).pipe(Effect.provide(persistence));
const sessionOf = (name: string) => providerThreadOf(ConversationId.make(name));
const release = (alias: string, threadId: ThreadId, held: ReadonlyArray<unknown>) =>
  leaseCall({
    input: { action: "release", lease: alias },
    leases: [lease(alias, "released")],
    envelope: held,
    threadId,
  });
const acquireBy = (threadId: ThreadId, alias: string, held: ReadonlyArray<unknown>) => ({
  ...acquire(alias, held),
  threadId,
});

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | ? previous.envelope === undefined → ? previous.envelope !== undefined
it.effect(
  "CD51: A conversation's Zerops strip shows the newest envelope a zerops tool result carried, fenced or under a JSON envelope key, and a result that carries none or a corrupt one leaves the last envelope standing",
  () =>
    Effect.gen(function* () {
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(claudeEvent({}));
          const state = yield* latestOf(lifecycle, THREAD);
          expect(state.envelope?.phase).toBe("develop-active");
          expect((yield* copiesOf(lifecycle)).services?.[0]?.hostname).toBe("kanbandev");
          expect(state.envelope).not.toHaveProperty("services");
          expect(state.recentTools.at(-1)?.toolName).toBe("zerops_workflow");
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(claudeEvent({ text: envelopeBlock("bootstrap-active") }));
          yield* lifecycle.ingest(claudeEvent({ text: envelopeBlock("develop-active") }));
          expect((yield* latestOf(lifecycle, THREAD)).envelope?.phase).toBe("develop-active");
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(claudeEvent({}));
          yield* lifecycle.ingest(
            claudeEvent({
              toolName: "mcp__zerops__zerops_deploy",
              text: '{"service":"kanbandev","status":"ok"}',
            }),
          );
          const state = yield* latestOf(lifecycle, THREAD);
          expect(state.envelope?.phase, "a result that carries none").toBe("develop-active");
          expect(state.recentTools.map((tool) => tool.toolName)).toEqual([
            "zerops_workflow",
            "zerops_deploy",
          ]);
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          // A Mate's envelope names the version its stage runs (zcp spec-mate §1.7).
          const envelope = JSON.parse(envelopeJsonText("develop-active"));
          const services = [
            ...envelope.services,
            {
              hostname: "kanbanstage",
              typeVersion: "nodejs@22",
              runtimeClass: "dynamic",
              status: "ACTIVE",
              bootstrapped: true,
              version: {
                id: "REC0000000000000000032",
                commit: "0123456789abcdef0123456789abcdef01234567",
                at: "2026-01-01T00:00:00Z",
              },
            },
          ];
          yield* lifecycle.ingest(
            claudeEvent({
              toolName: "mcp__zerops__zerops_deploy",
              text: JSON.stringify({
                service: "kanbandev",
                status: "ok",
                envelope: { ...envelope, services },
              }),
            }),
          );
          const state = yield* latestOf(lifecycle, THREAD);
          expect(state.envelope?.phase, "under a JSON envelope key").toBe("develop-active");
          expect(state.recentTools.at(-1)?.toolName).toBe("zerops_deploy");
          expect((yield* copiesOf(lifecycle)).services, "its services as zcp sent them").toEqual(
            services,
          );
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(claudeEvent({}));
          yield* lifecycle.ingest(
            claudeEvent({ text: `text\n\n\`\`\`${ZEROPS_ENVELOPE_FENCE}\nnot json\n\`\`\`\n` }),
          );
          expect((yield* latestOf(lifecycle, THREAD)).envelope?.phase, "a corrupt one").toBe(
            "develop-active",
          );
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | index < 0 → index <= 0
it.effect(
  "CD52: A started zerops tool shows in progress and its completion updates that same entry in place, and a tool that is not a zerops tool is not recorded",
  () =>
    Effect.gen(function* () {
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(
            claudeEvent({
              toolName: "mcp__zerops__zerops_deploy",
              type: "item.started",
              itemId: "toolu_deploy",
            }),
          );
          expect((yield* latestOf(lifecycle, THREAD)).recentTools).toEqual([
            expect.objectContaining({ toolName: "zerops_deploy", status: "inProgress" }),
          ]);
          yield* lifecycle.ingest(
            claudeEvent({
              toolName: "mcp__zerops__zerops_deploy",
              text: '{"status":"ok"}',
              itemId: "toolu_deploy",
            }),
          );
          expect((yield* latestOf(lifecycle, THREAD)).recentTools).toEqual([
            expect.objectContaining({ toolName: "zerops_deploy", status: "completed" }),
          ]);
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(claudeEvent({ toolName: "mcp__t3-code__browser_open" }));
          const state = yield* latestOf(lifecycle, THREAD);
          expect(state.recentTools).toEqual([]);
          expect(state.envelope).toBeUndefined();
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | return service.devServers !== undefined || devServers === undefined → return devServers === undefined
it.effect(
  "CD53: A service's last read dev servers stay on the Mate through an envelope that did not read them, and a newer read replaces the whole list",
  () =>
    withLifecycle((lifecycle) =>
      Effect.gen(function* () {
        const devServerRead = (devServers: ReadonlyArray<Record<string, unknown>> | undefined) =>
          claudeEvent({
            toolName: "mcp__zerops__zerops_dev_server",
            text: JSON.stringify({
              hostname: "kanbandev",
              envelope: {
                ...JSON.parse(envelopeJsonText("develop-active")),
                services: [
                  {
                    hostname: "kanbandev",
                    typeVersion: "nodejs@22",
                    runtimeClass: "dynamic",
                    status: "ACTIVE",
                    bootstrapped: true,
                    ...(devServers === undefined ? {} : { devServers }),
                  },
                ],
              },
            }),
          });
        const servers = Effect.map(copiesOf(lifecycle), (state) =>
          state.services?.[0]?.devServers?.map((server) => [
            server.name,
            server.status,
            server.readAt,
          ]),
        );
        yield* lifecycle.ingest(
          devServerRead([
            { name: "web", port: 3000, status: "running", readAt: "2026-10-14T21:04:00Z" },
            { name: "worker", status: "crashed", readAt: "2026-10-14T21:04:00Z" },
          ]),
        );
        yield* lifecycle.ingest(devServerRead(undefined));
        expect(yield* servers, "an envelope that did not read keeps the last read").toEqual([
          ["web", "running", "2026-10-14T21:04:00Z"],
          ["worker", "crashed", "2026-10-14T21:04:00Z"],
        ]);
        yield* lifecycle.ingest(
          devServerRead([
            { name: "web", port: 3000, status: "stopped", readAt: "2026-10-14T21:09:00Z" },
          ]),
        );
        expect(yield* servers, "a newer read replaces the whole list").toEqual([
          ["web", "stopped", "2026-10-14T21:09:00Z"],
        ]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const threadId = ThreadId.make(owner ?? event.threadId); → const threadId = ThreadId.make(event.threadId);
it.effect("CD54: A provider session's zerops tools are read on the conversation that owns it", () =>
  withLifecycle((lifecycle) =>
    Effect.gen(function* () {
      yield* lifecycle.ingest(
        claudeEvent({ threadId: providerThreadOf(ConversationId.make(THREAD)) }),
      );
      const state = yield* latestOf(lifecycle, THREAD);
      expect(state.envelope?.project.id).toBe("proj-1");
      expect(state.recentTools.map((tool) => tool.toolName)).toEqual(["zerops_workflow"]);
    }),
  ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const previous = yield* load(threadId); → const previous = yield* loadOrEmpty(threadId);
it.effect(
  "CD55: A conversation's Zerops state and the Mate's leases' last activity and unsaved work are read back after a restart, and a call folded while its stored row cannot be read never writes an empty state over that row",
  () =>
    Effect.gen(function* () {
      yield* Effect.scoped(
        Effect.gen(function* () {
          const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
          yield* Effect.scoped(
            Effect.gen(function* () {
              const lifecycle = yield* ZeropsLifecycle.make({
                toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
                repository,
              });
              yield* lifecycle.ingest(claudeEvent({}));
            }),
          );
          const restarted = yield* ZeropsLifecycle.make({
            toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
            repository,
          });
          expect((yield* latestOf(restarted, THREAD)).envelope?.phase).toBe("develop-active");
        }),
      ).pipe(Effect.provide(persistence));

      yield* Effect.scoped(
        Effect.gen(function* () {
          const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
          const first = read("2026-10-23T20:04:00Z", "2026-10-23T19:12:40Z");
          yield* Effect.scoped(
            Effect.gen(function* () {
              const lifecycle = yield* ZeropsLifecycle.make({
                toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
                repository,
                threadOwner: conversationOfThread,
              });
              yield* lifecycle.ingest(
                leaseStatus([{ ...lease("webpool-3"), acquiredAt, activity: first, unsaved }]),
              );
            }),
          );
          const restarted = yield* ZeropsLifecycle.make({
            toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
            repository,
            threadOwner: conversationOfThread,
          });
          expect((yield* copiesOf(restarted)).leases?.[0]).toMatchObject({
            activity: first,
            unsaved,
          });
        }),
      ).pipe(Effect.provide(persistence));

      yield* Effect.scoped(
        Effect.gen(function* () {
          const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
          yield* Effect.scoped(
            Effect.gen(function* () {
              const first = yield* ZeropsLifecycle.make({
                toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
                repository,
              });
              yield* first.ingest(claudeEvent({}));
            }),
          );
          const readsFail = yield* Ref.make(true);
          const lifecycle = yield* ZeropsLifecycle.make({
            toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
            repository: {
              ...repository,
              getByThreadId: (threadId) =>
                Effect.flatMap(Ref.get(readsFail), (fail) =>
                  fail
                    ? Effect.fail(
                        new PersistenceSqlError({ operation: "getByThreadId", cause: "busy" }),
                      )
                    : repository.getByThreadId(threadId),
                ),
            },
          });
          // A result with no envelope, folded while the row cannot be read.
          yield* lifecycle.ingest(
            claudeEvent({ toolName: "mcp__zerops__zerops_deploy", text: '{"status":"ok"}' }),
          );
          yield* Ref.set(readsFail, false);
          const row = yield* repository.getByThreadId(THREAD);
          expect(Option.map(row, (stored) => stored.envelope !== null)).toEqual(Option.some(true));
          expect((yield* latestOf(lifecycle, THREAD)).envelope?.phase).toBe("develop-active");
        }),
      ).pipe(Effect.provide(persistence));
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | if (envelope?.leases !== undefined) { → if (envelope?.leases !== undefined && threadId === event.threadId) {
it.effect(
  "CD56: The Mate shows zcp's leases as the latest call read them, whichever conversation made it; a call that did not read them keeps the last read, and an empty read is none",
  () =>
    Effect.gen(function* () {
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          yield* lifecycle.ingest(statusReading([lease("webpool-3")]));
          yield* lifecycle.ingest(statusReading(undefined));
          const kept = (yield* copiesOf(lifecycle)).leases;
          expect(kept?.map((one) => one.alias)).toEqual(["webpool-3"]);
          yield* lifecycle.ingest(statusReading([]));
          expect((yield* copiesOf(lifecycle)).leases, "an empty read is none").toEqual([]);
        }),
      );

      const member = (alias: string, options: { acquiredAt: string; branch?: string }) => {
        const [pool = alias, number = "1"] = alias.split("-");
        return {
          alias,
          pool,
          branch: options.branch ?? "feat-x",
          containerHostname: `node-id-${number}.runtime.${pool}.zerops`,
          state: "held",
          unverified: false,
          acquiredAt: options.acquiredAt,
        };
      };
      const leasesOf = (lifecycle: ZeropsLifecycle.ZeropsLifecycle["Service"], _name: string) =>
        Effect.map(copiesOf(lifecycle), (state) => state.leases);
      const branchOf = (
        leases:
          | ReadonlyArray<{ readonly alias: string; readonly branch?: string | undefined }>
          | undefined,
      ) => leases?.find(({ alias }) => alias === "apipool-4")?.branch;
      yield* withConversations((lifecycle) =>
        Effect.scoped(
          Effect.gen(function* () {
            const webpool = member("webpool-3", { acquiredAt: "2026-10-23T12:00:00Z" });
            const apipool = member("apipool-4", { acquiredAt: "2026-10-23T12:00:00Z" });
            yield* lifecycle.ingest(
              leaseCall({
                input: { action: "acquire", pools: ["webpool", "apipool"], branch: "feat-x" },
                leases: [webpool, apipool],
                envelope: [webpool, apipool],
                threadId: sessionOf("ada"),
              }),
            );
            expect(branchOf(yield* leasesOf(lifecycle, "ada"))).toBe("feat-x");
            const watching = yield* lifecycle.subscribeCopies;
            const heard = yield* Stream.runHead(watching.changes).pipe(Effect.forkChild);

            // apipool-4 was released unseen and another branch took it; bob's call read so.
            const taken = member("apipool-4", {
              acquiredAt: "2026-10-23T14:00:00Z",
              branch: "feat-y",
            });
            yield* lifecycle.ingest({
              ...statusReading([webpool, taken]),
              threadId: sessionOf("bob"),
            });
            expect(branchOf(yield* leasesOf(lifecycle, "ada"))).toBe("feat-y");
            const published = yield* Fiber.join(heard);
            expect(
              branchOf(Option.getOrUndefined(published)?.leases),
              "a conversation watching hears it",
            ).toBe("feat-y");
          }),
        ),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const unsaved = newer ? lease.unsaved : (lease.unsaved ?? last.unsaved); → const unsaved = lease.unsaved ?? last.unsaved;
it.effect(
  "CD57: A held lease keeps its dev servers, last activity and unsaved work through calls that did not read them, a status that could not read its checkout clears nothing, and a newer read of its checkout replaces activity and unsaved work together",
  () =>
    Effect.gen(function* () {
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          const preview = [
            {
              name: "webpool-3",
              port: 3000,
              url: "https://webpool-3003.zerops.app",
              status: "running",
              readAt: "2026-10-23T12:00:00Z",
            },
          ];
          const devServersOf = Effect.map(copiesOf(lifecycle), (state) =>
            state.leases?.find((one) => one.alias === "webpool-3"),
          );
          yield* lifecycle.ingest(
            statusReading([{ ...lease("webpool-3"), devServers: preview }, lease("webpool-4")]),
          );
          expect((yield* devServersOf)?.devServers).toEqual(preview);
          yield* lifecycle.ingest(statusReading([lease("webpool-3"), lease("webpool-4")]));
          expect((yield* devServersOf)?.devServers, "a read that did not ask keeps them").toEqual(
            preview,
          );
          yield* lifecycle.ingest(statusReading(undefined));
          expect((yield* devServersOf)?.devServers).toEqual(preview);
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          const first = read("2026-10-23T20:04:00Z", "2026-10-23T19:12:40Z");
          const leaseOf = Effect.map(copiesOf(lifecycle), (state) =>
            state.leases?.find((one) => one.alias === "webpool-3"),
          );
          yield* lifecycle.ingest(
            leaseStatus([{ ...lease("webpool-3"), acquiredAt, activity: first, unsaved }]),
          );
          expect(yield* leaseOf).toMatchObject({ activity: first, unsaved });
          yield* lifecycle.ingest(statusReading([{ ...lease("webpool-3"), acquiredAt }]));
          expect(yield* leaseOf, "a call that did not read the checkout keeps them").toMatchObject({
            activity: first,
            unsaved,
          });
          yield* lifecycle.ingest(statusReading(undefined));
          expect(yield* leaseOf).toMatchObject({ activity: first, unsaved });
          yield* lifecycle.ingest(
            leaseStatus([
              {
                ...lease("webpool-3"),
                acquiredAt,
                unverified: true,
                activity: { acquiredAt, note: "not read: the pool's orchestrator did not answer" },
              },
            ]),
          );
          expect(
            yield* leaseOf,
            "a status that could not read the checkout clears nothing it read before",
          ).toMatchObject({ activity: first, unsaved });
          const second = read("2026-10-24T09:00:00Z", "2026-10-24T08:30:00Z");
          yield* lifecycle.ingest(
            leaseStatus([{ ...lease("webpool-3"), acquiredAt, activity: second }]),
          );
          const leaseRead = yield* leaseOf;
          expect(leaseRead?.activity, "a newer read of the checkout replaces the last").toEqual(
            second,
          );
          expect(
            leaseRead,
            "unsaved work the newer read could not read is not known, never the older read's",
          ).not.toHaveProperty("unsaved");
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | return stampMs(last.devServersReadAt) > stampMs(lease.devServersReadAt) → return stampMs(last.devServersReadAt) < stampMs(lease.devServersReadAt)
it.effect(
  "CD58: A lease shows the dev-server read zcp stamped latest, whichever call carried it last, and a read with no stamp is older than one with a stamp",
  () =>
    withLifecycle((lifecycle) =>
      Effect.gen(function* () {
        const held = { ...lease("webpool-3"), acquiredAt: "2026-10-27T08:00:00Z" };
        const readOf = (url: string, devServersReadAt?: string) => ({
          ...held,
          devServers: [
            { name: "web", port: 3000, url, status: "running", readAt: "2026-10-27T08:30:00Z" },
          ],
          ...(devServersReadAt === undefined ? {} : { devServersReadAt }),
        });
        const shown = Effect.map(copiesOf(lifecycle), (state) =>
          state.leases?.find((one) => one.alias === "webpool-3")?.devServers?.map((one) => one.url),
        );
        yield* lifecycle.ingest(statusReading([readOf("https://b.app", "2026-10-27T10:00:00Z")]));
        yield* lifecycle.ingest(statusReading([readOf("https://a.app", "2026-10-27T09:00:00Z")]));
        expect(yield* shown, "an older read a later call carries").toEqual(["https://b.app"]);
        yield* lifecycle.ingest(statusReading([readOf("https://c.app")]));
        expect(yield* shown, "a read with no stamp is older than one with it").toEqual([
          "https://b.app",
        ]);
        yield* lifecycle.ingest(statusReading([readOf("https://d.app", "2026-10-27T11:00:00Z")]));
        expect(yield* shown, "a newer read replaces it").toEqual(["https://d.app"]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | if (lease.acquiredAt !== last.acquiredAt) return lease; → if (lease.alias !== last.alias) return lease;
it.effect(
  "CD59: A lease that ended, left zcp's leases or was acquired again at another time starts unread: no dev servers, activity or unsaved work from before",
  () =>
    Effect.gen(function* () {
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          const first = read("2026-10-23T20:04:00Z", "2026-10-23T19:12:40Z");
          const leaseOf = Effect.map(copiesOf(lifecycle), (state) =>
            state.leases?.find((one) => one.alias === "webpool-3"),
          );
          const devServers = [
            { name: "webpool-3", port: 3000, status: "running", readAt: "2026-10-23T20:04:00Z" },
          ];
          const readLease = {
            ...lease("webpool-3"),
            acquiredAt,
            activity: first,
            unsaved,
            devServers,
          };
          yield* lifecycle.ingest(leaseStatus([readLease]));
          expect(yield* leaseOf).toMatchObject({ activity: first, unsaved });
          yield* lifecycle.ingest(
            statusReading([{ ...lease("webpool-3", "released"), acquiredAt }]),
          );
          expect(yield* leaseOf).not.toHaveProperty("activity");
          expect(yield* leaseOf).not.toHaveProperty("unsaved");

          yield* lifecycle.ingest(leaseStatus([readLease]));
          yield* lifecycle.ingest(statusReading([]));
          yield* lifecycle.ingest(statusReading([{ ...lease("webpool-3"), acquiredAt }]));
          expect(yield* leaseOf, "gone from the read, then held again").not.toHaveProperty(
            "activity",
          );

          yield* lifecycle.ingest(leaseStatus([readLease]));
          yield* lifecycle.ingest(
            statusReading([{ ...lease("webpool-3"), acquiredAt: "2026-10-24T07:00:00Z" }]),
          );
          expect(
            yield* leaseOf,
            "the same alias acquired at another time is another lease",
          ).not.toHaveProperty("activity");
          expect(yield* leaseOf).not.toHaveProperty("unsaved");
          expect(yield* leaseOf, "nor the dev servers read on the lease before").not.toHaveProperty(
            "devServers",
          );
        }),
      );
      yield* withLifecycle((lifecycle) =>
        Effect.gen(function* () {
          const preview = [
            {
              name: "webpool-3",
              port: 3000,
              url: "https://webpool-3003.zerops.app",
              status: "running",
              readAt: "2026-10-23T12:00:00Z",
            },
          ];
          const devServersOf = Effect.map(copiesOf(lifecycle), (state) =>
            state.leases?.find((one) => one.alias === "webpool-3"),
          );
          yield* lifecycle.ingest(
            statusReading([{ ...lease("webpool-3"), devServers: preview }, lease("webpool-4")]),
          );
          expect((yield* devServersOf)?.devServers).toEqual(preview);
          yield* lifecycle.ingest(statusReading([lease("webpool-3", "released")]));
          expect(yield* devServersOf).not.toHaveProperty("devServers");
          yield* lifecycle.ingest(statusReading([]));
          yield* lifecycle.ingest(statusReading([lease("webpool-3")]));
          expect(yield* devServersOf, "a lease held again starts unread").not.toHaveProperty(
            "devServers",
          );
        }),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | ? `lease:${source}:bind:${change.lease.alias}` → ? `lease:${source}:bind`
it.effect(
  "CD60: A binding is recorded under a key of its call and its lease, so the same call read twice gives one key, and another call, or another lease the same call binds the conversation to, another",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
        const recorded: Array<{ readonly change: LeaseChange; readonly key: string }> = [];
        const lifecycle = yield* ZeropsLifecycle.make({
          toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
          repository,
          threadOwner: conversationOfThread,
          // The conversation holds webpool-3 of feat-x.
          leaseBindings: Effect.succeed({
            bindings: [
              {
                conversation: CONVERSATION as string as ThreadId,
                alias: "webpool-3",
                taskId: null,
                taskTitle: null,
                archived: false,
                branch: "feat-x",
                repo: undefined,
                acquiredAt: undefined,
              },
            ],
            complete: true,
          }),
          recordLease: (_conversation, change, key) =>
            Effect.sync(() => {
              recorded.push({ change, key });
            }),
        });
        const event = acquire("webpool-3", [lease("webpool-3")]);
        yield* lifecycle.ingest(event);
        yield* lifecycle.ingest(event);
        yield* lifecycle.ingest(acquire("webpool-4", [lease("webpool-3"), lease("webpool-4")]));
        // One call ends webpool-3, which rebinds the conversation to webpool-5 of its branch, and
        // acquires webpool-6 for another: two bindings of one conversation in one call.
        yield* lifecycle.ingest(
          acquire(
            "webpool-6",
            [lease("webpool-3", "lost"), lease("webpool-5"), lease("webpool-6", "held", "feat-y")],
            "feat-y",
          ),
        );
        expect(recorded.map(({ change }) => change)).toContainEqual({
          _tag: "BindLease",
          lease: { alias: "webpool-3", pool: "webpool", branch: "feat-x" },
        });
        const keys = recorded
          .filter(({ change }) => change._tag === "BindLease")
          .map(({ key }) => key);
        expect(keys).toHaveLength(5);
        expect(keys[1], "the same call read twice gives one key").toBe(keys[0]);
        expect(keys[2], "another call another").not.toBe(keys[0]);
        expect(keys[4], "another lease of the same call another").not.toBe(keys[3]);
      }),
    ).pipe(Effect.provide(persistence)),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | yield* noteLeases(envelope.leases.map((lease) => lease.alias)); → yield* Effect.void;
it.effect(
  "CD61: Every read of zcp's leases tells the repository source which mounts are leases, and a restart tells it the last stored read before any call",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
        const noted = yield* Ref.make<ReadonlyArray<string> | undefined>(undefined);
        const start = ZeropsLifecycle.make({
          toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
          repository,
          threadOwner: conversationOfThread,
          noteLeases: (aliases) => Ref.set(noted, aliases),
        });
        const lifecycle = yield* start;
        expect(yield* Ref.get(noted), "nothing stored, nothing told").toBeUndefined();
        yield* lifecycle.ingest(statusReading([lease("webpool-3"), lease("webpool-4", "lost")]));
        expect(yield* Ref.get(noted)).toEqual(["webpool-3", "webpool-4"]);

        // A restart: the roster starts empty, and the last stored read is told again.
        yield* Ref.set(noted, undefined);
        yield* start;
        expect(yield* Ref.get(noted)).toEqual(["webpool-3", "webpool-4"]);
      }),
    ).pipe(Effect.provide(persistence)),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | ...(facts.acquired ?? []).map(({ alias }) => alias), → ...[],
it.effect(
  "CD62: A lease released, acquired again or read lost has its checkout told changed each time, once its bindings moved, and a read that says nothing new tells nothing",
  () =>
    withConversations((lifecycle, checkouts) =>
      Effect.gen(function* () {
        yield* lifecycle.ingest(acquireBy(sessionOf("ada"), "webpool-3", [lease("webpool-3")]));
        yield* lifecycle.ingest(release("webpool-3", sessionOf("ada"), []));
        yield* lifecycle.ingest(acquireBy(sessionOf("bob"), "webpool-3", [lease("webpool-3")]));
        expect(yield* checkouts()).toEqual([
          { alias: "webpool-3", bound: { ada: ["webpool-3"] } },
          { alias: "webpool-3", bound: {} },
          { alias: "webpool-3", bound: { bob: ["webpool-3"] } },
        ]);
        const first = (yield* checkouts()).length;
        yield* lifecycle.ingest(statusReading([lease("webpool-3")]));
        expect((yield* checkouts()).length, "a read that says nothing new tells nothing").toBe(
          first,
        );
        yield* lifecycle.ingest(statusReading([lease("webpool-3", "lost")]));
        expect((yield* checkouts()).slice(first)).toEqual([{ alias: "webpool-3", bound: {} }]);
      }),
    ),
);

const fileLease = {
  alias: "webpool-3",
  pool: "webpool",
  containerHostname: "node-id-3.runtime.webpool.zerops",
  branch: "feat-x",
  acquiredAt: "2026-10-23T18:00:00Z",
};

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | if (status.leases !== null) { → if (status.leases !== null && status.devServices !== null) {
it.effect(
  "CD75: A lease released in zcp's status file disappears from every conversation's Mate feed and unbinds its checkout without a tool call",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const writes = yield* Queue.unbounded<unknown>();
        yield* withConversations(
          (lifecycle, checkouts) =>
            Effect.scoped(
              Effect.gen(function* () {
                yield* lifecycle.ingest(
                  acquireBy(sessionOf("ada"), fileLease.alias, [{ ...fileLease, state: "held" }]),
                );
                const secondLease = {
                  ...fileLease,
                  alias: "apipool-4",
                  pool: "apipool",
                  containerHostname: "node-id-4.runtime.apipool.zerops",
                };
                yield* lifecycle.ingestCopies({
                  leases: [fileLease, secondLease],
                  devServices: null,
                });
                const ada = yield* lifecycle.subscribeCopies;
                const bob = yield* lifecycle.subscribeCopies;
                expect(ada.latest.leases?.map((lease) => lease.alias)).toEqual([
                  fileLease.alias,
                  secondLease.alias,
                ]);
                expect(bob.latest.leases?.map((lease) => lease.alias)).toEqual([
                  fileLease.alias,
                  secondLease.alias,
                ]);
                const heardAda = yield* Stream.runHead(ada.changes).pipe(Effect.forkChild);
                const heardBob = yield* Stream.runHead(bob.changes).pipe(Effect.forkChild);
                yield* Queue.offer(writes, {
                  version: 1,
                  copies: { leases: [], devServices: null },
                });
                expect(Option.getOrUndefined(yield* Fiber.join(heardAda))?.leases).toEqual([]);
                expect(Option.getOrUndefined(yield* Fiber.join(heardBob))?.leases).toEqual([]);
                // The feed publishes before binding effects; the next ingest waits for both.
                yield* lifecycle.ingest(claudeEvent({ toolName: "mcp__t3-code__browser_open" }));
                expect((yield* checkouts()).at(-1)).toEqual({ alias: fileLease.alias, bound: {} });
                // An older envelope cannot resurrect a lease absent from the status file.
                yield* lifecycle.ingest(statusReading([{ ...fileLease, state: "held" }]));
                expect((yield* copiesOf(lifecycle)).leases).toEqual([]);
              }),
            ),
          Stream.map(Stream.fromQueue(writes), (raw) => parseZcpStatus(raw)?.copies),
        );
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const currentCopies: Effect.Effect<ZeropsMateCopies> = Ref.get(shared); → const currentCopies: Effect.Effect<ZeropsMateCopies> = Effect.map(Ref.get(shared), ({ leases: _leases, ...rest }) => rest);
it.effect("CD76: A conversation that never called zcp sees the Mate's leases", () =>
  withLifecycle((lifecycle) =>
    Effect.scoped(
      Effect.gen(function* () {
        yield* lifecycle.ingestCopies({ leases: [fileLease], devServices: null });
        const other = yield* latestOf(lifecycle, "never-called" as ThreadId);
        expect(other.envelope).toBeUndefined();
        const feed = yield* lifecycle.subscribeCopies;
        expect(feed.latest.leases?.map((lease) => lease.alias)).toEqual([fileLease.alias]);
      }),
    ),
  ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | ...(status.devServices === null → ...(true
it.effect(
  "CD77: A classic dev service's branch and dev server appear together on its Mate's copy feed",
  () =>
    withLifecycle((lifecycle) =>
      Effect.gen(function* () {
        const dev = {
          hostname: "webdev",
          branch: "feat-x",
          branchReadAt: "2026-10-23T18:00:00Z",
          devServers: [
            { name: "web", status: "running", port: 3000, readAt: "2026-10-23T18:00:00Z" },
          ],
        };
        yield* lifecycle.ingestCopies({ leases: null, devServices: [dev] });
        expect((yield* copiesOf(lifecycle)).devServices).toEqual([dev]);
      }),
    ),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | ...(start === undefined ? {} : { start }), → start,
it.effect(
  "CD107: When an envelope drops a lease's starting change, the Mate's copy feed still sends the lease with the start field omitted",
  () =>
    withLifecycle((lifecycle) =>
      Effect.scoped(
        Effect.gen(function* () {
          const encode = Schema.encodeExit(Schema.toCodecJson(ZeropsMateCopies));
          const held = { ...fileLease, state: "held" };
          const start = { base: { number: 2, version: 3 }, without: [4] };
          yield* lifecycle.ingestCopies({ leases: [fileLease], devServices: null });
          yield* lifecycle.ingest(statusReading([{ ...held, start }]));
          const before = yield* lifecycle.subscribeCopies;
          expect(encode(before.latest)).toMatchObject({
            _tag: "Success",
            value: { leases: [{ alias: held.alias, start }] },
          });

          yield* lifecycle.ingest(statusReading([held]));
          const after = yield* lifecycle.subscribeCopies;
          expect(encode(after.latest)).toMatchObject({
            _tag: "Success",
            value: { leases: [{ alias: held.alias }] },
          });
          expect(after.latest.leases?.[0]).not.toHaveProperty("start");
        }),
      ),
    ),
);

/** Before and after the tool answers of these tests, whose clock stands at its start. */
const EARLIER = "1969-12-31T23:59:59.5Z";
const LATER = "1970-01-01T00:00:00.5Z";

/** The Mate's one copy after zcp's status file said each word in turn, with no tool call between. */
const toldInTurn = (...words: ReadonlyArray<{ state: string; stateAt?: string }>) =>
  withLifecycle((lifecycle) =>
    Effect.gen(function* () {
      yield* lifecycle.ingestCopies({ leases: [fileLease], devServices: null });
      const servers = [
        {
          name: "web",
          port: 3000,
          status: "running",
          url: "https://web-3000.example.app",
          readAt: "2026-10-23T18:01:00Z",
        },
      ];
      yield* lifecycle.ingest(
        statusReading([{ ...fileLease, state: "held", unverified: true, devServers: servers }]),
      );
      const seen = [];
      for (const word of words) {
        const status = parseZcpStatus({
          version: 1,
          copies: {
            leases: [{ ...fileLease, stateAt: LATER, ...word }],
            devServices: null,
          },
        });
        yield* lifecycle.ingestCopies(status?.copies);
        const [copy] = (yield* copiesOf(lifecycle)).leases ?? [];
        seen.push({
          state: copy?.state,
          unverified: copy?.unverified,
          url: copy?.devServers?.[0]?.url,
        });
      }
      return seen;
    }),
  );

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const word = leaseStateOf({ state, stateAt }, last); → const word = leaseStateOf(undefined, last);
it.effect(
  "CD-COPYWOKEN: A parked copy that zcp's file says runs is held again with its address, with no tool call, and one zcp could not reach meanwhile keeps what was known; breaks: a Draft woken by its press shows no address until its Mate's next tool call",
  () =>
    Effect.gen(function* () {
      const url = "https://web-3000.example.app";
      expect(
        yield* toldInTurn(
          ...["parked", "unknown", "running", "unknown"].map((state) => ({ state })),
        ),
      ).toEqual([
        { state: "parked", unverified: undefined, url },
        { state: "parked", unverified: undefined, url },
        { state: "held", unverified: undefined, url },
        { state: "held", unverified: undefined, url },
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const word = leaseStateOf({ state, stateAt }, last); → const word = leaseStateOf(state === "parked" ? undefined : { state, stateAt }, last);
it.effect(
  "CD-COPYPARKED: A held copy the file says is parked is parked; breaks: a Draft asleep offers an address that answers nothing",
  () =>
    Effect.gen(function* () {
      const told = yield* toldInTurn({ state: "running" }, { state: "parked" });
      expect(told.map(({ state }) => state)).toEqual(["held", "parked"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const word = leaseStateOf({ state, stateAt }, last); → const word = leaseStateOf({ state, stateAt: "2999-01-01T00:00:00Z" }, last);
it.effect(
  "CD-COPYOLDWORD: An older running word does not clear a newer unverified answer, and a later one does; breaks: a rewrite of zcp's file opens the address of a copy its pool did not confirm",
  () =>
    Effect.gen(function* () {
      const told = yield* toldInTurn(
        { state: "running", stateAt: EARLIER },
        { state: "running", stateAt: LATER },
      );
      expect(told.map(({ state, unverified }) => [state, unverified])).toEqual([
        ["held", true],
        ["held", undefined],
      ]);
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | fileStates.has(lease.alias) || !isZeropsLeaseHeld(state) → !isZeropsLeaseHeld(state)
it.effect(
  "CD-COPYLATE: A parked answer delivered after a wake leaves the copy held: a tool result adds what it read, whether the pool confirmed the copy among it, and a state only where zcp's file names none; breaks: a tool that finished before a wake hides the Draft address again",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const repository = yield* ZeropsThreadLifecycle.ZeropsThreadLifecycleRepository;
        const open = ZeropsLifecycle.make({
          toolEvents: Stream.empty as Stream.Stream<SpiEvent>,
          repository,
          threadOwner: conversationOfThread,
        });
        yield* Effect.scoped(
          Effect.gen(function* () {
            const first = yield* open;
            yield* first.ingestCopies({
              leases: [{ ...fileLease, state: "running" }],
              devServices: null,
            });
          }),
        );
        const lifecycle = yield* open;
        const afterTool = function* (
          state: string | undefined,
          previous: string,
          unverified?: boolean,
        ) {
          yield* lifecycle.ingestCopies({ leases: [{ ...fileLease, state }], devServices: null });
          yield* lifecycle.ingest(
            statusReading([{ ...fileLease, state: previous, unverified, part: "web" }]),
          );
          const [copy] = (yield* copiesOf(lifecycle)).leases ?? [];
          return [copy?.state, copy?.unverified, copy?.part];
        };
        expect(yield* afterTool("unknown", "unmounted")).toEqual(["held", undefined, "web"]);
        expect(yield* afterTool("parked", "held")).toEqual(["parked", undefined, "web"]);
        expect(yield* afterTool("running", "parked")).toEqual(["held", undefined, "web"]);
        expect(yield* afterTool("running", "parked", true)).toEqual(["held", true, "web"]);
        expect(yield* afterTool("running", "held", false)).toEqual(["held", undefined, "web"]);
        expect(yield* afterTool(undefined, "unmounted", true)).toEqual(["unmounted", true, "web"]);
        expect(yield* afterTool(undefined, "held")).toEqual(["held", undefined, "web"]);
      }),
    ).pipe(Effect.provide(persistence)),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | yield* applyCopies(yield* options.readCopies); → yield* Effect.void;
it.effect(
  "CD78: A tool result reads the current copy file before binding, so a late acquire cannot bind a released lease",
  () =>
    Effect.gen(function* () {
      const file = yield* Ref.make<ZeropsCopyStatus>({ leases: [], devServices: null });
      yield* withConversations(
        (lifecycle, checkouts) =>
          Effect.gen(function* () {
            yield* lifecycle.ingestCopies(yield* Ref.get(file));
            yield* Ref.set(file, { leases: [fileLease], devServices: null });
            const result = leaseCall({
              threadId: sessionOf("ada"),
              input: { action: "acquire", pool: "webpool", branch: "feat-x" },
              leases: [{ ...fileLease, state: "held" }],
              envelope: [{ ...fileLease, state: "held" }],
            });
            yield* lifecycle.ingest(result);
            expect((yield* checkouts()).at(-1)).toEqual({
              alias: fileLease.alias,
              bound: { ada: [fileLease.alias] },
            });
            yield* Ref.set(file, { leases: [], devServices: null });
            yield* lifecycle.ingestCopies(yield* Ref.get(file));
            const afterRelease = yield* checkouts();
            expect(afterRelease.at(-1)).toEqual({ alias: fileLease.alias, bound: {} });
            yield* lifecycle.ingest(result);
            expect(yield* checkouts()).toEqual(afterRelease);
          }),
        undefined,
        Ref.get(file),
      );
    }),
);

// witness: apps/server/src/zerops/ZeropsLifecycle.ts | const stillReused = reused.filter(isStillHeld); → const stillReused = reused;
it.effect(
  "CD-REUSEDLATE: A reused answer that arrives after its copy was released, or after the alias was acquired again, binds nothing; breaks: a chat shows a copy another one works in, and its archive gives that copy back",
  () =>
    Effect.gen(function* () {
      const file = yield* Ref.make<ZeropsCopyStatus>({ leases: [], devServices: null });
      yield* withConversations(
        (lifecycle, checkouts) =>
          Effect.gen(function* () {
            const boundTo = function* (leases: ZeropsCopyStatus["leases"]) {
              yield* Ref.set(file, { leases, devServices: null });
              yield* lifecycle.ingest(
                leaseCall({
                  threadId: sessionOf("ada"),
                  input: { action: "acquire", pool: "webpool", branch: "feat-x" },
                  leases: [{ ...fileLease, state: "held", reused: true }],
                  envelope: [{ ...fileLease, state: "held" }],
                }),
              );
              // The release of a lease nobody has tells who is bound to what now.
              yield* lifecycle.ingest(release("webpool-9", sessionOf("bob"), []));
              return (yield* checkouts()).at(-1)?.bound;
            };
            expect(yield* boundTo([]), "released").toEqual({});
            expect(
              yield* boundTo([{ ...fileLease, acquiredAt: "2026-10-23T19:00:00Z" }]),
              "acquired again",
            ).toEqual({});
            expect(yield* boundTo([fileLease])).toEqual({ ada: [fileLease.alias] });
          }),
        undefined,
        Ref.get(file),
      );
    }),
);
