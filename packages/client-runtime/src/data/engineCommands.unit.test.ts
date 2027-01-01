import {
  ProjectId,
  ProviderInstanceId,
  RunId,
  ThreadId,
  type EngineCallResult,
  type EngineReceiptResult,
  type EngineSettleResult,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { AtomRegistry } from "effect/reactivity";

import { EnvironmentSupervisor } from "../connection/supervisor.ts";
import {
  engineAnswerMirrorAsk,
  engineAnswerOriginAsk,
  engineRefusalCode,
  engineInterruptTurn,
  engineRespondToUserInput,
  engineStartTurn,
  engineStopWork,
  engineWithdrawMessage,
  engineUpdateMetadata,
  viaEngine,
} from "./engineCommands.ts";
import { mateEngineHostAtom, type MateEngineHost } from "./engineHost.ts";
import { makeMateEngineOperations, type EngineCommand } from "./operations/executors/mateEngine.ts";
import { makeAccountStore } from "./store.ts";
import {
  engineConversationId,
  engineConversationScopes,
  engineFactId,
} from "./families/mateEngine.ts";
import { engineHeader, engineRun } from "./__fixtures__/mateEngine.ts";
import { vaultChangesSince, vaultNote } from "./projections/vaultChanges.ts";
import type { VaultView } from "./projections/vaultModel.ts";

const ENV = "env-ada";
const turn = (attachments: ReadonlyArray<unknown> = []) =>
  ({
    threadId: "thread-ada",
    message: { messageId: "message-7", role: "user", text: "And the worker", attachments },
    runtimeMode: "full-access",
    interactionMode: "default",
  }) as unknown as Parameters<typeof engineStartTurn>[1];

const ACCEPTED = { _tag: "Accepted", seq: 16, itemId: "x" } as EngineCallResult;

function rig(
  mateEngine: number | undefined,
  /** How the Mate's engine answers each command: accepted unless said otherwise. */
  answer: (command: EngineCommand) => EngineCallResult = () => ACCEPTED,
  /** What it has answered so far, by command id. */
  answered: Readonly<Record<string, EngineCallResult>> = {},
  /** What the Mate's engine can do beyond its protocol. */
  can: { readonly sendInto?: true } = {},
  /** Its stored end of a message by id and the words asked with; without it the Mate cannot say. */
  settle?: (commandId: string, messageKey: string | undefined) => EngineSettleResult,
) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const calls: EngineCommand[] = [];
  const operations = makeMateEngineOperations({
    store,
    makeId: () => "op-1",
    wire: {
      call: (_environmentId, command) => {
        calls.push(command);
        return Effect.succeed(answer(command));
      },
      receipt: (_environmentId, _conversationId, commandId) =>
        Effect.succeed(
          answered[commandId] === undefined
            ? { _tag: "None" }
            : ({ _tag: "Found", result: answered[commandId] } as EngineReceiptResult),
        ),
      settle: (_environmentId, _conversationId, commandId, messageKey) =>
        Effect.succeed(settle?.(commandId, messageKey) ?? null),
    },
  });
  registry.set(mateEngineHostAtom, { store, operations } as unknown as MateEngineHost);
  const run = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const prepared = yield* SubscriptionRef.make(
        Option.some(mateEngine === undefined ? {} : { mateEngine, ...can }),
      );
      return yield* effect.pipe(
        Effect.provideService(EnvironmentSupervisor, {
          target: { environmentId: ENV },
          prepared,
        } as never),
      );
    });
  /** The conversation the account holds, with these runs (and its header so patched). */
  const runs = (
    held: ReadonlyArray<ReturnType<typeof engineRun>>,
    headerPatch: Parameters<typeof engineHeader>[1] = {},
  ) => {
    const key = { environmentId: ENV, conversationId: "thread-ada" };
    header(headerPatch);
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: Object.values(engineConversationScopes(key)).map((scope) => ({
        scope,
        generation: 0,
      })),
      reset: false,
      rows: held.map((run) => ({
        family: "mateEngineRun" as const,
        id: engineFactId(ENV, run.id),
        value: { ...run, environmentId: ENV },
        revision: {
          kind: "mate-conversation" as const,
          environmentId: ENV,
          epoch: 1,
          seq: run.rev,
        },
      })),
      removals: [],
    });
  };
  /** The conversation the account holds: its agent and model, as the engine's header says. */
  const header = (patch: Parameters<typeof engineHeader>[1] = {}) => {
    const key = { environmentId: ENV, conversationId: "thread-ada" };
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: Object.values(engineConversationScopes(key)).map((scope) => ({
        scope,
        generation: 0,
      })),
      reset: true,
      rows: [
        {
          family: "mateEngineConversation",
          id: engineConversationId(key),
          value: {
            environmentId: ENV,
            header: engineHeader("thread-ada", patch),
            window: { oldestOrdinal: null, earlier: false },
          },
          revision: { kind: "mate-conversation", environmentId: ENV, epoch: 1, seq: 1 },
        },
      ],
      removals: [],
    });
  };
  return { registry, store, operations, calls, run, header, runs };
}

const SESSION = (steer: boolean, active = true, steerAttachments?: boolean) => ({
  activeRunId: active ? RunId.make("thread-ada/r/2") : null,
  latestRunId: RunId.make(active ? "thread-ada/r/2" : "thread-ada/r/1"),
  runStatus: active ? ("running" as const) : ("ready" as const),
  session: {
    driver: "claudeAgent",
    model: "claude-sonnet-4-5",
    steer,
    ...(steerAttachments === undefined ? {} : { steerAttachments }),
  },
});
const working = (state: "running" | "waiting" | "admitted") =>
  engineRun("thread-ada", 2, { state, end: null, endedAt: null } as never);

const picture = {
  type: "image",
  id: "img-1",
  name: "a.png",
  mimeType: "image/png",
  sizeBytes: 3,
} as const;
const file = {
  type: "file",
  id: "file-1",
  name: "spec.pdf",
  mimeType: "application/pdf",
  sizeBytes: 9,
} as const;

/** Claude's options as its model reports them: an effort, a context window, Fast Mode. */
const CLAUDE = {
  optionDescriptors: [
    {
      id: "effort",
      label: "Reasoning",
      type: "select",
      options: [
        { id: "low", label: "Low" },
        { id: "medium", label: "Medium", isDefault: true },
        { id: "high", label: "High" },
        { id: "xhigh", label: "Extra High" },
      ],
    },
    { id: "fastMode", label: "Fast Mode", type: "boolean" },
    {
      id: "contextWindow",
      label: "Context Window",
      type: "select",
      options: [
        { id: "200k", label: "200k" },
        { id: "1m", label: "1M", isDefault: true },
      ],
    },
  ],
} as const;
const DEFAULTS = [
  { id: "effort", value: "medium" },
  { id: "fastMode", value: false },
  { id: "contextWindow", value: "1m" },
];

// witness: packages/client-runtime/src/data/engineCommands.ts | const created = input.bootstrap?.createThread; → const created = input.changed && input.bootstrap?.createThread;
it.effect(
  "ST-SETTINGS: A message carries the person's agent, model and mode, a new conversation's too, and nothing is set before it; breaks: the tab set the agent and mode first, so a tab closed or a send refused after it left them changed with no message",
  () =>
    Effect.gen(function* () {
      const created = rig(1);
      yield* Effect.addFinalizer(() => Effect.sync(() => created.registry.dispose()));
      yield* created.run(
        viaEngine(
          created.registry,
          ENV,
          engineStartTurn(ENV, {
            ...turn(),
            bootstrap: {
              createThread: {
                projectId: ProjectId.make("project-ada"),
                title: "First ask",
                createdAt: "2026-10-09T00:00:00.000Z",
                modelSelection: {
                  instanceId: ProviderInstanceId.make("claude"),
                  model: "sonnet",
                },
                runtimeMode: "approval-required",
                interactionMode: "default",
                branch: null,
                worktreePath: null,
              },
            },
          }),
        ),
      );
      expect(created.calls).toMatchObject([
        {
          kind: "send",
          settings: {
            on: { instanceId: "claude", model: "sonnet" },
            runtimeMode: "approval-required",
          },
        },
      ]);
      const picked = rig(1);
      yield* Effect.addFinalizer(() => Effect.sync(() => picked.registry.dispose()));
      picked.runs([engineRun("thread-ada", 1)], SESSION(false));
      yield* picked.run(
        viaEngine(
          picked.registry,
          ENV,
          engineStartTurn(ENV, {
            ...turn(),
            modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt" },
            changed: {
              modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt" },
            },
          }),
        ),
      );
      expect(picked.calls.map(({ kind }) => kind)).toEqual(["send"]);
      expect(picked.calls[0]).toMatchObject({
        settings: { on: { instanceId: "codex", model: "gpt" } },
      });
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | const changed = input.changed; → const changed = input.changed ?? { modelSelection: input.modelSelection, runtimeMode: input.runtimeMode };
it.effect(
  "ST-SETTINGSPICK: A message that changes nothing (the jump box, a composer send the person did not change) carries no agent, model or mode, whatever it read of them; breaks: a send queued behind the person's Supervised pick named the Full access it had read and the Mate took it as a change, so later commands ran without approval",
  () =>
    Effect.gen(function* () {
      const jump = rig(1);
      yield* Effect.addFinalizer(() => Effect.sync(() => jump.registry.dispose()));
      jump.runs([engineRun("thread-ada", 1)], SESSION(false));
      yield* jump.run(
        viaEngine(
          jump.registry,
          ENV,
          engineStartTurn(ENV, {
            ...turn(),
            runtimeMode: "approval-required",
            modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt" },
          }),
        ),
      );
      expect(jump.calls.map(({ kind }) => kind)).toEqual(["send"]);
      expect(jump.calls[0]).not.toHaveProperty("settings");
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | const selection = changed.modelSelection; → const selection = changed.modelSelection ?? input.modelSelection;
it.effect(
  "ST-SETTINGSQUEUED: A message carries the field the person changed at submission as given, even one the conversation holds by the time it runs, and none it only read; breaks: a send queued while the agent moved on elsewhere carried its stale agent beside the changed mode, or its change was dropped as equal to the header",
  () =>
    Effect.gen(function* () {
      const queued = rig(1);
      yield* Effect.addFinalizer(() => Effect.sync(() => queued.registry.dispose()));
      queued.runs([engineRun("thread-ada", 1)], SESSION(false));
      for (const runtimeMode of ["approval-required", "full-access"] as const)
        yield* queued.run(
          viaEngine(
            queued.registry,
            ENV,
            engineStartTurn(ENV, {
              ...turn(),
              modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt" },
              changed: { runtimeMode },
            }),
          ),
        );
      expect(queued.calls.map((call) => (call as { settings?: unknown }).settings)).toEqual([
        { runtimeMode: "approval-required" },
        { runtimeMode: "full-access" },
      ]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | runId: steered, → runId: input.threadId,
it.effect("ST61: A message sent while the conversation's run is running steers that run", () =>
  Effect.gen(function* () {
    for (const state of ["running", "waiting"] as const) {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1), working(state)], SESSION(true));
      yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn())));
      expect(r.calls).toEqual([
        {
          kind: "steer",
          conversationId: "thread-ada",
          commandId: "message-7",
          runId: "thread-ada/r/2",
          text: "And the worker",
        },
      ]);
    }
  }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateEngine.ts |           ...(target.forBoard === undefined ? {} : { forBoard: target.forBoard }), →           ...{},
it.effect(
  "ST-BOARD: A message sent to be put on the Board while the run works steers that run with its Board mark; breaks: the steer drops it and the message reads as work to do",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1), working("running")], SESSION(true));
      yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, { ...turn(), forBoard: true })));
      expect(r.calls).toMatchObject([{ kind: "steer", runId: "thread-ada/r/2", forBoard: true }]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateEngine.ts |           ...(target.fromCall === undefined ? {} : { fromCall: target.fromCall }), →           ...{},
it.effect(
  "ST-CALL: A message sent from a voice call says so, whether it steers the run or starts one; breaks: its bubble reads as typed by the person",
  () =>
    Effect.gen(function* () {
      for (const [running, kind] of [
        [true, "steer"],
        [false, "send"],
      ] as const) {
        const r = rig(1);
        r.runs(
          [engineRun("thread-ada", 1), ...(running ? [working("running")] : [])],
          SESSION(running),
        );
        yield* r.run(
          viaEngine(r.registry, ENV, engineStartTurn(ENV, { ...turn(), fromCall: true })),
        );
        expect(r.calls).toMatchObject([{ kind, fromCall: true }]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | engineSteerTarget(readsOfState(host.store.state()), target, attachments.length > 0) → ((row) => row.kind === "known" ? row.value.header.activeRunId : null)(readsOfState(host.store.state()).fact("mateEngineConversation", engineConversationId(target)))
it.effect(
  "ST62: A message sent when no run works, or the run has not started yet, goes as the conversation's next run",
  () =>
    Effect.gen(function* () {
      for (const { runs, steer, active, carries } of [
        {
          runs: [engineRun("thread-ada", 1)],
          steer: false,
          active: false,
          carries: [],
        },
        // The header carries current eligibility, not merely the session's capability.
        { runs: [working("admitted")], steer: false, carries: [] },
        { runs: [working("running")], steer: false, carries: [] },
        // An engine from before steers carried them: the picture never drops from a words-only steer.
        {
          runs: [working("running")],
          steer: true,
          carries: [picture],
        },
        {
          runs: [working("running")],
          steer: true,
          carries: [file],
        },
      ]) {
        const r = rig(1);
        r.runs(runs, SESSION(steer, active));
        yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn(carries))));
        expect(r.calls.map((call) => call.kind)).toEqual(["send"]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | send(engineResendId(input.message.messageId)) → send(input.message.messageId)
it.effect(
  "ST63: A message whose steer the engine refuses because the run ended, or its session can no longer steer, goes as the conversation's next run under its own id",
  () =>
    Effect.gen(function* () {
      for (const reason of ["run-not-running", "steer-unsupported"] as const) {
        const r = rig(1, (command) =>
          command.kind === "steer" ? { _tag: "Rejected", rejection: { reason } } : ACCEPTED,
        );
        r.runs([engineRun("thread-ada", 1), working("running")], SESSION(true));
        const result = yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn())));
        expect(result).toEqual({ sequence: 16 });
        expect(r.calls).toMatchObject([
          { kind: "steer", commandId: "message-7" },
          { kind: "send", text: "And the worker", attachments: [] },
        ]);
        // The engine keeps the steer's refusal under the message's id: the send goes under its own.
        expect(r.calls[1]?.commandId).toBe("message-7#next");
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | if (peer.sendInto === true) return yield* send(input.message.messageId); → if (false) return yield* send(input.message.messageId);
it.effect(
  "E9-ONESEND: To a Mate that decides it, a message goes once under its own id, saying only whether it may go into the work, and a refusal starts no second send; breaks: the run ended before the steer came, and the message went again under another id",
  () =>
    Effect.gen(function* () {
      const taken = { projectId: "p", taskId: "t" };
      for (const [extra, attachments, into] of [
        [{}, [], "auto"],
        [{}, [picture], "auto"],
        [{ interactionMode: "plan" }, [], "auto"],
        [{ continues: "thread-ada/r/1" }, [], "auto"],
        [{ taken }, [], "auto"],
        [{ queued: true }, [], "queue"],
      ] as const) {
        for (const held of [SESSION(true, true), SESSION(false, false)]) {
          const r = rig(1, () => ACCEPTED, {}, { sendInto: true });
          r.runs([engineRun("thread-ada", 1), working("running")], held);
          yield* r.run(
            viaEngine(
              r.registry,
              ENV,
              engineStartTurn(ENV, { ...turn(attachments), ...extra } as never),
            ),
          );
          expect(r.calls).toMatchObject([
            { kind: "send", commandId: "message-7", into, attachments },
          ]);
        }
      }
      const r = rig(
        1,
        () => ({ _tag: "Rejected", rejection: { reason: "run-not-running" } }) as EngineCallResult,
        {},
        { sendInto: true },
      );
      r.runs([working("running")], SESSION(true, true));
      yield* Effect.flip(r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn()))));
      expect(r.calls.map(({ commandId }) => commandId)).toEqual(["message-7"]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | const into = peer.sendInto === true ? → const into = true ?
it.effect(
  "E9-OLDMATE: A Mate that does not decide it is never told whether a message may go in",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1)], SESSION(true));
      yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, { ...turn(), queued: true })));
      expect(r.calls).toHaveLength(1);
      expect(r.calls[0]).not.toHaveProperty("into");
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateEngine.ts | for (const id of [target.messageId, engineResendId(target.messageId)]) → for (const id of [target.messageId])
it.effect(
  "ST-ENDOFSENT: Asking what became of a message whose page went answers taken where the Mate took it or its resend after a missed steer, and else closes both its ids there with a withdraw of no run; breaks: a message still on its way was called unsent, came to the Mate after its words were sent again, and reached the agent twice",
  () =>
    Effect.gen(function* () {
      const refused = {
        _tag: "Rejected",
        rejection: { reason: "unknown-run" },
      } as EngineCallResult;
      const both = ["message-7", "message-7#next"];
      for (const [took, end, closed] of [
        [null, "refused", both],
        ["message-7", "taken", ["message-7"]],
        ["message-7#next", "taken", both],
      ] as const) {
        const { operations, calls } = rig(1, ({ commandId }) =>
          commandId === took ? ACCEPTED : refused,
        );
        const target = { environmentId: ENV, conversationId: "thread-ada" };
        expect(yield* operations.messageEnd({ ...target, messageId: "message-7" })).toBe(end);
        expect(calls).toEqual(
          closed.map((id) => ({
            kind: "stop",
            conversationId: "thread-ada",
            commandId: id,
            runId: id,
            withdraw: true,
          })),
        );
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateEngine.ts | if (sent._tag === "Accepted") return "taken"; → if (sent._tag === "Accepted") return "refused";
it.effect(
  "ST-SENTAGAIN: A message another tab sent again since is taken, read from that send's receipt and closing none of its ids; breaks: a reload put words the Mate had taken back into the composer, to be sent twice",
  () =>
    Effect.gen(function* () {
      const refused = {
        _tag: "Rejected",
        rejection: { reason: "unknown-run" },
      } as EngineCallResult;
      for (const [answered, end] of [
        [{}, "refused"],
        [{ "message-7#again": refused }, "refused"],
        [{ "message-7#again": ACCEPTED }, "taken"],
        [{ "message-7#again": refused, "message-7#again#next": ACCEPTED }, "taken"],
        [{ "message-7#again": refused, "message-7#again#again": ACCEPTED }, "taken"],
      ] as const) {
        const { operations, calls } = rig(1, () => refused, answered);
        const target = { environmentId: ENV, conversationId: "thread-ada" };
        expect(yield* operations.messageEnd({ ...target, messageId: "message-7" })).toBe(end);
        expect(calls.map(({ commandId }) => commandId)).toEqual(["message-7", "message-7#next"]);
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateEngine.ts | settledAnswer(target, id, target.messageKey) → settledAnswer(target, id)
it.effect(
  "E10-SETTLE: A Mate that can say it is asked for a message's stored end with the words as they went, and no withdraw is sent: taken, never arrived, changed on its way or refused; the second id is asked only after a missed steer; breaks: words the Mate has come back to be sent twice, or words it never had count as sent",
  () =>
    Effect.gen(function* () {
      const settled = (became: string, result: unknown) =>
        ({ _tag: "Settled", became, result }) as EngineSettleResult;
      const no = (reason: string) =>
        reason === "never-arrived"
          ? settled("never_arrived", null)
          : settled("refused", { _tag: "Rejected", rejection: { reason } });
      const yes = settled("done", ACCEPTED);
      const own = "message-7";
      const next = "message-7#next";
      const cases = [
        [{ [own]: yes }, "k1", "taken", [[own, "k1"]]],
        [{ [own]: no("never-arrived") }, "k1", "never-arrived", [[own, "k1"]]],
        [{ [own]: no("other-words") }, "k1", "other-words", [[own, "k1"]]],
        [{ [own]: no("wrong-agent") }, undefined, "refused", [[own, undefined]]],
        [
          { [own]: no("run-not-running"), [next]: yes },
          "k1",
          "taken",
          [
            [own, "k1"],
            [next, "k1"],
          ],
        ],
        [
          { [own]: no("run-not-running"), [next]: no("never-arrived") },
          "k1",
          "never-arrived",
          [
            [own, "k1"],
            [next, "k1"],
          ],
        ],
      ] as const;
      for (const [stored, messageKey, end, asks] of cases) {
        const asked: Array<readonly [string, string | undefined]> = [];
        const says = stored as Readonly<Record<string, EngineSettleResult>>;
        const { operations, calls } = rig(1, undefined, {}, {}, (id, key) => {
          asked.push([id, key]);
          return says[id]!;
        });
        const target = { environmentId: ENV, conversationId: "thread-ada", messageId: own };
        expect(yield* operations.messageEnd({ ...target, messageKey })).toBe(end);
        expect(asked).toEqual(asks);
        expect(calls).toEqual([]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | input.interactionMode !== "plan" → input.interactionMode !== undefined
it.effect("ST64: A plan sent while the run works goes as the next run, in plan mode", () =>
  Effect.gen(function* () {
    const r = rig(1);
    r.runs([engineRun("thread-ada", 1), working("running")], SESSION(true));
    yield* r.run(
      viaEngine(
        r.registry,
        ENV,
        engineStartTurn(ENV, { ...turn(), interactionMode: "plan" } as never),
      ),
    );
    expect(r.calls).toMatchObject([
      { kind: "send", commandId: "message-7", interactionMode: "plan" },
    ]);
  }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | input.interactionMode !== "plan" && input.queued !== true → input.interactionMode !== "plan"
it.effect(
  "ST84: A message the person queued while the run works goes to the Mate at once as the conversation's next run, never steered into the working run; breaks: the queued message lives only in the tab that queued it and is lost when that tab reloads or closes",
  () =>
    Effect.gen(function* () {
      for (const state of ["running", "waiting"] as const) {
        const r = rig(1);
        r.runs([engineRun("thread-ada", 1), working(state)], SESSION(true));
        yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, { ...turn(), queued: true })));
        expect(r.calls).toMatchObject([
          { kind: "send", commandId: "message-7", text: "And the worker" },
        ]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | .slice(0, ENGINE_SEND_CONTEXT_LIMITS.lines) → .slice(1, ENGINE_SEND_CONTEXT_LIMITS.lines)
it.effect(
  "ST65: A vault value never travels with a message: the agent hears only its key's name",
  () =>
    Effect.gen(function* () {
      const VALUE = ["synthetic", "billing", "secret"].join("-");
      const view = {
        status: "ready",
        complete: true,
        notLive: [],
        scopes: [
          {
            ref: { kind: "shared" },
            id: "shared",
            hostname: null,
            kind: "shared",
            serviceType: null,
            editable: true,
            reads: [],
            startedAt: null,
            values: [
              {
                id: "e-billing",
                key: "BILLING_KEY",
                value: VALUE,
                sensitive: false,
                createdAt: "2026-10-07T11:00:00Z",
                changedAt: "2026-10-07T11:00:00Z",
                madeByZerops: false,
                readers: [],
              },
            ],
          },
        ],
      } as unknown as VaultView;
      const note = vaultNote(vaultChangesSince(view, "2026-10-07T10:00:00Z", []));
      const r = rig(1);
      yield* r.run(
        viaEngine(
          r.registry,
          ENV,
          engineStartTurn(ENV, { ...turn(), agentNotes: [note!] } as never),
        ),
      );
      const sent = JSON.stringify(r.calls);
      expect(r.calls).toMatchObject([
        { kind: "send", context: [expect.stringContaining("BILLING_KEY")] },
      ]);
      expect(sent).not.toContain(VALUE);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | runId: engineStopTarget( → runId: input.turnId ?? engineStopTarget(
it.effect(
  "ST66: A Stop on a run that continues another stops the run that works, not the one it continues",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs(
        [
          engineRun("thread-ada", 1),
          engineRun("thread-ada", 2, {
            joins: "thread-ada/r/1" as never,
            trigger: { kind: "wake", cause: "self", wakeId: null } as never,
            state: "running",
            end: null,
            endedAt: null,
          }),
        ],
        SESSION(true),
      );
      yield* r.run(
        viaEngine(
          r.registry,
          ENV,
          engineInterruptTurn(ENV, {
            type: "thread.turn.interrupt",
            commandId: "stop-1",
            threadId: "thread-ada",
            turnId: "thread-ada/r/1",
            createdAt: "2026-10-08T00:00:00.000Z",
          } as never),
        ),
      );
      expect(r.calls).toMatchObject([{ kind: "stop", runId: "thread-ada/r/2" }]);
    }),
);

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | runs.findLast((run) => run.startedAt !== null && onCard(run))?.id ?? card; → card;
it.effect(
  "ST-STOP-SEEN: A Stop that lists the waiting words names the run at work, or the last that worked, on the card it was pressed on; breaks: a message that went on under the card of the turn it waited behind cannot be stopped",
  () =>
    Effect.gen(function* () {
      const limited = engineRun("thread-ada", 1, {
        end: { kind: "usage-limit" },
        turnState: "error",
      } as never);
      const behind = { queuedAt: (limited.startedAt ?? 0) + 500, joins: null } as const;
      const press = (runs: ReadonlyArray<ReturnType<typeof engineRun>>, active: boolean) =>
        Effect.gen(function* () {
          const r = rig(1);
          r.runs(runs, SESSION(true, active));
          yield* r.run(
            viaEngine(
              r.registry,
              ENV,
              engineInterruptTurn(ENV, {
                threadId: ThreadId.make("thread-ada"),
                expectTurnId: "thread-ada/r/1",
                waiting: [],
              }),
            ),
          );
          return r.calls;
        });
      const next = { startedAt: (limited.endedAt ?? 0) + 3 } as const;
      expect(
        yield* press(
          [
            limited,
            engineRun("thread-ada", 2, {
              ...behind,
              ...next,
              state: "running",
              end: null,
              endedAt: null,
            }),
          ],
          true,
        ),
      ).toMatchObject([{ kind: "stop", expectTurnId: "thread-ada/r/2" }]);
      expect(
        yield* press([limited, engineRun("thread-ada", 2, { ...behind, ...next })], false),
      ).toMatchObject([{ kind: "stop", expectTurnId: "thread-ada/r/2" }]);
      expect(
        yield* press(
          [
            limited,
            engineRun("thread-ada", 2, {
              ...behind,
              state: "queued",
              startedAt: null,
              end: null,
              endedAt: null,
            }),
          ],
          false,
        ),
      ).toMatchObject([{ kind: "stop", expectTurnId: "thread-ada/r/1" }]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | : { expectTurnId: seen(input.expectTurnId) }), → : {}),
it.effect(
  "ST-STOP-EXPECT: A conversation's Stop names the turn its person saw and the words it drew waiting, open or not, and stays a Stop of the conversation; breaks: a Stop delayed on the link stops the next turn another device began",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1)], SESSION(true));
      yield* r.run(
        viaEngine(
          r.registry,
          ENV,
          engineInterruptTurn(ENV, {
            threadId: ThreadId.make("thread-ada"),
            expectTurnId: "thread-ada/r/1",
            waiting: ["thread-ada/r/2"],
          }),
        ),
      );
      expect(r.calls).toMatchObject([
        {
          kind: "stop",
          runId: null,
          expectTurnId: "thread-ada/r/1",
          waiting: ["thread-ada/r/2"],
        },
      ]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | work: input.work, → ...(input.work === "" ? { work: input.work } : {}),
it.effect(
  "ST-STOP-WORK: A Stop of one subagent names its work to the Mate; breaks: it arrives as a Stop of the whole conversation",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1)], SESSION(true));
      yield* r.run(
        viaEngine(
          r.registry,
          ENV,
          engineStopWork(ENV, { threadId: "thread-ada", work: "thread-ada/r/1/i/4" }),
        ),
      );
      expect(r.calls).toMatchObject([{ kind: "stop", runId: null, work: "thread-ada/r/1/i/4" }]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | ...(input.commandId !== undefined ? { commandId: input.commandId } : {}), →
it.effect(
  "ST-TAKE-ASKED-AGAIN: A take asked again under its press's id reaches the Mate as that same command; breaks: the Mate refuses the second ask, and the words it gave the first are lost",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      r.runs([engineRun("thread-ada", 1)], SESSION(true));
      const take = {
        threadId: "thread-ada",
        runId: "thread-ada/r/1",
        itemId: "thread-ada/r/1/i/1",
        commandId: "press-1",
      };
      yield* r.run(viaEngine(r.registry, ENV, engineWithdrawMessage(ENV, take)));
      expect(r.calls).toMatchObject([{ kind: "stop", commandId: "press-1", itemId: take.itemId }]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | if (attachments.length !== input.message.attachments.length) → if (attachments.length > 0 && attachments.length !== input.message.attachments.length)
it.effect("ST67: A picture not yet in the Mate's asset store is refused, and nothing is sent", () =>
  Effect.gen(function* () {
    const r = rig(1);
    const result = yield* Effect.result(
      r.run(
        viaEngine(
          r.registry,
          ENV,
          engineStartTurn(
            ENV,
            turn([
              {
                type: "image",
                name: "a.png",
                mimeType: "image/png",
                sizeBytes: 3,
                dataUrl: "data:image/png;base64,AAA",
              },
            ]),
          ),
        ),
      ),
    );
    expect(result).toMatchObject({
      _tag: "Failure",
      failure: { _tag: "OrchestrationDispatchCommandError" },
    });
    expect(r.calls).toEqual([]);
  }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | attachmentsByQuestionId: input.attachmentsByQuestionId → attachmentsByQuestionId: { [input.requestId]: Object.values(input.attachmentsByQuestionId).flat() }
it.effect(
  "ST68: An answer carrying pictures goes to the engine with them, never without them",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      yield* r.run(
        viaEngine(
          r.registry,
          ENV,
          engineRespondToUserInput(ENV, {
            threadId: "thread-ada",
            requestId: "thread-ada/r/2/q/1",
            answers: { target: "Inspect the preview" },
            attachmentsByQuestionId: { target: [{ name: "preview.png" }] },
          } as never),
        ),
      );
      expect(r.calls).toMatchObject([
        {
          kind: "answer",
          requestId: "thread-ada/r/2/q/1",
          answer: {
            kind: "input",
            answers: { target: "Inspect the preview" },
            attachmentsByQuestionId: { target: [{ name: "preview.png" }] },
          },
        },
      ]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | if (selection === undefined) return Effect.succeed({ seq: 0 }); → if (selection === undefined) return input.title ? host.operations.send({ environmentId, conversationId: input.threadId, text: input.title }) : Effect.succeed({ seq: 0 });
it.effect("ST69: A first message's title is never sent to an engine Mate", () =>
  Effect.gen(function* () {
    const r = rig(1);
    r.header();
    yield* r.run(
      viaEngine(
        r.registry,
        ENV,
        engineUpdateMetadata(ENV, { threadId: "thread-ada", title: "Deploy the api" } as never),
      ),
    );
    expect(r.calls).toEqual([]);
  }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | && changed.length === 0) → && selection.options === undefined && changed.length === 0)
it.effect(
  "ST70: A model change that changes nothing sends nothing: the spelled-out defaults, the same options in another order, no options against the defaults it runs on",
  () =>
    Effect.gen(function* () {
      for (const { runs, picked } of [
        { runs: undefined, picked: DEFAULTS },
        {
          runs: [
            { id: "contextWindow", value: "200k" },
            { id: "effort", value: "xhigh" },
          ],
          picked: [
            { id: "effort", value: "xhigh" },
            { id: "fastMode", value: false },
            { id: "contextWindow", value: "200k" },
          ],
        },
        { runs: DEFAULTS, picked: undefined },
      ]) {
        const r = rig(1);
        r.header({
          agent: {
            instanceId: "claudeAgent",
            driver: "claudeAgent",
            model: "claude-sonnet-4-5",
            ...(runs === undefined ? {} : { options: runs }),
            profile: { kind: "mate" },
          },
        } as never);
        yield* r.run(
          viaEngine(
            r.registry,
            ENV,
            engineUpdateMetadata(
              ENV,
              {
                threadId: "thread-ada",
                modelSelection: {
                  instanceId: "claudeAgent",
                  model: "claude-sonnet-4-5",
                  ...(picked === undefined ? {} : { options: picked }),
                },
              } as never,
              () => CLAUDE as never,
            ),
          ),
        );
        expect(r.calls).toEqual([]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | options: withChanges(capabilities, agent.options, selection.options, changed) → options: selection.options ?? []
it.effect(
  "ST71: A change to an effort, Fast Mode or a context window goes as the engine's model switch carrying only what changed",
  () =>
    Effect.gen(function* () {
      for (const option of [
        { id: "effort", value: "xhigh" },
        { id: "fastMode", value: true },
        { id: "contextWindow", value: "200k" },
      ]) {
        const r = rig(1);
        r.header();
        yield* r.run(
          viaEngine(
            r.registry,
            ENV,
            engineUpdateMetadata(
              ENV,
              {
                threadId: "thread-ada",
                modelSelection: {
                  instanceId: "claudeAgent",
                  model: "claude-sonnet-4-5",
                  options: DEFAULTS.map((each) => (each.id === option.id ? option : each)),
                },
              } as never,
              () => CLAUDE as never,
            ),
          ),
        );
        expect(r.calls).toEqual([
          {
            kind: "switch-model",
            conversationId: "thread-ada",
            commandId: "op-1",
            model: "claude-sonnet-4-5",
            options: [option],
          },
        ]);
      }
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | { interactionMode: "plan" as const } → { interactionMode: "default" as const }
it.effect("ST72: The interaction mode goes with the message sent in it", () =>
  Effect.gen(function* () {
    const r = rig(1);
    yield* r.run(
      viaEngine(
        r.registry,
        ENV,
        engineStartTurn(ENV, { ...turn(), interactionMode: "plan" } as never),
      ),
    );
    expect(r.calls).toMatchObject([{ kind: "send", interactionMode: "plan" }]);
  }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | attachments, → attachments: attachments.filter((attachment) => attachment.type === "image"),
it.effect("ST73: A turn's files go to the engine with it, by the id they were uploaded under", () =>
  Effect.gen(function* () {
    const r = rig(1);
    yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn([file]))));
    expect(r.calls).toMatchObject([{ kind: "send", attachments: [file] }]);
  }),
);

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |   const steers = session?.steer === true && engineCompactingSince(read, key) === null; →   const steers = session?.steer === true;
it.effect(
  "ST-HOUSEKEEPING: A message sent while the engine compacts on its own after a turn goes as the conversation's next run, never steered into the compaction; breaks: the message jumps the waiting ones into a turn no card draws",
  () =>
    Effect.gen(function* () {
      const r = rig(1);
      const compacting = engineRun("thread-ada", 2, {
        state: "running",
        end: null,
        endedAt: null,
        maintenance: true,
        joins: "thread-ada/r/1",
        trigger: { kind: "wake", cause: "compaction", wakeId: null },
      } as never);
      r.runs([engineRun("thread-ada", 1), compacting], SESSION(true));
      yield* r.run(viaEngine(r.registry, ENV, engineStartTurn(ENV, turn())));
      expect(r.calls.map((call) => call.kind)).toEqual(["send"]);
    }),
);

// witness: packages/client-runtime/src/data/engineCommands.ts | failure.code === "unknown-request" → failure.code === "settled"
it.effect(
  'ST-ASK-SETTLED: An answer to a question the Mate already settled ends well, any other refusal is told; breaks: the card says "That question is no longer open" under an answer the Mate took',
  () =>
    Effect.gen(function* () {
      const ask = { threadId: "thread-ada", requestId: "ask-1" };
      for (const answer of [
        engineAnswerOriginAsk(ENV, { ...ask, outcome: "connected" }),
        engineAnswerMirrorAsk(ENV, { ...ask, outcome: "declined" }),
      ]) {
        const settled = rig(1, () => ({
          _tag: "Rejected",
          rejection: { reason: "unknown-request" },
        }));
        const ended = yield* Effect.result(settled.run(viaEngine(settled.registry, ENV, answer)));
        expect(ended._tag).toBe("Success");
        expect(settled.calls).toHaveLength(1);
        const refused = rig(1, () => ({
          _tag: "Rejected",
          rejection: { reason: "not-answerable" },
        }));
        const failure = yield* Effect.flip(refused.run(viaEngine(refused.registry, ENV, answer)));
        expect(engineRefusalCode(failure)).toBe("not-answerable");
      }
    }),
);
