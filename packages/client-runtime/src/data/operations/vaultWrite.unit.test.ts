import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { liveZerops, ORG, processValue } from "../__fixtures__/account.ts";
import { accountOf, progressOf, zeropsOperations } from "../__fixtures__/operations.ts";
import type { DetailDemand } from "../demand.ts";
import { historyScope } from "../families/process.ts";
import { projectVariablesScope } from "../families/projectVariables.ts";
import type { ScopeKey } from "../model.ts";
import type { AccountInput, Row } from "../reducer.ts";
import type { AccountStore } from "../store.ts";
import { holdStandingDemands } from "./standing.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import type { IntentOf } from "./kind.ts";
import { hidesValue } from "./vaultWrite.ts";
import { vaultWriteExecutor, type VaultPlatform } from "./executors/vaultWrites.ts";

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
) {
  const calls: Array<readonly [string, ...unknown[]]> = [];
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
  };
  return { operations: zeropsOperations(store, vaultWriteExecutor(platform)), calls };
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
        }),
        ["updateProjectVariable", "e1", { key: "LOG_LEVEL", content: "warn", sensitive: false }],
      ],
      [
        intent(SHARED, { kind: "remove", id: "e1", key: "LOG_LEVEL" }),
        ["removeProjectVariable", "e1"],
      ],
      [
        ADD_APP,
        ["addServiceVariable", "s1", { key: "LOG_LEVEL", content: "debug", sensitive: false }],
      ],
      [
        intent(APP, { kind: "update", id: "u1", key: "TOKEN", value: "t", sensitive: true }),
        ["updateServiceVariable", "u1", { key: "TOKEN", content: "t", sensitive: true }],
      ],
      [intent(APP, { kind: "remove", id: "u1", key: "TOKEN" }), ["removeServiceVariable", "u1"]],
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
              intent(scope, { kind, id: "u1", key: "TOKEN", value, sensitive: true }),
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

/** The project's Shared values as Zerops lists them: these keys, each sensitive. */
const sharedVault = (keys: ReadonlyArray<string>): Row => ({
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
      sensitive: true,
      value: null,
      created: null,
      lastUpdate: null,
    })),
  },
});

/** The vault's frame listing the project again. */
const vaultFrame = (keys: ReadonlyArray<string>): AccountInput => ({
  kind: "rows",
  scope: projectVariablesScope(ORG, "p1"),
  generation: 1,
  method: "push",
  via: "zerops-realtime",
  rows: [sharedVault(keys)],
});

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
      yield* operations.submit(ADD_SHARED);
      const history = { family: "process", listing: "history", ownerId: "p1" };
      const historyReads = () =>
        asked.filter((demand) => JSON.stringify(demand) === JSON.stringify(history)).length;
      expect(held).toContainEqual({ family: "projectVariables", ownerId: "p1" });

      // The history lists the save running; the vault does not show it yet.
      for (const input of [
        ...committed(historyScope(ORG, "p1"), [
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
        ]),
        ...committed(projectVariablesScope(ORG, "p1"), [sharedVault([])]),
      ])
        store.dispatch(input);
      expect(historyReads()).toBe(0);

      // The vault shows it, and shows it again: the history is read once.
      store.dispatch(vaultFrame(["STRIPE_KEY"]));
      store.dispatch(vaultFrame(["STRIPE_KEY", "B"]));
      expect(historyReads()).toBe(1);
      stop();
    }),
);
