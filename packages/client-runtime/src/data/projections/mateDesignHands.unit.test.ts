import { expect, it } from "vite-plus/test";
import { RunId } from "@t3tools/contracts";
import { callItem, engineRow } from "../__fixtures__/mateEngine.ts";
import { engineConversationScopes, engineFactId, engineRowsScope } from "../families/mateEngine.ts";
import { emptyAccount, type AccountState } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import { designScreenOf, mateDesignHands } from "./mateDesignHands.ts";

const ENV = "env-ada";
const revision = { kind: "mate-conversation", environmentId: ENV, epoch: 1, seq: 1 } as const;
const key = {
  environmentId: ENV,
  path: "app/design/checkout",
  root: "/var/www",
  orgId: null,
  projectId: null,
};

function held(rows: ReadonlyArray<Row>): AccountState {
  const scopes = [
    engineRowsScope(ENV),
    ...Object.values(engineConversationScopes({ environmentId: ENV, conversationId: "mine" })),
    ...Object.values(engineConversationScopes({ environmentId: ENV, conversationId: "crew" })),
  ];
  const inputs: ReadonlyArray<AccountInput> = [
    ...scopes.map((scope): AccountInput => ({
      kind: "stream",
      key: scope,
      now: 0,
      event: { kind: "demand", demanded: true },
    })),
    {
      kind: "delivery",
      via: "mate-direct",
      scopes: scopes.map((scope) => ({ scope, generation: 0 })),
      reset: true,
      partial: true,
      rows,
      removals: [],
    },
  ];
  return inputs.reduce((state, input) => reduceAccount(state, input).state, emptyAccount);
}
const rowOf = (conversationId: string, runId: string, agent?: object): Row => ({
  family: "mateEngineRow",
  id: engineFactId(ENV, conversationId),
  value: {
    ...engineRow(ENV, conversationId, {
      activeRunId: RunId.make(runId),
      state: { kind: "working", since: 0, waitsOnHelpers: false },
      ...(agent === undefined ? {} : { agent: agent as never }),
    }),
    environmentId: ENV,
  },
  revision,
});
const callOf = (runId: string, ordinal: number, state: "running" | "done", path: string): Row => {
  const item = callItem(runId, ordinal, {
    step: "edit",
    tool: { name: "Write" },
    state,
    shows: { files: [{ path }] },
  });
  return {
    family: "mateEngineItem",
    id: engineFactId(ENV, item.id),
    value: { ...item, environmentId: ENV },
    revision,
  };
};

// witness: packages/client-runtime/src/data/projections/mateDesignHands.ts | if (item.kind !== "known" || item.value.kind !== "call" || item.value.state !== "running") → if (item.kind !== "known" || item.value.kind !== "call" || item.value.state === "running")
it("PJ-DESIGNHANDS: A conversation whose open call writes a file of the design shows as a hand on that screen, a crewmate's under its own name; a finished call or a file outside the design shows none", () => {
  const state = held([
    rowOf("mine", "mine/r/1"),
    rowOf("crew", "crew/r/1", {
      instanceId: "claude",
      driver: "claude",
      model: null,
      profile: { kind: "crewmate", id: "ana", name: "Ana" },
    }),
    callOf("mine/r/1", 1, "running", "/var/www/app/design/checkout/home.html"),
    callOf("mine/r/1", 2, "done", "/var/www/app/design/checkout/cart.html"),
    callOf("mine/r/1", 3, "running", "/var/www/app/src/main.ts"),
    callOf("crew/r/1", 1, "running", "app/design/checkout/parts/button.html"),
  ]);
  const hands = mateDesignHands.derive(readsOfState(state), key);
  expect(hands.map(({ name, screen }) => ({ name, screen }))).toEqual([
    { name: "Your Mate", screen: "home.html" },
    { name: "Ana", screen: "parts/button.html" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/mateDesignHands.ts | if (!inWorkspace.startsWith(folder)) return null; → if (!inWorkspace.includes(folder)) return null;
it("PJ-DESIGNSCREEN: A file of the same folder in another copy of the code is no screen of the workspace's design", () => {
  expect(
    designScreenOf("/var/www/.leases/one/app/design/checkout/home.html", key.path, key.root),
  ).toBeNull();
  expect(designScreenOf("/var/www/app/design/checkout/home.html", key.path, key.root)).toBe(
    "home.html",
  );
  expect(designScreenOf("./app/design/checkout/theme.css", key.path, key.root)).toBe("theme.css");
});
