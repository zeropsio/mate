import { EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { initialContainer, initialEnvironment } from "../../zerops/environments/index.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { mateLinkScope } from "../families/mateLink.ts";
import { mateFeedId, mateFeedScope } from "../families/mateFeeds.ts";
import { makeAccountStore } from "../store.ts";
import { mateSignIn } from "./mateSignIn.ts";

// witness: packages/client-runtime/src/data/projections/mateSignIn.ts | const environmentId = linkedEnvironment(read, key) ?? overview?.identity?.environmentId; → const environmentId = overview?.identity?.environmentId;
it("PJ176: A linked Mate's live provider state answers sign-in before HQ has relayed the environment", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const projectId = "wren";
  const viewer = ZeropsUserId.make("owner");
  const environmentId = EnvironmentId.make("wren-environment");
  const target = "wren:zcp";
  const authKey = { family: "mateAgentAuth", environmentId, input: {} } as const;
  const read = store.data.project(mateSignIn, { orgId, projectId, viewer });
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [],
      ungrouped: [{ projectId, name: "Wren", mate: { face: "" } }],
    },
    person: {
      entry: "operates",
      mine: true,
      ownerUserId: viewer,
      unseen: null,
      waitsOnViewer: false,
    },
  });
  expect(registry.get(read)).toEqual({ kind: "unknown" });
  store.dispatch({
    kind: "rows",
    scope: mateLinkScope(projectId),
    generation: 0,
    method: "read",
    via: "mate-direct",
    rows: [
      {
        family: "mateLink",
        id: target,
        revision: { kind: "mate-link", sequence: 1 },
        value: {
          key: target,
          orgId,
          projectId,
          shown: true,
          watched: true,
          origin: "https://wren.test",
          environment: {
            ...initialEnvironment({ record: environmentId }),
            credential: {
              kind: "held",
              environmentId,
              installed: true,
              staleBlock: false,
              rereading: null,
            },
          },
          container: initialContainer(),
        },
      },
    ],
  });
  const scope = mateFeedScope(authKey);
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  const generation = store.state().streams.get(scope)?.generation ?? 0;
  const id = mateFeedId(authKey);
  store.dispatch({ kind: "baseline-begin", scope, generation });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation,
    members: [id],
    via: "mate-direct",
    rows: [
      {
        family: "mateAgentAuth",
        id,
        revision: { kind: "mate-link", sequence: 1 },
        value: {
          observedAtMs: 0,
          snapshot: {
            available: true,
            agents: [
              {
                agentId: "claude-code",
                state: "authorized",
                providerAuth: "authenticated",
                credPresent: true,
                flagOAuth: true,
                flagToken: false,
              },
            ],
          },
        },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  expect(registry.get(read)).toMatchObject({
    kind: "signed-in-outside-mate",
    need: "outside-mate",
    canSignIn: true,
    replace: ["claude-code"],
  });
  store.close();
  registry.dispose();
});
