import { EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import { initialContainer, initialEnvironment } from "../../zerops/environments/index.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { mateLinkScope } from "../families/mateLink.ts";
import { mateFeedId, mateFeedScope } from "../families/mateFeeds.ts";
import { makeAccountStore } from "../store.ts";
import { mateSignIn } from "./mate/mateSignIn.ts";

const environmentId = EnvironmentId.make("wren-environment");
const mate = {
  presence: { online: true, since: "2026-12-05T09:00:00Z", overview: "live" },
  identity: {
    environmentId,
    serverVersion: "0.16.400",
    signIn: "needed",
    runsWithoutSignIn: false,
  },
  logins: {},
} as const;

// witness: packages/client-runtime/src/data/projections/mate/mateSignIn.ts | signingIn, → signingIn: false,
it("PJ212: The live login reports progress once the Mate's overview says it needs sign-in", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const projectId = "wren";
  const viewer = ZeropsUserId.make("owner");
  const target = "wren:zcp";
  const authKey = { family: "mateAgentAuth", environmentId, input: {} } as const;
  const read = store.data.project(mateSignIn, { orgId, projectId, viewer });
  const placement = {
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
  } as const;
  seedHqNavigation(store, orgId, placement);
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
                authorizedBy: { subject: viewer },
                login: { phase: "awaiting-browser", startedAt: DateTime.makeUnsafe(0) },
              },
            ],
          },
        },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
  expect(registry.get(read)).toEqual({ kind: "unknown" });
  seedHqNavigation(store, orgId, { ...placement, mates: { [projectId]: mate } });
  expect(registry.get(read)).toMatchObject({
    kind: "signing-in",
    need: "first-sign-in",
    canSignIn: true,
  });
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/mateSignIn.ts | mine: person?.mine, → mine: person?.mine || mate?.madeBy === key.viewer,
it("PJ213: A Mate with no HQ owner waits on nobody even when its maker can sign in", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const projectId = "wren";
  const viewer = ZeropsUserId.make("maker");
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [],
      ungrouped: [{ projectId, name: "Wren", mate: { face: "", madeBy: viewer } }],
    },
    mates: { [projectId]: mate },
    person: {
      entry: "operates",
      ownerUserId: null,
      mine: false,
      unseen: null,
      waitsOnViewer: false,
    },
  });
  const read = store.data.project(mateSignIn, { orgId, projectId, viewer });
  expect(registry.get(read)).toMatchObject({
    kind: "needs-sign-in",
    canSignIn: true,
    waitsOnViewer: false,
  });
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/mateSignIn.ts | mate?.keyRefused === true || mate?.elsewhereSince !== undefined → mate?.elsewhereSince !== undefined
it("PJ-KEYNOSIGNIN: A Mate whose key Zerops refused does not ask for a sign-in; breaks: the menu and Home say Needs sign-in while its page says Zerops refused its key", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const orgId = "org";
  const projectId = "wren";
  const viewer = ZeropsUserId.make("owner");
  const kindOf = (refused: { keyRefused?: true }) => {
    seedHqNavigation(store, orgId, {
      structure: {
        apps: [],
        ungrouped: [{ projectId, name: "Wren", mate: { face: "", madeBy: viewer, ...refused } }],
      },
      mates: { [projectId]: mate },
      person: {
        entry: "operates",
        ownerUserId: viewer,
        mine: true,
        unseen: null,
        waitsOnViewer: true,
      },
    });
    return registry.get(store.data.project(mateSignIn, { orgId, projectId, viewer })).kind;
  };
  expect([kindOf({}), kindOf({ keyRefused: true })]).toEqual(["needs-sign-in", "unknown"]);
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mate/mateSignIn.ts | mate?.keyRefused === true || mate?.elsewhereSince !== undefined → mate?.keyRefused === true
it("PJ-MOVEDNOSIGNIN: A Mate another organization has asks nobody here for a sign-in; breaks: its owner is told to sign it in where they no longer reach it", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const viewer = ZeropsUserId.make("owner");
  seedHqNavigation(store, "org", {
    structure: {
      apps: [],
      ungrouped: [
        {
          projectId: "wren",
          name: "Wren",
          mate: { face: "", madeBy: viewer, elsewhereSince: "2026-12-30T10:00:00.000Z" },
        },
      ],
    },
    mates: { wren: mate },
    person: {
      entry: "operates",
      ownerUserId: viewer,
      mine: true,
      unseen: null,
      waitsOnViewer: true,
    },
  });
  const read = store.data.project(mateSignIn, { orgId: "org", projectId: "wren", viewer });
  expect(registry.get(read).kind).toBe("unknown");
  store.close();
  registry.dispose();
});
