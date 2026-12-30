import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { liveZerops, ORG, processValue } from "../__fixtures__/account.ts";
import { accountOf, progressOf, zeropsOperations } from "../__fixtures__/operations.ts";
import type { DetailDemand } from "../demand.ts";
import { historyScope } from "../families/process.ts";
import { projectVariablesFamily, projectVariablesScope } from "../families/projectVariables.ts";
import { serviceVariablesScope } from "../families/serviceVariables.ts";
import type { ScopeKey } from "../model.ts";
import type { AccountInput, Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import { holdStandingDemands } from "./standing.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import { HqError } from "../../zerops/hq/client.ts";
import type { IntentOf } from "./kind.ts";
import { hidesValue } from "./vaultWrite.ts";
import {
  vaultWriteExecutor,
  type VaultPlatform,
  type VaultReceipt,
} from "./executors/vaultWrites.ts";

const SHARED = { kind: "shared" } as const;
const APP = { kind: "service", serviceId: "s1" } as const;
const SECRET = "sk_live_do_not_echo";

const intent = (
  scope: IntentOf<"vault-write">["scope"],
  write: IntentOf<"vault-write">["write"],
): IntentOf<"vault-write"> => ({ kind: "vault-write", orgId: ORG, projectId: "p1", scope, write });

const ADD_SHARED = intent(SHARED, {
  kind: "add",
  key: "STRIPE_KEY",
  value: SECRET,
  sensitive: true,
});
const ADD_APP = intent(APP, { kind: "add", key: "LOG_LEVEL", value: "debug", sensitive: false });

const account = () =>
  accountOf(liveZerops({ running: [], services: [{ id: "s1", projectId: "p1" }] }));

function operationsOf(
  store: AccountStore,
  answer: () => Promise<{ processId: string | undefined }>,
  standing: () => Promise<string | null | undefined> = async () => null,
  receipt: VaultReceipt = async () => undefined,
) {
  const calls: Array<readonly [string, ...unknown[]]> = [];
  const again: Array<unknown> = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push([name, ...args]);
      return answer();
    };
  const platform: VaultPlatform = {
    addProjectVariable: record("addProjectVariable"),
    updateProjectVariable: record("updateProjectVariable"),
    removeProjectVariable: record("removeProjectVariable"),
    addServiceVariable: record("addServiceVariable"),
    updateServiceVariable: record("updateServiceVariable"),
    removeServiceVariable: record("removeServiceVariable"),
    variableWrittenAt: standing,
    vaultOvertaken: () => void again.push("read again"),
  };
  return {
    operations: zeropsOperations(store, vaultWriteExecutor(platform, receipt)),
    calls,
    again,
  };
}

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | platform.updateServiceVariable(write.id, body) → platform.updateProjectVariable(write.id, body)
it.effect("OP23: Each secret write goes to its own vault with its sensitivity always said", () =>
  Effect.gen(function* () {
    for (const [write, call] of [
      [
        ADD_SHARED,
        ["addProjectVariable", "p1", { key: "STRIPE_KEY", content: SECRET, sensitive: true }],
      ],
      [
        intent(SHARED, {
          kind: "update",
          id: "e1",
          key: "LOG_LEVEL",
          value: "warn",
          sensitive: false,
          from: null,
        }),
        ["updateProjectVariable", "e1", { key: "LOG_LEVEL", content: "warn", sensitive: false }],
      ],
      [
        intent(SHARED, { kind: "remove", id: "e1", key: "LOG_LEVEL", from: null }),
        ["removeProjectVariable", "e1"],
      ],
      [
        ADD_APP,
        ["addServiceVariable", "s1", { key: "LOG_LEVEL", content: "debug", sensitive: false }],
      ],
      [
        intent(APP, {
          kind: "update",
          id: "u1",
          key: "TOKEN",
          value: "t",
          sensitive: true,
          from: null,
        }),
        ["updateServiceVariable", "u1", { key: "TOKEN", content: "t", sensitive: true }],
      ],
      [
        intent(APP, { kind: "remove", id: "u1", key: "TOKEN", from: null }),
        ["removeServiceVariable", "u1"],
      ],
    ] as const) {
      const { operations, calls } = operationsOf(account(), async () => ({ processId: "proc" }));
      yield* operations.submit(write);
      expect(calls).toEqual([call]);
    }
  }),
);

// witness: packages/client-runtime/src/data/operations/vaultWrite.ts | write.sensitive && write.value !== ""; → write.sensitive;
it.effect(
  "OP-EMPTYPLAIN: An empty value goes plain to either vault, added or written over, though a secret was asked for, and a given one keeps its flag; breaks: a pasted KEY= is hidden, reads as given, and its app starts without it",
  () =>
    Effect.gen(function* () {
      const written: Array<unknown> = [];
      for (const scope of [SHARED, APP])
        for (const value of ["", "t"])
          for (const kind of ["add", "update"] as const) {
            const { operations, calls } = operationsOf(account(), async () => ({
              processId: "proc",
            }));
            yield* operations.submit(
              intent(scope, { kind, id: "u1", key: "TOKEN", value, sensitive: true, from: null }),
            );
            written.push((calls[0]?.[2] as { sensitive: boolean }).sensitive);
          }
      expect(written).toEqual([false, false, true, true, false, false, true, true]);
      expect(hidesValue({ value: "t", sensitive: false })).toBe(false);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | fault.message.includes(value) → fault.message === value
it.effect("OP24: A refusal that echoes a secret's value says none of it", () =>
  Effect.gen(function* () {
    const store = account();
    const { operations } = operationsOf(store, () =>
      Promise.reject(
        new ZeropsApiError(
          "Bad.",
          "invalid-input",
          400,
          "contentInvalid",
          `content ${SECRET} is invalid`,
        ),
      ),
    );
    yield* operations.submit(ADD_SHARED);
    expect(progressOf(store)).toEqual({
      stage: "refused",
      reason: "Zerops did not take STRIPE_KEY.",
      code: "contentInvalid",
    });
  }),
);

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | if (now === write.from) return; → return;
it.effect(
  "OP-VAULTOVER: A change or removal of a value somebody changed or removed since it was shown is not sent and says so, one that can't be read first is not sent either, and an unmoved one is; breaks: a save undoes what another person just saved",
  () =>
    Effect.gen(function* () {
      const SHOWN = "2026-12-24T10:00:00Z";
      const said = Effect.fnUntraced(function* (
        kind: "update" | "remove",
        standing: () => Promise<string | null | undefined>,
      ) {
        const store = account();
        const { operations, calls, again } = operationsOf(
          store,
          async () => ({ processId: "proc" }),
          standing,
        );
        const held = { id: "e1", key: "STRIPE_KEY", from: SHOWN };
        yield* operations.submit(
          intent(
            SHARED,
            kind === "remove"
              ? { kind, ...held }
              : { kind, ...held, value: SECRET, sensitive: true },
          ),
        );
        const progress = progressOf(store);
        return [
          calls.length,
          again.length,
          progress !== undefined && "reason" in progress ? progress.reason : undefined,
        ];
      });
      const table = [];
      for (const kind of ["update", "remove"] as const)
        table.push(
          yield* said(kind, async () => SHOWN),
          yield* said(kind, async () => "2026-12-24T10:00:05Z"),
          yield* said(kind, async () => undefined),
          yield* said(kind, () => Promise.reject(new Error(SECRET))),
        );
      const changed =
        "Somebody changed STRIPE_KEY meanwhile, so nothing was saved. Check it and change it again.";
      const removed = "Somebody removed STRIPE_KEY meanwhile, so nothing was saved.";
      const unread =
        "Couldn't read STRIPE_KEY before changing it, so nothing was saved. Try again.";
      const told = [
        [1, 0, undefined],
        [0, 1, changed],
        [0, 1, removed],
        [0, 0, unread],
      ];
      expect(table).toEqual([...told, ...told]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | if (intent.write.kind !== "add") await stillAsShown(platform, intent); → if (intent.write.kind === "update") await stillAsShown(platform, intent);
it.effect(
  "OP-VAULTROTATION: A secret rotated while Activity records a change survives both removal and update",
  () =>
    Effect.gen(function* () {
      const held = { id: "v1", key: "TOKEN", from: "2026-12-24T10:00:00Z" };
      for (const scope of [SHARED, APP]) {
        for (const write of [
          { kind: "remove", ...held },
          { kind: "update", ...held, value: SECRET, sensitive: true },
        ] as const) {
          const store = account();
          let current = held.from;
          const { operations, calls, again } = operationsOf(
            store,
            async () => ({ processId: "proc" }),
            async () => current,
            async () => {
              current = "2026-12-24T10:00:05Z";
            },
          );
          yield* operations.submit(intent(scope, write));
          expect(calls).toEqual([]);
          expect(again).toHaveLength(1);
          expect(progressOf(store).stage).toBe("refused");
        }
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/vaultWrites.ts | await recorded(receipt, intent); → void recorded(receipt, intent).catch(() => undefined);
it.effect(
  "OP-VAULTRECEIPT: HQ records whose change it is, naming the project alone, before Zerops is asked for it, and a change HQ did not record is not sent; breaks: a browser closed after the save leaves a changed value nobody can trace",
  () =>
    Effect.gen(function* () {
      const saved = Effect.fnUntraced(function* (refusal?: Error) {
        const store = account();
        const kept: unknown[] = [];
        const { operations, calls } = operationsOf(
          store,
          async () => {
            kept.push("sent");
            return { processId: "proc" };
          },
          undefined,
          async (...of) => {
            await Promise.resolve();
            if (refusal !== undefined) throw refusal;
            kept.push(of);
          },
        );
        yield* operations.submit(ADD_SHARED);
        const progress = progressOf(store);
        return {
          kept,
          sent: calls.length,
          said: progress !== undefined && "reason" in progress ? progress.reason : undefined,
        };
      });
      expect([
        yield* saved(),
        yield* saved(new Error("offline")),
        yield* saved(
          new HqError({ kind: "refused", code: "forbidden", status: 403, message: "No." }),
        ),
      ]).toEqual([
        { kept: [[ORG, "p1"], "sent"], sent: 1, said: undefined },
        {
          kept: [],
          sent: 0,
          said: "Couldn't record this change in Activity, so nothing was saved. Try again.",
        },
        {
          kept: [],
          sent: 0,
          said: "HQ does not let you change this Vault, so nothing was saved.",
        },
      ]);
    }),
);

/** A demanded scope answered once with these rows, committed whole. */
const committed = (scope: ScopeKey, rows: ReadonlyArray<Row>): ReadonlyArray<AccountInput> => {
  const event = (streamEvent: object) =>
    ({ kind: "stream", key: scope, now: 0, event: streamEvent }) as AccountInput;
  return [
    event({ kind: "demand", demanded: true }),
    event({ kind: "attempt" }),
    event({ kind: "handshake" }),
    { kind: "baseline-begin", scope, generation: 1 },
    {
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "zerops-realtime",
      members: rows.map((row) => row.id),
      rows,
    },
    event({ kind: "baseline-committed" }),
  ];
};

const sharedVault = (keys: ReadonlyArray<string>, value: string | null = null): Row => ({
  family: "projectVariables",
  id: "p1",
  revision: { kind: "zerops", version: null },
  value: {
    complete: true,
    rows: keys.map((key) => ({
      id: `e-${key}`,
      key,
      type: "USER",
      editable: true,
      sensitive: value === null,
      value,
      created: null,
      lastUpdate: null,
    })),
  },
});

/** The vault's frame listing the project again. */
const vaultFrame = (keys: ReadonlyArray<string>, value: string | null = null): AccountInput => ({
  kind: "rows",
  scope: projectVariablesScope(ORG, "p1"),
  generation: 1,
  method: "push",
  via: "zerops-realtime",
  rows: [sharedVault(keys, value)],
});

// witness: packages/client-runtime/src/data/projections/vault.ts | return row ?? (complete ? null : "unknown"); → return row ?? null;
it.effect(
  "OP-VAULTBEFORE: A lost save stays uncertain if the vault could not show whether the key was there before the send; breaks: an old secret counts as the person's save",
  () =>
    Effect.gen(function* () {
      const shared = projectVariablesScope(ORG, "p1");
      const services = serviceVariablesScope(ORG, "p1");
      const damaged = projectVariablesFamily.zeropsReads!.decode({
        id: "p1",
        items: [{ id: "e-LOG_LEVEL", type: "USER", sensitive: false, content: "debug" }],
      })!;
      const partial = committed(shared, [
        {
          family: "projectVariables",
          id: damaged.id,
          revision: { kind: "zerops", version: null },
          value: damaged.value,
        },
      ]);
      const add = intent(SHARED, ADD_APP.write);
      const old = committed(shared, [sharedVault(["LOG_LEVEL"], "debug")]);
      const app = committed(services, [
        {
          family: "serviceVariable",
          id: "u1",
          revision: { kind: "zerops", version: null },
          value: {
            serviceId: "s1",
            key: "LOG_LEVEL",
            type: "USER",
            editable: true,
            sensitive: false,
            value: "debug",
            created: null,
            lastUpdate: null,
          },
        },
      ]);
      const lost = Effect.fnUntraced(function* (
        write: IntentOf<"vault-write">,
        before: ReadonlyArray<AccountInput>,
        after: ReadonlyArray<AccountInput>,
      ) {
        const store = account();
        before.forEach(store.dispatch);
        const { operations } = operationsOf(store, async () => {
          throw new Error("Connection lost");
        });
        const id = yield* operations.submit(write);
        for (const input of after)
          store.dispatch(
            before.length > 0 && "generation" in input ? { ...input, generation: 2 } : input,
          );
        yield* operations.retry(id);
        return progressOf(store);
      });
      const unsure = { stage: "uncertain", next: "ask-owner-again" };
      expect(yield* lost(add, partial, old)).toEqual(unsure);
      expect(yield* lost(add, old, partial)).toEqual(unsure);
      expect(yield* lost(add, old, old)).toEqual(unsure);
      expect(yield* lost(add, [], old)).toEqual(unsure);
      expect(
        yield* lost(
          add,
          [...old, { kind: "access", family: "projectVariables", id: "p1", access: "denied" }],
          old,
        ),
      ).toEqual(unsure);
      const short = committed(services, []).map((input) =>
        input.kind === "baseline-commit" ? { ...input, partial: true } : input,
      );
      expect(yield* lost(ADD_APP, short, app)).toEqual(unsure);
      expect(yield* lost(ADD_APP, app, short)).toEqual(unsure);
      expect(
        yield* lost(
          ADD_APP,
          [...app, { kind: "access", family: "serviceVariable", id: "u1", access: "denied" }],
          app,
        ),
      ).toEqual(unsure);
      expect(yield* lost(add, committed(shared, [sharedVault([])]), old)).toMatchObject({
        stage: "done",
        outcome: "succeeded",
      });
      expect(yield* lost(ADD_APP, committed(services, []), app)).toMatchObject({
        stage: "done",
        outcome: "succeeded",
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/vaultWrite.ts | (hidden || !shows) → !shows
it.effect(
  "OP-VAULTMATCH: After a lost answer, a new key confirms an add only when its visible value and sensitivity match",
  () =>
    Effect.gen(function* () {
      for (const [value, sensitive, seen, stage] of [
        ["debug", false, "info", "uncertain"],
        ["debug", false, null, "uncertain"],
        ["debug", true, "debug", "uncertain"],
        ["debug", true, null, "uncertain"],
        ["debug", false, "debug", "done"],
        ["", true, "", "done"],
      ] as const) {
        const store = account();
        committed(projectVariablesScope(ORG, "p1"), [sharedVault([])]).forEach(store.dispatch);
        const { operations } = operationsOf(store, async () => {
          throw new Error("Connection lost");
        });
        const id = yield* operations.submit(
          intent(SHARED, { kind: "add", key: "LOG_LEVEL", value, sensitive }),
        );
        store.dispatch(vaultFrame(["LOG_LEVEL"], seen));
        yield* operations.retry(id);
        expect(progressOf(store).stage).toBe(stage);
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/vaultWrite.ts | if (before == null) return null; → if (before == null) return Boolean(effectsOf(read, intent)?.length);
it.effect(
  "OP-VAULTREFLECTION: With no baseline a later row cannot show a save but its own finished process can; breaks: the page treats the first read as a change",
  () =>
    Effect.gen(function* () {
      const store = account();
      const { operations } = operationsOf(store, async () => ({ processId: "proc" }));
      yield* operations.submit(
        intent(SHARED, {
          kind: "update",
          id: "e-STRIPE_KEY",
          key: "STRIPE_KEY",
          value: SECRET,
          sensitive: true,
          from: null,
        }),
      );
      committed(projectVariablesScope(ORG, "p1"), [sharedVault(["STRIPE_KEY"])]).forEach(
        store.dispatch,
      );
      expect(progressOf(store).stage).toBe("accepted");
      committed(historyScope(ORG, "p1"), [
        {
          family: "process",
          id: "proc",
          revision: { kind: "zerops", version: null },
          value: processValue({
            id: "proc",
            projectId: "p1",
            actionName: "stack.updateProjectEnvs",
            status: "FINISHED",
          }),
        },
      ]).forEach(store.dispatch);
      expect(progressOf(store)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/standing.ts | stage === "reflected" && → stage === "accepted" &&
it.effect(
  "OP-VAULTSHOWN: A Shared value's save holds its vault whoever draws it, and the vault showing the value before its process's end is known reads the project's history afresh, once; breaks: a save Zerops finished in a second stays Saving until something else reads that history, tens of seconds later",
  () =>
    Effect.gen(function* () {
      const store = account();
      const held: Array<DetailDemand> = [];
      const asked: Array<DetailDemand> = [];
      const stop = holdStandingDemands({
        store,
        demandDetail: (demand) => {
          held.push(demand);
          return () => {};
        },
        revalidate: (demand) => asked.push(demand),
      });
      const { operations } = operationsOf(store, async () => ({ processId: "proc" }));
      committed(projectVariablesScope(ORG, "p1"), [sharedVault([])]).forEach(store.dispatch);
      yield* operations.submit(ADD_SHARED);
      const history = { family: "process", listing: "history", ownerId: "p1" };
      const historyReads = () =>
        asked.filter((demand) => JSON.stringify(demand) === JSON.stringify(history)).length;
      expect(held).toContainEqual({ family: "projectVariables", ownerId: "p1" });

      // The history lists the save running; the vault does not show it yet.
      committed(historyScope(ORG, "p1"), [
        {
          family: "process",
          id: "proc",
          revision: { kind: "zerops", version: null },
          value: processValue({
            id: "proc",
            projectId: "p1",
            actionName: "stack.updateProjectEnvs",
          }),
        },
      ]).forEach(store.dispatch);
      expect(historyReads()).toBe(0);

      // The vault shows it, and shows it again: the history is read once.
      store.dispatch(vaultFrame(["STRIPE_KEY"]));
      store.dispatch(vaultFrame(["STRIPE_KEY", "B"]));
      expect(historyReads()).toBe(1);
      stop();
    }),
);
