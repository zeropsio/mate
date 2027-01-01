import type { MateHealth } from "@t3tools/contracts";
import { EnvironmentId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import type { HqBirth } from "../../zerops/hq/client.ts";
import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { hqMateDetailScope } from "../families/hqMateDetail.ts";
import { mateSummaryHealthOf } from "../families/hqNavigation.ts";
import { emptyAccount, linkKeys, type AccountState, type StreamKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import {
  initialContainer,
  probeCadence,
  transitionContainer,
} from "../../zerops/environments/index.ts";
import { hqMateLink } from "./hqMates.ts";
import { mateRecovery } from "./mateRecovery.ts";
import { mateOutsideHq, mateRestartsAtZerops } from "./mateRestart.ts";

const key = { orgId: ORG, projectId: "p", serviceId: "s" };

// witness: packages/client-runtime/src/data/projections/mateRecovery.ts | const linked = read.derived(hqMatePresence, key)?.online === true; → const linked = false;
it("PJ112: A Mate HQ says is linked is never said to have failed because Zerops marks its service FAILED, and one with no link is offered its restart; breaks: a working Mate's page hides its conversation behind \"couldn't restart\" (2026-11-20, 16 Mates)", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({
    projects: [{ id: "p" }],
    services: [{ id: "s", projectId: "p", status: "FAILED" }],
    running: [
      {
        id: "failed-restart",
        projectId: "p",
        serviceStackIds: ["s"],
        actionName: "stack.restart",
        status: "FAILED",
      },
    ],
  }).forEach(store.dispatch);
  const linked = (online: boolean) =>
    seedHqNavigation(store, ORG, {
      mates: { p: { presence: { online, since: "2026-11-20T20:04:30Z", overview: "none" } } },
    });
  const read = () => registry.get(store.data.project(mateRecovery, key));

  linked(true);
  expect(read().status).toBe("FAILED");
  expect(read().lifecycle).toBeUndefined();

  linked(false);
  expect(read().lifecycle?.state).toBe("failed");
  expect(read().lifecycle?.actions).toContain("restart");
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/mateRestart.ts | if (read.coverage(scope) !== "complete") return false; →
it("PJ-OUTSIDEHQ: Only a project HQ's whole placement leaves out, or holds as no Mate, is restarted past HQ; breaks: a Mate restarted while the menu still loads is restarted at Zerops, where no other window sees it", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const outside = (projectId: string) =>
    mateOutsideHq.derive(readsOfState(store.state()), { orgId: ORG, projectId });
  expect(outside("p")).toBe(false);
  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        {
          id: "app",
          name: "Shop",
          births: [],
          environments: [],
          projects: [
            { projectId: "p", name: "Rook", kind: "mate", mate: { face: "sky" } },
            { projectId: "live", name: "Live", kind: "production" },
          ],
        },
      ],
    } as never,
  });
  expect(["p", "live", "elsewhere"].map(outside)).toEqual([false, true, true]);
});

// witness: packages/client-runtime/src/data/projections/mateRestart.ts | read.derived(hqWritesAway, orgId) !== null || → false ||
it("PJ-RESTARTAWAY: While HQ is away a Mate's running computer is restarted at Zerops, and a failed or unread one, or any while HQ answers or still restarts it, by HQ; breaks: a hanging Mate cannot be restarted in an HQ outage, or is restarted twice over HQ's own restart", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const seed = (operation?: object) =>
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [],
        ungrouped: [
          { projectId: "p", name: "Rook", kind: "mate", mate: { face: "sky" }, operation },
        ],
      } as never,
      served: { p: { serviceId: "runs" } },
    });
  seed();
  liveZerops({
    projects: [{ id: "p" }],
    services: [
      { id: "runs", projectId: "p", name: "zcp", base: "zcp@1", status: "ACTIVE" },
      { id: "failed", projectId: "p", name: "zcp", base: "zcp@1", status: "ACTION_FAILED" },
    ],
    running: [],
  }).forEach(store.dispatch);
  const atZerops = () =>
    ["runs", "failed", "unread"].map((serviceId) =>
      mateRestartsAtZerops.derive(readsOfState(store.state()), {
        orgId: ORG,
        projectId: "p",
        serviceId,
      }),
    );
  const lost = () =>
    store.dispatch({
      kind: "stream",
      key: linkKeys.hq(ORG),
      now: 1_000,
      event: { kind: "fault", fault: { outcome: "transient", message: "reset" }, jitter: 0 },
    });
  expect(atZerops()).toEqual([false, false, false]);
  lost();
  expect(atZerops()).toEqual([true, false, false]);
  seed({
    ...{ id: "o", kind: "mate_restart", phase: "restarting" },
    ...{ at: "2026-11-20T20:04:30Z", acceptedAt: "2026-11-20T20:04:30Z" },
  });
  lost();
  expect(atZerops()).toEqual([false, false, false]);
});

// witness: packages/client-runtime/src/data/projections/mateRecovery.ts | read.derived(hqMateLink, key), → null,
it("PJ-LATESTOP: A Mate HQ says is linked is not said to be stopped while Zerops still lists its container stopped, and one with no link is; breaks: the page of a Mate somebody just started offers its Start for a minute more", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({
    projects: [{ id: "p" }],
    services: [{ id: "s", projectId: "p", status: "STOPPED" }],
    running: [],
  }).forEach(store.dispatch);
  const said = (online: boolean) => {
    seedHqNavigation(store, ORG, {
      mates: { p: { presence: { online, since: "2026-11-20T20:04:30Z", overview: "none" } } },
    });
    return registry.get(store.data.project(mateRecovery, key)).stop;
  };
  expect(said(true)).toBeUndefined();
  expect(said(false)).toBe("stopped");
  registry.dispose();
});

// witness: packages/client-runtime/src/zerops/environments/containerMachine.ts | if (machine.hq === "coming" || platformSaysDown(machine)) return { kind: "none" }; → if (platformSaysDown(machine)) return { kind: "none" };
it("PJ148: A new Mate's container is not read while HQ holds its birth open with no link, and is read once as HQ says it linked; breaks: the page fills with failed requests for the minutes its container starts", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const link = () => registry.get(store.data.project(hqMateLink, { orgId: ORG, projectId: "p" }));
  const now = { wall: 1_000, mono: 1_000 };
  const hear = (machine: ReturnType<typeof initialContainer>) =>
    transitionContainer(machine, { type: "HQ", presence: link() }, { now, watched: true });
  const birth: HqBirth = {
    id: "b",
    projectId: "p",
    face: "rose:seal",
    madeBy: "ada",
    intent: {
      projectName: "Shop - Ada",
      recipe: { kind: "none" },
      agents: ["codex"],
      standUp: false,
      automated: false,
      placement: { role: "dev", name: "Ada", chief: false },
      location: null,
      userRoles: [],
    },
    operation: {
      kind: "birth",
      phase: "accepted",
      acceptedAt: "2026-11-23T21:48:31Z",
      at: "2026-11-23T21:48:31Z",
    },
    state: "running",
    offers: ["delete"],
  };
  const app = { id: "a", name: "Shop", projects: [] };

  seedHqNavigation(store, ORG, {
    structure: { apps: [{ ...app, births: [birth] }], ungrouped: [] },
  });
  const coming = hear(initialContainer());
  expect(probeCadence(coming.state, true)).toEqual({ kind: "none" });

  seedHqNavigation(store, ORG, {
    structure: {
      apps: [
        {
          ...app,
          projects: [
            { projectId: "p", name: "Shop - Ada", kind: "mate", mate: { face: "rose:seal" } },
          ],
          births: [],
        },
      ],
      ungrouped: [],
    },
    mates: { p: { presence: { online: true, since: "2026-11-23T21:50:39Z", overview: "none" } } },
  });
  expect(hear(coming.state).effects.map((effect) => effect.kind)).toContain("probe");
  registry.dispose();
});

const diskHealth: MateHealth = {
  source: { environmentId: EnvironmentId.make("env"), epoch: 1, incarnation: "run", revision: 7 },
  sampledAt: "2026-12-11T00:00:00.000Z",
  evidence: {
    status: "strained",
    severity: "critical",
    resources: ["disk"],
    memory: null,
    io: null,
    disk: { free: 0, total: 1024 },
    unavailable: [],
  },
};
const relayedHealth = hqMateDetailScope(ORG, "p");
const stream = (key: StreamKey, event: StreamEvent): AccountInput => ({
  kind: "stream",
  key,
  now: 0,
  event,
});
/** HQ relays the Mate's health in its summary on its `mate-detail`, live or as it stored it. */
const healthRelayed = (healthState: "live" | "stored"): AccountInput => ({
  kind: "delivery",
  via: "hq-stream",
  scopes: [{ scope: relayedHealth, generation: 1 }],
  reset: true,
  rows: [
    {
      family: "hqMateDetail",
      id: "p",
      revision: { kind: "hq", incarnation: "scope", revision: healthState === "live" ? 1 : 2 },
      value: {
        parts: { everSignedIn: {} },
        inventory: { work: null },
        stage: null,
        health: mateSummaryHealthOf({
          identity: {},
          main: null,
          threads: null,
          conversations: null,
          crew: null,
          logins: null,
          presence: {
            online: healthState === "live",
            since: "2026-12-11T00:00:00Z",
            overview: "none",
          },
          health: diskHealth,
          healthState,
          attention: null,
          attentionState: "none",
        }),
      },
    } as Row,
  ],
  removals: [],
});

// witness: packages/client-runtime/src/data/projections/mateRecovery.ts | !live && health?.evidence.status === "strained" && health.evidence.resources.includes("disk"); → false;
it("PJ-DISKHEALTH: A Mate HQ no longer hears is said to have a full disk from its own last health in its detail, and one HQ hears is not (its health banner says it); breaks: every open reads Zerops usage to say a disk is full", () => {
  const opened = (healthState: "live" | "stored"): AccountState =>
    [
      stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
      stream(linkKeys.hq(ORG), { kind: "handshake" }),
      stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
      stream(relayedHealth, { kind: "demand", demanded: true }),
      stream(relayedHealth, { kind: "attempt" }),
      stream(relayedHealth, { kind: "handshake" }),
      healthRelayed(healthState),
    ].reduce((state, input) => reduceAccount(state, input).state, emptyAccount);
  const diskFull = (state: AccountState) => mateRecovery.derive(readsOfState(state), key).diskFull;

  expect(diskFull(opened("stored"))).toBe(true);
  expect(diskFull(opened("live"))).toBe(false);
});
