import { expect, it } from "@effect/vitest";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as TestClock from "effect/testing/TestClock";
import { AtomRegistry } from "effect/reactivity";
import { EnvironmentId, ZeropsUserId } from "@t3tools/contracts";

import type { DetailDemand } from "../demand.ts";
import { fixtureOrganization, graceOver } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { fixtureWire, settle, type WireRequest } from "../__fixtures__/zeropsWire.ts";
import { memberProjectRolesFamily } from "../families/memberProjectRoles.ts";
import { ROUTINGS_AHEAD } from "../families/publicRouting.ts";
import { followAccessChanges } from "../accountRuntime/accessChanges.ts";
import { makeAccountRuntime } from "../accountRuntime/accountRuntime.ts";
import type { DoorRequest } from "../accountRuntime/environments.ts";
import { detailScopeOf } from "../demand.ts";
import { followingProcess, processScope, runningScope } from "../families/process.ts";
import { projectsScope, ROUTE_PROJECT } from "../families/project.ts";
import {
  PROJECT_SERVICES,
  PROJECTS_SERVICES,
  projectServicesScope,
  ROUTE_SERVICES,
  serviceDemand,
} from "../families/service.ts";
import { serviceVariablesScope } from "../families/serviceVariables.ts";
import { hqAppsScope } from "../families/hqNavigation.ts";
import { linkKeys, type LinkKey, type ScopeKey } from "../model.ts";
import { mateArrival } from "../projections/mateArrival.ts";
import { mateRecovery } from "../projections/mateRecovery.ts";
import { platformMembership } from "../projections/platformCapabilities.ts";
import { platformInventory } from "../projections/platformInventory.ts";
import { zeropsSilent } from "../projections/zeropsSilent.ts";
import { projectsGrants } from "../projections/projectGrants.ts";
import { organizationMembers } from "../projections/sampled.ts";
import { projectServices, projectsServices } from "../projections/services.ts";
import { organizationProjects } from "../projections/projects.ts";
import { accountReadsAtom } from "../reads.ts";
import { factOf, streamOf } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent, StreamFault } from "../streamMachine.ts";
import { superviseLink } from "../supervisor.ts";
import { holdMateComputers } from "../mateComputers.ts";
import { mateRow } from "../projections/mate/index.ts";
import type { ZeropsUser } from "../../zerops/api/account.ts";
import { AccountEpoch } from "../../zerops/data/types.ts";
import { ZeropsApiError } from "../../zerops/errors.ts";
import { zeropsNavigationLink } from "./zerops.ts";
import { makeZeropsWire, type ZeropsWireClient } from "./zeropsWire.ts";

const ORG = "v1";
const PROJECT_SEARCH = "/project/search";
const SERVICE_SEARCH = "/service-stack/search";
const PROCESS_SEARCH = "/process/search";
const CLIENT_USER_SEARCH = "/client-user/search";

type Answer = (request: WireRequest) => Effect.Effect<unknown, StreamFault>;

/** Zerops as the organization's link meets it: every registration accepted, every list as `listed` says. */
const platform =
  (
    listed: (path: string) => {
      readonly items: ReadonlyArray<unknown>;
      readonly totalHits?: number;
    },
    get: (path: string) => { readonly status: number; readonly body: unknown } = () => ({
      status: 403,
      body: null,
    }),
  ): Answer =>
  (request) =>
    request.method === "GET"
      ? Effect.succeed(get(request.path))
      : request.body?.wsOutputType === "updateStream"
        ? Effect.succeed({ success: true })
        : Effect.succeed(listed(request.path));

/** The organization's link running under its supervisor. */
const running = (
  store: AccountStore,
  fixture: ReturnType<typeof fixtureWire>,
  verifiedUser?: ZeropsUser,
) =>
  Effect.gen(function* () {
    let subscription = 0;
    const link = zeropsNavigationLink({
      orgId: ORG,
      wire: fixture.wire,
      store,
      verifiedUser,
      makeId: () => `v-subscription-${(subscription += 1)}`,
    });
    const supervisor = yield* superviseLink({ ...link, store, repairSession: Effect.void });
    const fiber = yield* Effect.forkChild(supervisor.run);
    yield* settle;
    return { fiber, link };
  });

/** The link's socket breaks, and its next attempt opens once its retry is due. */
const reopened = (store: AccountStore, fixture: ReturnType<typeof fixtureWire>) =>
  Effect.gen(function* () {
    yield* fixture.drop({ outcome: "transient", message: "v-socket-closed" });
    yield* settle;
    const next = store.state().streams.get(linkKeys.zerops(ORG))?.next;
    yield* TestClock.adjust(next?.kind === "retry" ? next.at : 0);
    yield* settle;
  });

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | if (updatePreview(routedProject ?? shownProject)) return listingsChanged(); → if (updatePreview(routedProject)) return listingsChanged();
it.effect(
  "AD124: Opening a Mate by its project starts its door exchange while HQ navigation and the organization's searches are pending; breaks: no door request goes out before either answers.",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const organization = fixtureOrganization(ORG);
      const fixture = fixtureWire((request) => {
        switch (request.path) {
          case PROJECT_SEARCH:
          case "/service-stack/search":
            return Effect.never;
          case "/project/v33":
            return Effect.succeed({
              status: 200,
              body: {
                id: "v33",
                name: "Shop",
                clientId: ORG,
                status: "ACTIVE",
                publicZone: "shop.prg1-zerops.zone",
                zeropsSubdomainHost: "shop",
              },
            });
          case "/project/v33/service-stack?limit=500":
            return Effect.succeed({
              status: 200,
              body: {
                list: [
                  {
                    id: "v243",
                    name: "renamed",
                    status: "ACTIVE",
                    base: "zcp@1",
                    subdomainAccess: true,
                    ports: [{ port: 8080 }],
                  },
                ],
              },
            });
          default:
            return platform(() => ({ items: [] }))(request);
        }
      });
      const { fiber, link } = yield* running(store, fixture);
      registry.set(accountReadsAtom, {
        data: store.data,
        organization,
        demandDetail: link.demandDetail,
        renewHeld: () => {},
      });

      let door: DoorRequest | undefined;
      const idle = () => () => {};
      const account = yield* makeAccountRuntime({
        account: { account: organization.account, epoch: AccountEpoch.make(1) },
        signals: { hidden: () => false, online: () => true, listen: idle },
        atomRegistry: registry,
        store,
        environments: {
          clock: { now: () => ({ wall: 0, mono: 0 }), random: () => 0.5, setTimer: idle },
          door: {
            exchange: (request) => {
              door = request;
              return new Promise(() => {});
            },
            readDescriptor: () => new Promise(() => {}),
            retryLink: () => {},
            remove: () => {},
            park: () => {},
            unpark: () => {},
          },
          probe: async () => ({ reading: { kind: "unreachable" }, sentAt: { wall: 0, mono: 0 } }),
          readInitAt: async () => null,
          intents: { read: () => null, write: () => {} },
          catalog: { listen: idle },
          hqIndex: { projectOf: () => null, addressOf: () => null, subscribe: idle },
        },
      });
      account.environments.setActiveOrganization(ORG);
      const release = account.environments.holdOnScreen("v33");
      yield* TestClock.adjust(1_000);
      yield* settle;
      release();
      yield* account.close("application-close");
      yield* Fiber.interrupt(fiber);
      store.close();
      registry.dispose();

      expect(fixture.requests.some(({ path }) => path === PROJECT_SEARCH)).toBe(true);
      expect(door).toMatchObject({
        projectId: "v33",
        organizationId: ORG,
        origin: "https://renamed-shop-8080.prg1.zerops.app",
      });
      expect(
        fixture.requests.filter(({ path }) => path === "/project/v33/service-stack?limit=500"),
      ).toHaveLength(1);
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | askRouteTicket(routedProject); → askRouteTicket(rows.length > 0 ? routedProject : null);
it.effect(
  "AD-LOAD-TICKET: A load's route asks HQ for its Mate's ticket as soon as HQ's index names the route's project, before the platform's reads of that project answer, and once; breaks: every load asks for its ticket only after the reads that compute the Mate's address, or asks again as the route is judged again.",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const organization = fixtureOrganization(ORG);
      const fixture = fixtureWire(
        (request) =>
          request.path.startsWith("/project/v33")
            ? Effect.never
            : platform(() => ({ items: [] }))(request),
        { opening: Effect.never },
      );
      const { fiber, link } = yield* running(store, fixture);
      registry.set(accountReadsAtom, {
        data: store.data,
        organization,
        demandDetail: link.demandDetail,
        renewHeld: () => {},
      });

      const route = EnvironmentId.make("env-shop");
      const primed: Array<{ readonly orgId: string; readonly projectId: string }> = [];
      let door: DoorRequest | undefined;
      const idle = () => () => {};
      const account = yield* makeAccountRuntime({
        account: { account: organization.account, epoch: AccountEpoch.make(1) },
        signals: { hidden: () => false, online: () => true, listen: idle },
        atomRegistry: registry,
        store,
        environments: {
          clock: { now: () => ({ wall: 0, mono: 0 }), random: () => 0.5, setTimer: idle },
          door: {
            exchange: (request) => {
              door = request;
              return new Promise(() => {});
            },
            readDescriptor: () => new Promise(() => {}),
            retryLink: () => {},
            remove: () => {},
            park: () => {},
            unpark: () => {},
            primeTicket: (mate) => {
              primed.push(mate);
              return Promise.resolve(null);
            },
          },
          probe: async () => ({ reading: { kind: "unreachable" }, sentAt: { wall: 0, mono: 0 } }),
          readInitAt: async () => null,
          intents: { read: () => null, write: () => {} },
          catalog: { listen: idle },
          route: () => route,
          hqIndex: {
            projectOf: (id) => (id === route ? "v33" : null),
            addressOf: () => null,
            subscribe: idle,
          },
        },
      });
      account.environments.setActiveOrganization(ORG);
      yield* TestClock.adjust(1_000);
      yield* settle;
      // The route is judged again: nothing more is asked.
      account.environments.holdOnScreen("v33")();
      account.environments.setRoute(route);
      account.environments.setRoute(null);
      account.environments.setRoute(route);
      yield* settle;
      yield* account.close("application-close");
      yield* Fiber.interrupt(fiber);
      store.close();
      registry.dispose();

      expect(fixture.requests.some(({ path }) => path === "/project/v33")).toBe(true);
      expect(door).toBeUndefined();
      expect(primed).toEqual([{ orgId: ORG, projectId: "v33" }]);
    }),
);

const SHOP = { origin: "https://mate-shop.prg1.zerops.app", serviceId: "s33" };
type Named = typeof SHOP | null;
/** A load or a press of v33's conversation: what its first dial asked, and Zerops by then. */
const loadedWith = (named: {
  readonly ticket: Promise<Named>;
  readonly atMenu: Named;
  readonly pressed?: true;
  /** The page before the Mate's conversation shows its project and lets it go as that one opens. */
  readonly shown?: true;
  /** HQ says the Mate runs; its door refuses it or never answers. */
  readonly runs?: "refused" | "unanswered";
}) =>
  Effect.gen(function* () {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    const organization = fixtureOrganization(ORG);
    const fixture = fixtureWire(
      platform(
        () => ({ items: [] }),
        (path) =>
          named.runs !== undefined && path === "/project/v33"
            ? { status: 200, body: { id: "v33", name: "Shop", clientId: ORG, status: "ACTIVE" } }
            : { status: 403, body: null },
      ),
      {
        opening: Effect.never,
      },
    );
    const { fiber, link } = yield* running(store, fixture);
    if (named.runs !== undefined) {
      seedHqNavigation(store, ORG, {
        structure: {
          apps: [],
          ungrouped: [{ projectId: "v33", name: "Shop", mate: { face: "" } }],
        },
        served: { v33: { serviceId: "zcp-v33", origin: SHOP.origin } },
        mates: {
          v33: { presence: { online: true, since: "2026-12-23T11:00:00Z", overview: "none" } },
        },
      });
    }
    const held: Array<DetailDemand> = [];
    registry.set(accountReadsAtom, {
      data: store.data,
      organization,
      demandDetail: (demand) => {
        const letGo = link.demandDetail(demand);
        held.push(demand);
        return () => {
          held.splice(held.indexOf(demand), 1);
          letGo();
        };
      },
      renewHeld: () => {},
    });

    const route = EnvironmentId.make("env-shop");
    let door: DoorRequest | undefined;
    let readsAtDoor: ReadonlyArray<string> = [];
    const idle = () => () => {};
    const account = yield* makeAccountRuntime({
      account: { account: organization.account, epoch: AccountEpoch.make(1) },
      signals: { hidden: () => false, online: () => true, listen: idle },
      atomRegistry: registry,
      store,
      environments: {
        clock: { now: () => ({ wall: 0, mono: 0 }), random: () => 0.5, setTimer: idle },
        door: {
          exchange: (request) => {
            door = request;
            readsAtDoor = fixture.requests.map(({ path }) => path);
            if (named.runs !== "refused") return new Promise(() => {});
            return Promise.resolve({
              ok: false,
              failure: { class: "refusal", reason: { kind: "version" } },
              descriptor: null,
            });
          },
          readDescriptor: () => new Promise(() => {}),
          retryLink: () => {},
          remove: () => {},
          park: () => {},
          unpark: () => {},
          primeTicket: () => named.ticket,
        },
        probe: async () => ({ reading: { kind: "unreachable" }, sentAt: { wall: 0, mono: 0 } }),
        readInitAt: async () => null,
        intents: { read: () => null, write: () => {} },
        catalog: { listen: idle },
        route: () => (named.pressed ? null : route),
        hqIndex: {
          projectOf: (id) => (id === route ? "v33" : null),
          addressOf: () => named.atMenu,
          subscribe: idle,
        },
      },
    });
    account.environments.setActiveOrganization(ORG);
    if (named.shown) {
      const letGo = account.environments.holdOnScreen("v33");
      yield* settle;
      letGo();
    }
    if (named.pressed) account.environments.setRoute(route);
    const heldAtPress = held.map(({ family, ownerId }) => `${family} ${ownerId}`);
    yield* TestClock.adjust(1_000);
    yield* settle;
    const readsBeforeClose = fixture.requests.map(({ path }) => path);
    const listsServices = held.some(({ listing }) => listing === PROJECT_SERVICES);
    yield* account.close("application-close");
    yield* Fiber.interrupt(fiber);
    store.close();
    registry.dispose();
    return { door, readsAtDoor, readsBeforeClose, heldAtPress, listsServices };
  });

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | && !previewWaits(projectId))) → ))
it.effect(
  "AD-TICKET-NAMES: A load finds its route's Mate from HQ's ticket answer — the project with the service it names, at the origin it names — and dials it before the platform's project and service reads, which wait for that Mate's socket; breaks: every load reads the project and its services from Zerops before the Mate's socket can open.",
  () =>
    Effect.gen(function* () {
      const { door, readsAtDoor, readsBeforeClose } = yield* loadedWith({
        ticket: Promise.resolve(SHOP),
        atMenu: null,
      });
      expect(door).toMatchObject({
        key: "v33:s33",
        projectId: "v33",
        organizationId: ORG,
        origin: "https://mate-shop.prg1.zerops.app",
      });
      expect(readsAtDoor.filter((path) => path.startsWith("/project/v33"))).toEqual([]);
      // The socket never connects here: the project waits unread.
      expect(readsBeforeClose.filter((path) => path.startsWith("/project/v33"))).toEqual([]);
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | namedBy(ports.hqIndex.addressOf(projectId)) ?? { → {
it.effect(
  "AD-MENU-NAMES: A load dials its route's Mate at the address HQ's menu says it is served at while the ticket is still asked; breaks: a conversation opened from a link waits for the ticket's answer before its socket is dialled.",
  () =>
    Effect.gen(function* () {
      const { door } = yield* loadedWith({ ticket: new Promise(() => {}), atMenu: SHOP });
      expect(door).toMatchObject({ key: "v33:s33", projectId: "v33", origin: SHOP.origin });
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | unnamedRoute = environmentId; → unnamedRoute = null;
it.effect(
  "AD-PRESS-NAMES: A Mate pressed before Zerops listed it is dialled at the address HQ's menu says, before Zerops's reads of its project answer; breaks: a press right after a load waits for Zerops's reads of the project before the Mate's ticket is asked.",
  () =>
    Effect.gen(function* () {
      const { door } = yield* loadedWith({
        ticket: new Promise(() => {}),
        atMenu: SHOP,
        pressed: true,
      });
      expect(door).toMatchObject({ key: "v33:s33", projectId: "v33", origin: SHOP.origin });
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | || !readsWait) return false; → ) return false;
it.effect(
  "AD-READ-KEPT: A Mate's conversation that takes the place of the page that read its project holds that project's reads from the same moment, its ticket still asked; breaks: a link to a project's Mate asks Zerops three times more whenever HQ's menu answers before Zerops.",
  () =>
    Effect.gen(function* () {
      const { heldAtPress } = yield* loadedWith({
        ticket: new Promise(() => {}),
        atMenu: null,
        shown: true,
        pressed: true,
      });
      expect([...new Set(heldAtPress)].toSorted()).toEqual(["project v33", "service v33"]);
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | (detail.needed || linkFailed(projectId)) → detail.needed
it.effect(
  "AD-LISTED-ON-FAILURE: An opened Mate HQ says runs has its project's own listing held only once its link failed; breaks: opening a running Mate searches Zerops twice for what HQ said, or a Mate whose address is off never says so.",
  () =>
    Effect.gen(function* () {
      const opened = { ticket: Promise.resolve(SHOP), atMenu: SHOP, pressed: true } as const;
      const waiting = yield* loadedWith({ ...opened, runs: "unanswered" });
      expect(waiting.door).toMatchObject({ projectId: "v33" });
      expect(waiting.listsServices).toBe(false);
      const refused = yield* loadedWith({ ...opened, runs: "refused" });
      expect(refused.listsServices).toBe(true);
    }),
);

// witness: packages/client-runtime/src/data/accountRuntime/environments.ts | machine.failuresSinceConnect > 0; → false;
it.effect(
  "AD-TICKET-SETTLES: The route's project waits for the Mate its load's ticket named only until that Mate's link settles on an event — a refused Mate has its project read at once, with no timer; breaks: a load whose named Mate is refused shows its project only after a fixed wait, or never.",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const organization = fixtureOrganization(ORG);
      const fixture = fixtureWire(
        platform(() => ({ items: [] })),
        {
          opening: Effect.never,
        },
      );
      const { fiber, link } = yield* running(store, fixture);
      registry.set(accountReadsAtom, {
        data: store.data,
        organization,
        demandDetail: link.demandDetail,
        renewHeld: () => {},
      });

      const route = EnvironmentId.make("env-shop");
      let door: DoorRequest | undefined;
      let readsAtDoor: ReadonlyArray<string> = [];
      const idle = () => () => {};
      const account = yield* makeAccountRuntime({
        account: { account: organization.account, epoch: AccountEpoch.make(1) },
        signals: { hidden: () => false, online: () => true, listen: idle },
        atomRegistry: registry,
        store,
        environments: {
          clock: { now: () => ({ wall: 0, mono: 0 }), random: () => 0.5, setTimer: idle },
          door: {
            exchange: (request) => {
              door = request;
              readsAtDoor = fixture.requests.map(({ path }) => path);
              return Promise.resolve({
                ok: false,
                failure: { class: "refusal", reason: { kind: "version" } },
                descriptor: null,
              });
            },
            readDescriptor: () => new Promise(() => {}),
            retryLink: () => {},
            remove: () => {},
            park: () => {},
            unpark: () => {},
            primeTicket: () =>
              Promise.resolve({ origin: "https://mate-shop.prg1.zerops.app", serviceId: "s33" }),
          },
          probe: async () => ({ reading: { kind: "unreachable" }, sentAt: { wall: 0, mono: 0 } }),
          readInitAt: async () => null,
          intents: { read: () => null, write: () => {} },
          catalog: { listen: idle },
          route: () => route,
          hqIndex: {
            projectOf: (id) => (id === route ? "v33" : null),
            addressOf: () => null,
            subscribe: idle,
          },
        },
      });
      account.environments.setActiveOrganization(ORG);
      yield* TestClock.adjust(1_000);
      yield* settle;
      const readsBeforeClose = fixture.requests.map(({ path }) => path);
      yield* account.close("application-close");
      yield* Fiber.interrupt(fiber);
      store.close();
      registry.dispose();

      expect(door).toMatchObject({
        key: "v33:s33",
        projectId: "v33",
        organizationId: ORG,
        origin: "https://mate-shop.prg1.zerops.app",
      });
      expect(readsAtDoor.filter((path) => path.startsWith("/project/v33"))).toEqual([]);
      // The Mate refused its exchange: its project is read, though no timer ever fires here.
      expect(readsBeforeClose.filter((path) => path.startsWith("/project/v33"))).not.toEqual([]);
    }),
);

// witness: packages/client-runtime/src/data/reads.ts | orgId === null ? undefined : get(account.data.project(platformMembership, orgId)).viewer; → orgId === null ? undefined : get.once(account.data.project(platformMembership, orgId)).viewer;
it.effect(
  "AD95: The first REST project roster uses the account's verified sign-in membership before the membership detail can answer; breaks: Shop is missing while the receiver opens.",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const account = {
        data: store.data,
        organization: fixtureOrganization(ORG),
        demandDetail: () => () => {},
        renewHeld: () => {},
      };
      registry.set(accountReadsAtom, account);
      expect(registry.get(accountReadsAtom)?.viewer).toBeUndefined();
      const receiver = yield* Deferred.make<void>();
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (path) =>
            path === `/client/${ORG}/project?limit=2000`
              ? {
                  status: 200,
                  body: {
                    total: 1,
                    list: [
                      { userRoles: [], id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE" },
                    ],
                  },
                }
              : { status: 403, body: null },
        ),
        {
          opening: Deferred.await(receiver),
        },
      );
      const { fiber, link } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      const release = link.demandDetail({ family: "organizationUser", ownerId: ORG });
      yield* TestClock.adjust(1_000);
      yield* settle;
      const inventory = store.data.project(platformInventory, {
        orgId: account.organization.organizationId,
        viewer: registry.get(accountReadsAtom)?.viewer,
      });
      expect(registry.get(inventory).projects).toMatchObject([{ id: "p1", name: "Shop" }]);
      release();
      yield* Fiber.interrupt(fiber);
      store.close();
      registry.dispose();
    }),
);

// witness: packages/client-runtime/src/data/reducer.ts | if (current.content.kind === "purged" && input.method === "push") return false; → if (current.content.kind === "purged" && input.method === "never") return false;
it.effect(
  "AD68: A project denied to the viewer comes back only from a later baseline that lists it, never from a push",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = { id: "v2", name: "v3", status: "ACTIVE", clientId: ORG, _version: 1 };
      let projects: ReadonlyArray<unknown> = [project];
      const fixture = fixtureWire(
        platform((path) => ({ items: path === PROJECT_SEARCH ? projects : [] })),
      );
      const { fiber } = yield* running(store, fixture);
      const inventory = () =>
        platformInventory.derive(readsOfState(store.state()), {
          orgId: ORG,
          viewer: { id: ORG, name: "v4", membershipId: "v5", roleCode: "ADMIN" },
        });
      expect(inventory().projects.map(({ id }) => id)).toEqual(["v2"]);

      // The project leaves the viewer's list and its owner refuses it: denied.
      projects = [];
      yield* fixture.push(fixture.subscription(PROJECT_SEARCH, "listStream"), {
        add: [],
        delete: ["v2"],
      });
      yield* settle;
      yield* reopened(store, fixture);
      expect(inventory().denied).toEqual(["v2"]);

      // A push of its row on the live socket says nothing of access returning.
      yield* fixture.push(fixture.subscription(PROJECT_SEARCH, "updateStream"), {
        update: [{ ...project, name: "v6", _version: 2 }],
      });
      yield* settle;
      expect(inventory().denied).toEqual(["v2"]);
      expect(inventory().projects).toEqual([]);

      // A baseline listing it again does.
      projects = [{ ...project, name: "v6", _version: 2 }];
      yield* reopened(store, fixture);
      expect(inventory().denied).toEqual([]);
      expect(inventory().projects.map(({ id, name }) => ({ id, name }))).toEqual([
        { id: "v2", name: "v6" },
      ]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | (totalHits !== undefined && totalHits > items.length) → (totalHits !== undefined && totalHits < items.length)
it.effect(
  "AD69: A baseline cut at the page limit is not complete: no member it did not reach is taken as gone",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = (id: string) => ({
        id,
        name: id,
        status: "ACTIVE",
        clientId: ORG,
        userRoles: [],
        _version: 1,
      });
      let projects: { readonly items: ReadonlyArray<unknown>; readonly totalHits?: number } = {
        items: [project("v4"), project("v5")],
      };
      const fixture = fixtureWire(
        platform((path) => (path === PROJECT_SEARCH ? projects : { items: [] })),
      );
      const { fiber } = yield* running(store, fixture);
      yield* settle;
      const listed = () => readsOfState(store.state()).members(projectsScope(ORG));
      expect(listed().ids.toSorted()).toEqual(["v4", "v5"]);

      // The next baseline reaches its page limit before v5.
      projects = { items: [project("v4")], totalHits: 2 };
      yield* reopened(store, fixture);
      expect(listed().coverage).not.toBe("complete");
      expect(listed().ids.toSorted()).toEqual(["v4", "v5"]);
      expect(readsOfState(store.state()).fact("project", "v5").kind).toBe("known");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/clientUser.ts | return viewer.kind === "known" && viewer.value.id === row.value.userId; → return viewer.kind === "known" && viewer.value.id !== row.value.userId;
it.effect(
  "AD70: A membership frame for the signed-in person reads their role and projects again, so after a demotion to No access their role reads No access and their projects none once that read answers",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const mate = {
        id: "v2",
        name: "v3",
        status: "ACTIVE",
        clientId: ORG,
        userRoles: [],
        _version: 1,
      };
      const now = { roleCode: "READ_ONLY", projects: [mate] as ReadonlyArray<unknown> };
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? now.projects : [] }),
          (path) =>
            path === "/user/info"
              ? {
                  status: 200,
                  body: {
                    id: "v4",
                    email: "v5@v6.test",
                    clientUserList: [
                      {
                        id: "v7",
                        clientId: ORG,
                        status: "ACTIVE",
                        roleCode: now.roleCode,
                        canCreateProjects: false,
                      },
                    ],
                  },
                }
              : path.startsWith(`/client/${ORG}/user/list`)
                ? { status: 200, body: { clientUserList: [{ id: "v7" }] } }
                : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationUser", ownerId: ORG });
      yield* settle;
      const standing = () => {
        const read = readsOfState(store.state());
        return {
          role: platformMembership.derive(read, ORG).viewer?.roleCode,
          projects: read.members(projectsScope(ORG)).ids,
        };
      };
      expect(standing()).toEqual({ role: "READ_ONLY", projects: ["v2"] });

      now.roleCode = "NO_ACCESS";
      now.projects = [];
      yield* fixture.push(fixture.subscription(CLIENT_USER_SEARCH, "updateStream"), {
        update: [
          { id: "v8", clientId: ORG, userId: "v4", roleCode: "NO_ACCESS", status: "ACTIVE" },
        ],
      });
      yield* settle;
      expect(standing()).toEqual({ role: "NO_ACCESS", projects: [] });
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | yield* acceptRows(scope, generation, rowsOf(family, items), { → store.dispatch({ kind: "rows", scope, generation, rows: rowsOf(family, items),
it.effect(
  "AD-INVITEDSEEN: A member the organization's list names by id alone reads the member list again, also when the row's own frame comes after it; breaks: a colleague's open Who has access goes on without the person just invited",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const invited = {
        id: "v8",
        clientId: ORG,
        userId: "v9",
        roleCode: "NO_ACCESS",
        status: "WAITING_AUTHORIZATION",
        _version: 1,
      };
      const now = { memberships: [] as ReadonlyArray<typeof invited> };
      const LIST = `/client/${ORG}/user/list`;
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === CLIENT_USER_SEARCH ? now.memberships : [] }),
          (path) =>
            path.startsWith(LIST)
              ? { status: 200, body: { clientUserList: [{ id: "v7" }] } }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationMembers", ownerId: ORG });
      yield* settle;
      const before = fixture.requests.length;

      now.memberships = [invited];
      yield* fixture.push(fixture.subscription(CLIENT_USER_SEARCH, "listStream"), { add: ["v8"] });
      yield* settle;
      yield* fixture.push(fixture.subscription(CLIENT_USER_SEARCH, "updateStream"), {
        update: [invited],
      });
      yield* settle;
      expect(
        fixture.requests.slice(before).filter(({ path }) => path.startsWith(LIST)),
      ).toHaveLength(1);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | followChanges(ownLeft, held, new Set(["organizationUser"])) → followChanges(ownLeft, held)
it.effect(
  "AD74: The person's own membership leaving the organization reads their membership alone, never the projects or the member list, so their access moves to none",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const own = {
        id: "v7",
        clientId: ORG,
        userId: "v4",
        roleCode: "BASIC_USER",
        status: "ACTIVE",
      };
      const now = { memberships: [own] as ReadonlyArray<typeof own> };
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === CLIENT_USER_SEARCH ? now.memberships : [] }),
          (path) =>
            path === "/user/info"
              ? {
                  status: 200,
                  body: {
                    id: "v4",
                    email: "v5@v6.test",
                    clientUserList: now.memberships.map(({ id, clientId, status, roleCode }) => ({
                      id,
                      clientId,
                      status,
                      roleCode,
                      canCreateProjects: false,
                    })),
                  },
                }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationUser", ownerId: ORG });
      yield* settle;
      const membership = () => platformMembership.derive(readsOfState(store.state()), ORG);
      expect(membership()).toMatchObject({ kind: "known", viewer: { roleCode: "BASIC_USER" } });

      // Zerops lets the membership go by its id alone: the row says nothing of whose it was.
      now.memberships = [];
      const before = fixture.requests.length;
      yield* fixture.push(fixture.subscription(CLIENT_USER_SEARCH, "listStream"), {
        add: [],
        delete: ["v7"],
      });
      yield* settle;
      expect(membership()).toEqual({ kind: "known", viewer: undefined });
      expect(fixture.requests.slice(before).map(({ path }) => path)).toEqual(["/user/info"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | Effect.tapError(() => → Effect.tapError((fault) => fault !== ACCESS_CHANGED ? Effect.void :
it.effect(
  "AD78: A membership its pushes keep fresh is read again under the next registration after the Zerops socket was lost, never on a cadence",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = (id: string) => ({
        id,
        name: id,
        status: "ACTIVE",
        clientId: ORG,
        _version: 1,
      });
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? ["v2"].map(project) : [] }),
          (path) =>
            path === "/user/info"
              ? {
                  status: 200,
                  body: {
                    id: "v4",
                    email: "v5@v6.test",
                    clientUserList: [
                      {
                        id: "v7",
                        clientId: ORG,
                        status: "ACTIVE",
                        roleCode: "BASIC_USER",
                        canCreateProjects: false,
                      },
                    ],
                  },
                }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationUser", ownerId: ORG });
      yield* settle;
      const userInfoReads = () =>
        fixture.requests.filter(({ path }) => path === "/user/info").length;
      expect(userInfoReads()).toBe(1);

      // At rest nothing reads the membership again.
      yield* TestClock.adjust(120_000);
      yield* settle;
      expect(userInfoReads()).toBe(1);

      // The socket was lost: Zerops replays nothing, so the next registration reads it once.
      yield* reopened(store, fixture);
      expect(fixture.opens()).toBe(2);
      expect(userInfoReads()).toBe(2);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | Effect.tapError(() => → Effect.tapError((fault) => fault === ACCESS_CHANGED ? Effect.void :
it.effect(
  "AD79: An attempt the adapter ends on a refusal of access has the person's membership read again by the next attempt, and no reading of their access is taken until it answers; breaks: the org role stays Basic user while Zerops says No access, so New project and the other role offers stay wrong, or one change is told to HQ twice",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = { id: "v2", name: "v3", status: "ACTIVE", clientId: ORG, _version: 1 };
      const now = { roleCode: "BASIC_USER" };
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? [project] : [] }),
          (path) =>
            path === "/user/info"
              ? {
                  status: 200,
                  body: {
                    id: "v4",
                    email: "v5@v6.test",
                    clientUserList: [
                      {
                        id: "v7",
                        clientId: ORG,
                        status: "ACTIVE",
                        roleCode: now.roleCode,
                        canCreateProjects: false,
                      },
                    ],
                  },
                }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationUser", ownerId: ORG });
      yield* settle;
      const membership = () => platformMembership.derive(readsOfState(store.state()), ORG);
      const reading = () =>
        readsOfState(store.state()).members(
          detailScopeOf(ORG, { family: "organizationUser", ownerId: ORG }),
        ).reading;
      expect(membership()).toMatchObject({ kind: "known", viewer: { roleCode: "BASIC_USER" } });

      // The person is demoted, and the project's delete comes before any frame of their own row:
      // its owner refuses it, which ends the attempt.
      now.roleCode = "NO_ACCESS";
      yield* fixture.push(fixture.subscription(PROJECT_SEARCH, "listStream"), {
        add: [],
        delete: ["v2"],
      });
      yield* settle;
      expect(reading()).toBe(true);

      // The next attempt reads the membership again.
      const next = store.state().streams.get(linkKeys.zerops(ORG))?.next;
      yield* TestClock.adjust(next?.kind === "retry" ? next.at : 0);
      yield* settle;
      expect(membership()).toMatchObject({ kind: "known", viewer: { roleCode: "NO_ACCESS" } });
      expect(reading()).toBe(false);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | return scope === projectsScope(orgId) ? "member" → return scope !== projectsScope(orgId) ? "member"
it.effect(
  "AD-VERIFY-ROSTER: If Zerops confirms a project that search missed, the account reports another project's role change once in either order",
  () =>
    Effect.gen(function* () {
      for (const first of ["verification", "role"]) {
        const registry = AtomRegistry.make();
        const store = makeAccountStore(registry);
        membershipInputs("BASIC_USER", false, 1, ORG).forEach(store.dispatch);
        const login = yield* Deferred.make<void>();
        const verified = yield* Deferred.make<void>();
        const p = { id: "p", name: "P", status: "ACTIVE", clientId: ORG, userRoles: [] };
        const q = { ...p, id: "q", name: "Q" };
        const answer = platform(
          (path) => ({ items: path === PROJECT_SEARCH ? [{ ...q, _version: 1 }] : [] }),
          () => ({ status: 200, body: { list: [p, q], total: 2 } }),
        );
        const fixture = fixtureWire(
          (request) =>
            request.path === "/project/p"
              ? Deferred.await(verified).pipe(Effect.as({ status: 200, body: p }))
              : answer(request),
          { opening: Deferred.await(login) },
        );
        const { fiber } = yield* running(store, fixture);
        registry.set(accountReadsAtom, {
          data: store.data,
          organization: fixtureOrganization(ORG),
          demandDetail: () => () => {},
          renewHeld: () => {},
        });
        const moves: Array<ReadonlyArray<string>> = [];
        const stop = followAccessChanges(registry, (projects) => void moves.push(projects));
        yield* Deferred.succeed(login, undefined);
        yield* settle;
        const confirm = Deferred.succeed(verified, undefined);
        const userRoles = [{ clientUserId: "member", roleCode: "READ_ONLY" }];
        const change = fixture.push(fixture.subscription(PROJECT_SEARCH, "updateStream"), {
          update: [{ ...q, _version: 2, userRoles }],
        });
        yield* first === "verification" ? confirm : change;
        yield* settle;
        expect(moves).toEqual([]);
        yield* first === "verification" ? change : confirm;
        yield* settle;
        expect(moves, first).toEqual([["q"]]);
        expect(organizationProjects.derive(readsOfState(store.state()), ORG).complete).toBe(true);
        stop();
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/reducer.ts | membership?.members.get(id) !== "absent-unverified" → !membership?.members.has(id)
it.effect(
  "AD-ROSTER-PLACEMENT: A project's own read settles only its pending departure, so a late answer cannot remove a project listed again",
  () =>
    Effect.gen(function* () {
      const p = { id: "p", name: "P", status: "ACTIVE", clientId: ORG };
      const elsewhere = { ...p, clientId: "other" };
      for (const [body, relisted, ids, unverified] of [
        [p, false, ["p"], []],
        [elsewhere, false, [], []],
        [elsewhere, true, ["p"], []],
        [{ ...p, clientId: null }, false, [], ["p"]],
        [{ ...p, id: "q" }, false, [], ["p"]],
      ] as const) {
        const store = makeAccountStore(AtomRegistry.make());
        const verified = yield* Deferred.make<void>();
        const answer = platform((path) => ({ items: path === PROJECT_SEARCH ? [p] : [] }));
        const fixture = fixtureWire((request) =>
          request.path === "/project/p"
            ? Deferred.await(verified).pipe(Effect.as({ status: 200, body }))
            : answer(request),
        );
        const { fiber } = yield* running(store, fixture);
        const list = fixture.subscription(PROJECT_SEARCH, "listStream");
        yield* fixture.push(list, { delete: ["p"] });
        yield* settle;
        if (relisted) {
          yield* fixture.push(list, { add: ["p"] });
          yield* settle;
        }
        yield* Deferred.succeed(verified, undefined);
        yield* settle;
        expect(readsOfState(store.state()).members(projectsScope(ORG))).toMatchObject({
          ids,
          unverified,
        });
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (!(yield* verifyAbsence(scope, id))) continue; → if (!(yield* verifyAbsence(scope, id)) || index < ids.length - 1) continue;
it.effect(
  "AD76: Members gone from a scope are verified by id until the first refusal of access; the rest are withheld without a read and the attempt ends once",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = (id: string) => ({
        id,
        name: id,
        status: "ACTIVE",
        clientId: ORG,
        _version: 1,
      });
      const fixture = fixtureWire(
        platform((path) => ({
          items: path === PROJECT_SEARCH ? ["v2", "v3", "v4"].map(project) : [],
        })),
      );
      const { fiber } = yield* running(store, fixture);
      const before = fixture.requests.length;

      // The person loses the three projects at once: Zerops lists them gone, and refuses each.
      yield* fixture.push(fixture.subscription(PROJECT_SEARCH, "listStream"), {
        add: [],
        delete: ["v2", "v3", "v4"],
      });
      yield* settle;
      const reads = fixture.requests.slice(before).filter(({ method }) => method === "GET");
      expect(reads.map(({ path }) => path)).toEqual(["/project/v2"]);
      const facts = readsOfState(store.state());
      for (const id of ["v2", "v3", "v4"])
        expect(facts.fact("project", id), id).toMatchObject({ kind: "withheld", reason: "denied" });
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | "kept", → "ends",
it.effect(
  "AD77: A refusal of access found verifying the absences of an attempt's own registration baselines does not end that attempt",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      let projects: ReadonlyArray<unknown> = [
        { id: "v2", name: "v3", status: "ACTIVE", clientId: ORG, _version: 1 },
      ];
      const fixture = fixtureWire(
        platform((path) => ({ items: path === PROJECT_SEARCH ? projects : [] })),
      );
      const { fiber } = yield* running(store, fixture);

      // The next attempt's registration lists the project no more, and its owner refuses it.
      projects = [];
      yield* reopened(store, fixture);
      expect(readsOfState(store.state()).fact("project", "v2")).toMatchObject({
        kind: "withheld",
        reason: "denied",
      });
      expect(store.state().streams.get(linkKeys.zerops(ORG))?.phase).toBe("live");
      expect(fixture.opens()).toBe(2);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | const asked = ids.filter((id) => !resolving.has(keyOf(id))); → const asked = ids.filter((id) => resolving.has(keyOf(id)));
it.effect(
  "AD82: A member listed again while its row is still being read is not read a second time; once that read answered, the row is held; breaks: every repeated listing of a new process or project sends the same search again at once",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const processRow = {
        id: "v-p1",
        projectId: "v2",
        status: "RUNNING",
        actionName: "v3",
        created: "2026-01-01T00:00:00Z",
        _version: 1,
      };
      const byId = (request: WireRequest) =>
        request.path === "/process/search" &&
        Array.isArray(request.body?.search) &&
        request.body.search.some(
          (filter: unknown) =>
            typeof filter === "object" &&
            filter !== null &&
            "name" in filter &&
            filter.name === "id" &&
            "operator" in filter &&
            filter.operator === "in",
        );
      const answered = yield* Deferred.make<unknown>();
      const listed = platform(() => ({ items: [] }));
      const fixture = fixtureWire((request) =>
        byId(request) ? Deferred.await(answered) : listed(request),
      );
      const { fiber } = yield* running(store, fixture);

      // Zerops lists the new process twice before the read of its row answers.
      const listing = fixture.subscription("/process/search", "listStream");
      yield* fixture.push(listing, { add: ["v-p1"] });
      yield* fixture.push(listing, { add: ["v-p1"] });
      yield* settle;
      const reads = fixture.requests.filter(byId);
      expect(reads.map(({ body }) => body?.search)).toEqual([
        expect.arrayContaining([{ name: "id", operator: "in", value: ["v-p1"] }]),
      ]);

      yield* Deferred.succeed(answered, { items: [processRow] });
      yield* settle;
      expect(factOf(store.state(), "process", "v-p1")?.content).toEqual({
        kind: "value",
        value: {
          id: "v-p1",
          projectId: "v2",
          serviceStackIds: [],
          status: "RUNNING",
          actionName: "v3",
          created: "2026-01-01T00:00:00Z",
        },
      });
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/clientUser.ts | held.roleCode === value.roleCode && → held.roleCode !== value.roleCode &&
it.effect(
  "AD83: The person's membership read before Zerops answered the registration of the organization's memberships (the session's own `/user/info`) is read again once that registration lists it with another role, whichever of the two lands first, so a demotion landing between them reads No access although its frame never comes; breaks: a person demoted while the page loads keeps their old role, and HQ keeps showing them the Mates it showed before",
  () =>
    Effect.gen(function* () {
      const userInfo = (roleCode: string) => ({
        id: "v4",
        email: "v5@v6.test",
        clientUserList: [
          { id: "v7", clientId: ORG, status: "ACTIVE", roleCode, canCreateProjects: false },
        ],
      });
      const listed = {
        items: [{ id: "v7", clientId: ORG, userId: "v4", roleCode: "NO_ACCESS", status: "ACTIVE" }],
      };
      for (const order of ["detail demand first", "membership listing first"]) {
        const store = makeAccountStore(AtomRegistry.make());
        // The session verified itself on `/user/info` as a Basic user; then the Owner demoted them,
        // before the memberships' registration, so Zerops answers No access and sends no frame.
        const listing = yield* Deferred.make<void>();
        const fixture = fixtureWire(
          (request) =>
            request.path === CLIENT_USER_SEARCH && request.body?.wsOutputType === "listStream"
              ? Effect.as(Deferred.await(listing), listed)
              : platform(
                  () => ({ items: [] }),
                  (path) =>
                    path === "/user/info"
                      ? { status: 200, body: userInfo("NO_ACCESS") }
                      : path.startsWith(`/client/${ORG}/user/list`)
                        ? { status: 200, body: { clientUserList: [{ id: "v7" }] } }
                        : { status: 403, body: null },
                )(request),
          {
            held: (path) =>
              path === "/user/info"
                ? Effect.succeed({ body: userInfo("BASIC_USER"), atMs: 0 })
                : undefined,
          },
        );
        const { fiber, link } = yield* running(store, fixture);
        const demand = () => link.demandDetail({ family: "organizationUser", ownerId: ORG });
        const role = () =>
          platformMembership.derive(readsOfState(store.state()), ORG).viewer?.roleCode;
        if (order === "detail demand first") {
          demand();
          yield* settle;
          expect(role(), order).toBe("BASIC_USER");
          yield* Deferred.succeed(listing, undefined);
        } else {
          yield* Deferred.succeed(listing, undefined);
          yield* settle;
          demand();
        }
        yield* settle;
        expect(role(), order).toBe("NO_ACCESS");
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | const session = scope === membershipScope ? verifying : undefined; → const session = scope === membershipScope ? undefined : verifying;
it.effect(
  "AD-SESSION-READ: The person's membership is known from the `/user/info` read the session verifies itself with, waited for while it is still under way, and asked again only when that read failed; breaks: every open asks Zerops who the person is twice",
  () =>
    Effect.gen(function* () {
      const body = {
        id: "v4",
        email: "v5@v6.test",
        clientUserList: [
          { id: "v7", clientId: ORG, status: "ACTIVE", roleCode: "OWNER", canCreateProjects: true },
        ],
      };
      for (const outcome of ["answered", "failed"] as const) {
        const store = makeAccountStore(AtomRegistry.make());
        const session = yield* Deferred.make<
          { readonly body: unknown; readonly atMs: number },
          StreamFault
        >();
        const fixture = fixtureWire(
          platform(
            () => ({ items: [] }),
            () => ({ status: 200, body }),
          ),
          { held: (path) => (path === "/user/info" ? Deferred.await(session) : undefined) },
        );
        const { fiber, link } = yield* running(store, fixture);
        link.demandDetail({ family: "organizationUser", ownerId: ORG });
        yield* settle;
        const asked = () => fixture.requests.filter(({ path }) => path === "/user/info").length;
        expect(asked(), outcome).toBe(0);
        yield* outcome === "answered"
          ? Deferred.succeed(session, { body, atMs: 0 })
          : Deferred.fail(session, { outcome: "transient", message: "v-aborted" });
        yield* settle;
        expect(asked(), outcome).toBe(outcome === "answered" ? 0 : 1);
        expect(
          platformMembership.derive(readsOfState(store.state()), ORG).viewer?.roleCode,
          outcome,
        ).toBe("OWNER");
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | let plain = firstReads.get(scope); → let plain = firstReads.get(scope); if (plain !== undefined) yield* Fiber.await(plain);
it.effect(
  "AD-FIRST-READ: The projects stand from whichever answers first, the plain list or the registration beside it, and the plain list still under way is never cut: it adds what the search does not list yet; breaks: a large organization's projects, their people and services wait for its slow list though the search answered long before",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const login = yield* Deferred.make<void>();
      const first = yield* Deferred.make<void>();
      let cut = 0;
      const shop = { id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE", userRoles: [] };
      const listed = platform(
        (path) => ({ items: path === PROJECT_SEARCH ? [{ ...shop, _version: 1 }] : [] }),
        () => ({ status: 200, body: { total: 3, list: [shop, { ...shop, id: "p2" }] } }),
      );
      const fixture = fixtureWire(
        (request) =>
          request.path === `/client/${ORG}/project?limit=2000`
            ? Deferred.await(first).pipe(
                Effect.andThen(listed(request)),
                Effect.onInterrupt(() => Effect.sync(() => void (cut += 1))),
              )
            : listed(request),
        { opening: Deferred.await(login) },
      );
      const { fiber } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      const searched = () => fixture.requests.filter(({ path }) => path === PROJECT_SEARCH).length;
      yield* TestClock.adjust(1_000);
      yield* Deferred.succeed(login, undefined);
      yield* settle;
      const roster = () => store.state().memberships.get(projectsScope(ORG));
      expect(streamOf(store.state(), projectsScope(ORG)).phase).toBe("live");
      expect([...(roster()?.members.keys() ?? [])]).toEqual(["p1"]);
      yield* Deferred.succeed(first, undefined);
      yield* settle;
      expect(cut).toBe(0);
      expect(searched()).toBe(2);
      expect(roster()?.coverage).toBe("complete");
      expect([...(roster()?.members.keys() ?? [])]).toEqual(["p1", "p2"]);
      expect([...(roster()?.unsearched ?? [])]).toEqual(["p2"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (answer.status === 200) answeredAhead.set(scope, { body: answer.body, atMs }); → void atMs;
it.effect(
  "AD-SAMPLED-AHEAD: A value read whole is asked for while the receiver still logs in, and that answer is the one it shows; breaks: a page's people and money wait for a socket they never use, or are asked for twice",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const login = yield* Deferred.make<void>();
      const members = `/client/${ORG}/user/list?limit=100`;
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (path) =>
            path === members
              ? { status: 200, body: { clientUserList: [{ id: "member" }] } }
              : { status: 403, body: null },
        ),
        { opening: Deferred.await(login) },
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "organizationMembers", ownerId: ORG });
      yield* settle;
      const asked = () => fixture.requests.filter(({ path }) => path === members).length;
      expect(asked()).toBe(1);
      yield* Deferred.succeed(login, undefined);
      yield* settle;
      expect(asked()).toBe(1);
      expect(
        organizationMembers.derive(readsOfState(store.state()), { orgId: ORG, clientId: ORG })
          .members,
      ).toEqual([{ id: "member" }]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/projectGrants.ts | fact.value.userRoles ?? fact.value.plainGrants → fact.value.userRoles
it.effect(
  "AD-PLAIN-GRANTS: Who has access to a project is drawn from the plain list while every search hangs, and reads as still being read; breaks: a project's page names its people only after two of Zerops' searches and each project's own read",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const grants = [{ clientUserId: "colleague", roleCode: "READ_ONLY" }];
      const shop = { id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE", userRoles: grants };
      const fixture = fixtureWire((request) =>
        request.path.endsWith("/search")
          ? Effect.never
          : platform(
              () => ({ items: [] }),
              () => ({ status: 200, body: { total: 1, list: [shop] } }),
            )(request),
      );
      const { fiber } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      yield* settle;
      expect(
        projectsGrants.derive(readsOfState(store.state()), { orgId: ORG, projectIds: ["p1"] }),
      ).toEqual({ p1: { grants, status: "loading" } });
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/project.ts | if (role === "NO_ACCESS") return []; → if (own?.roleCode === "NO_ACCESS") return [];
it.effect(
  "AD-PLAIN-FIRST: An organization's projects stand from the plain list while every search hangs, and hold only the projects the viewer's role or own grant reaches; breaks: Overview waits for Zerops' search, or a member without access sees the names of other people's projects",
  () =>
    Effect.gen(function* () {
      const listedTo = (roleCode: string, get: Record<string, unknown>) =>
        Effect.gen(function* () {
          const store = makeAccountStore(AtomRegistry.make());
          const fixture = fixtureWire((request) =>
            request.path.endsWith("/search") && request.body?.wsOutputType !== "updateStream"
              ? Effect.never
              : platform(
                  () => ({ items: [] }),
                  (path) =>
                    path === `/client/${ORG}/project?limit=2000`
                      ? { status: 200, body: get }
                      : { status: 403, body: null },
                )(request),
          );
          const { fiber } = yield* running(store, fixture, {
            id: ZeropsUserId.make("person"),
            email: "person@example.test",
            clientUserList: [
              { id: "member", clientId: ORG, roleCode, status: "ACTIVE", canCreateProjects: false },
            ],
          });
          yield* settle;
          const membership = store.state().memberships.get(projectsScope(ORG));
          yield* Fiber.interrupt(fiber);
          return { coverage: membership?.coverage, ids: [...(membership?.members.keys() ?? [])] };
        });
      const project = (id: string, clientUserId: string) => ({
        id,
        name: id,
        clientId: ORG,
        status: "ACTIVE",
        userRoles: [{ clientUserId, roleCode: "BASIC_USER" }],
      });
      const list = [project("granted", "member"), project("foreign", "somebody")];

      expect(yield* listedTo("NO_ACCESS", { total: 2, list })).toEqual({
        coverage: "complete",
        ids: ["granted"],
      });
      expect(yield* listedTo("OWNER", { total: 2, list })).toEqual({
        coverage: "complete",
        ids: ["granted", "foreign"],
      });
      expect((yield* listedTo("OWNER", { total: 3, list })).coverage).toBe("partial");
    }),
);

// witness: packages/client-runtime/src/data/projections/projectGrants.ts | stream.phase === "live" && followed(read, orgId) → stream.phase === "live"
it.effect(
  "AD-PLAIN-PEOPLE: While the plain list stands and Zerops has not taken up the projects' changes, who reaches a project on screen is still being read, after a dropped connection too; breaks: someone taken off the app while the page opened, or while the laptop slept, is let into the production set up from it",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      let roleCode = "OWNER";
      let taken = yield* Deferred.make<void>();
      const row = () => ({
        id: "p1",
        name: "p1",
        clientId: ORG,
        status: "ACTIVE",
        lastUpdate: "2026-12-20T10:00:00Z",
        userRoles: [{ clientUserId: "colleague", roleCode }],
      });
      const answers = platform(
        (path) => ({
          items: path === PROJECT_SEARCH ? [{ ...row(), userRoles: [], _version: 1 }] : [],
        }),
        (path) => ({
          status: 200,
          body: path.includes("limit=2000") ? { total: 1, list: [row()] } : row(),
        }),
      );
      const fixture = fixtureWire((request) =>
        request.path === PROJECT_SEARCH && request.body?.wsOutputType === "updateStream"
          ? Effect.andThen(Deferred.await(taken), answers(request))
          : answers(request),
      );
      const { fiber, link } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      link.demandDetail({ family: "project", listing: "project", ownerId: "p1" });
      const seen = () => {
        const state = readsOfState(store.state());
        const read = projectsGrants.derive(state, { orgId: ORG, projectIds: ["p1"] })["p1"];
        return [state.fact("project", "p1").kind, read?.grants?.[0]?.roleCode, read?.status];
      };
      yield* settle;
      expect(seen()).toEqual(["known", "OWNER", "loading"]);
      roleCode = "ADMIN";
      yield* Deferred.succeed(taken, undefined);
      yield* settle;
      expect(seen()).toEqual(["known", "ADMIN", "ready"]);
      taken = yield* Deferred.make<void>();
      roleCode = "NO_ACCESS";
      yield* reopened(store, fixture);
      expect(seen()).toEqual(["known", "NO_ACCESS", "loading"]);
      yield* Deferred.succeed(taken, undefined);
      yield* settle;
      expect(seen()).toEqual(["known", "NO_ACCESS", "ready"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | times: PLAIN_READ_RETRIES → times: 0
it.effect(
  "AD-PLAIN-DROPPED: A plain list whose connection dropped is asked again while every search hangs; breaks: on a laptop changing its network the Overview waits for Zerops' search",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      let asked = 0;
      const listed = platform(
        () => ({ items: [] }),
        (path) =>
          path === `/client/${ORG}/project?limit=2000`
            ? {
                status: 200,
                body: {
                  total: 1,
                  list: [
                    { userRoles: [], id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE" },
                  ],
                },
              }
            : { status: 403, body: null },
      );
      const fixture = fixtureWire((request) => {
        if (request.path.endsWith("/search") && request.body?.wsOutputType !== "updateStream")
          return Effect.never;
        if (request.path.startsWith(`/client/${ORG}/project?`) && (asked += 1) === 1)
          return Effect.fail({ outcome: "transient" as const, message: "Network changed." });
        return listed(request);
      });
      const { fiber } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      yield* settle;
      yield* TestClock.adjust(500);
      yield* settle;
      expect(store.state().memberships.get(projectsScope(ORG))?.coverage).toBe("complete");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (plain !== undefined && plain.pollUnsafe() === undefined) continue; → if (plain !== undefined) yield* Fiber.await(plain);
it.effect(
  "AD-PLAIN-HANGS: A plain list that never answers holds back neither the search nor its retry; breaks: a hung plain list keeps the organization's projects from being listed",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const listed = platform(() => ({
        items: [{ id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE", _version: 1 }],
      }));
      let searches = 0;
      const fixture = fixtureWire((request) => {
        if (request.path.startsWith(`/client/${ORG}/project?`)) return Effect.never;
        if (request.path === PROJECT_SEARCH && (searches += 1) === 1)
          return Effect.fail({ outcome: "transient" as const, message: "Search is down." });
        return listed(request);
      });
      const { fiber } = yield* running(store, fixture, {
        id: ZeropsUserId.make("person"),
        email: "person@example.test",
        clientUserList: [
          {
            id: "member",
            clientId: ORG,
            roleCode: "OWNER",
            status: "ACTIVE",
            canCreateProjects: true,
          },
        ],
      });
      const phase = () => streamOf(store.state(), projectsScope(ORG)).phase;
      yield* settle;
      expect(phase()).toBe("recovering");
      yield* TestClock.adjust(5_000);
      yield* settle;
      expect(phase()).toBe("live");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | baselineWithinMs: Number.POSITIVE_INFINITY → baselineWithinMs: 20_000
it.effect(
  "AD-SLOW-LISTS: Listings that take longer than twenty seconds on an open receiver are waited for, each asked once and none cut; breaks: a slow Zerops is asked for every listing again and again, and the menu never stands",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      let cut = 0;
      const listed = platform((path) => ({
        items:
          path === PROJECT_SEARCH
            ? [{ id: "p1", name: "Shop", clientId: ORG, status: "ACTIVE", _version: 1 }]
            : [],
      }));
      const fixture = fixtureWire((request) =>
        request.path.endsWith("/search")
          ? Effect.sleep(15_000).pipe(
              Effect.andThen(listed(request)),
              Effect.onInterrupt(() => Effect.sync(() => void (cut += 1))),
            )
          : listed(request),
      );
      const { fiber } = yield* running(store, fixture);
      yield* settle;
      for (let passed = 0; passed < 45; passed += 1) {
        yield* TestClock.adjust(1_000);
        yield* settle;
      }
      expect(cut).toBe(0);
      expect(
        fixture.requests
          .filter(({ path }) => path === PROJECT_SEARCH)
          .map(({ body }) => body?.wsOutputType),
      ).toEqual(["updateStream", "listStream"]);
      expect(streamOf(store.state(), projectsScope(ORG)).phase).toBe("live");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | for (const registration of registrations.filter((entry) => entry.scope === scope)) { → for (const registration of registrations) {
it.effect(
  "AD-ONE-SET: A receiver that opens late has each listing asked once, only when it is open, and the plain project list meanwhile; breaks: a tab whose socket logs in slowly asks Zerops for every listing twice",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const receiver = yield* Deferred.make<void>();
      const fixture = fixtureWire(
        platform(() => ({ items: [] })),
        { opening: Deferred.await(receiver) },
      );
      const { fiber } = yield* running(store, fixture);
      const searches = () => fixture.requests.filter(({ path }) => path.endsWith("/search"));
      yield* TestClock.adjust(3_000);
      yield* settle;
      expect(searches()).toEqual([]);
      yield* Deferred.succeed(receiver, undefined);
      yield* settle;
      const asked = searches().map(({ path, body }) => `${path} ${String(body?.wsOutputType)}`);
      expect(asked.length).toBeGreaterThan(0);
      expect(new Set(asked).size).toBe(asked.length);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (stands && role === "updates") continue; → if (false) continue;
it.effect(
  "AD-ALONE: A search Zerops fails is retried by itself under the updates already registered, while every other list stands; breaks: one late search takes the whole organization's lists down with it, and each retry asks for all of them again",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      let failing = true;
      const fixture = fixtureWire((request) =>
        failing && request.path === PROCESS_SEARCH && request.body?.wsOutputType === "listStream"
          ? Effect.fail({ outcome: "transient", message: "v-search-late" })
          : platform(() => ({ items: [] }))(request),
      );
      const { fiber } = yield* running(store, fixture);
      const phase = (scope: ScopeKey) => streamOf(store.state(), scope).phase;
      expect(streamOf(store.state(), linkKeys.zerops(ORG)).phase).toBe("live");
      expect(phase(projectsScope(ORG))).toBe("live");
      expect(phase(runningScope(ORG))).toBe("recovering");
      const before = fixture.requests.length;
      failing = false;
      yield* TestClock.adjust(5_000);
      yield* settle;
      expect(phase(runningScope(ORG))).toBe("live");
      expect(
        fixture.requests.slice(before).map(({ path, body }) => [path, body?.wsOutputType]),
      ).toEqual([[PROCESS_SEARCH, "listStream"]]);
      expect(fixture.opens()).toBe(1);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/demand.ts | { sort: NEWEST_FIRST, limit: spec.zerops.updatesNewest } → { sort: [] }
it.effect(
  "AD-NO-ROWS: No update registration asks for rows, and the one over processes is registered over the newest; breaks: an opening downloads lists it throws away, or hears nothing of a process started now",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const fixture = fixtureWire(platform(() => ({ items: [] })));
      const { fiber } = yield* running(store, fixture);
      const updates = fixture.requests.filter(({ body }) => body?.wsOutputType === "updateStream");
      expect(updates.length).toBeGreaterThan(0);
      expect(updates.filter(({ body }) => body?.disableOutput !== true)).toEqual([]);
      expect(updates.find(({ path }) => path === "/process/search")?.body).toMatchObject({
        sort: [{ name: "created", ascending: false }],
        limit: 200,
      });
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | const details = yield* Effect.forkIn(observeForever, attemptScope); → const details = yield* Effect.forkIn(Effect.andThen(Deferred.await(navigationReady.get(projectsScope(orgId))!), observeForever), attemptScope);
it.effect(
  "AD-DEAD-SEARCH: While Zerops answers no search at all, its link is live and a detail is read by its id; breaks: a bad hour of the search leaves an address or a release waiting for lists it does not read",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const service = { id: "v2", projectId: "v3", name: "v4", status: "ACTIVE", _version: 1 };
      const fixture = fixtureWire((request) =>
        request.method === "POST"
          ? Effect.never
          : Effect.succeed(
              request.path === "/service-stack/v2"
                ? { status: 200, body: service }
                : { status: 403, body: null },
            ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "service", listing: "service", ownerId: "v2" });
      yield* settle;
      expect(streamOf(store.state(), linkKeys.zerops(ORG)).phase).toBe("live");
      expect(readsOfState(store.state()).fact("service", "v2").kind).toBe("known");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/zeropsSilent.ts | readById(scope) || → true ||
it.effect(
  "AD-SILENT: Zerops is said not to answer once a read by id a screen holds failed twice while HQ answers, never for its search and never while HQ is away too; breaks: the menu says Zerops is down whenever its search is slow or the person is offline",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const late = { outcome: "transient", message: "v-late" } as const;
      const fixture = fixtureWire((request) =>
        request.path === PROCESS_SEARCH || request.path.startsWith("/project/p1/service-stack")
          ? Effect.fail(late)
          : platform(() => ({ items: [] }))(request),
      );
      const hq = (key: ScopeKey | LinkKey, event: StreamEvent) =>
        store.dispatch({ kind: "stream", key, now: 0, event });
      for (const key of [linkKeys.hq(ORG), hqAppsScope(ORG)]) {
        hq(key, { kind: "demand", demanded: true });
        hq(key, { kind: "attempt" });
        hq(key, { kind: "handshake" });
        hq(key, { kind: "baseline-committed" });
      }
      const said = () => zeropsSilent.derive(readsOfState(store.state()), ORG);
      const { fiber, link } = yield* running(store, fixture);
      yield* TestClock.adjust(60_000);
      yield* settle;
      const graceEnds = () => graceOver(store.state()).forEach((input) => store.dispatch(input));
      graceEnds();
      expect(streamOf(store.state(), runningScope(ORG)).failures).toBeGreaterThan(1);
      expect(said()).toBe(false);
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* settle;
      expect(said()).toBe(false);
      yield* TestClock.adjust(60_000);
      yield* settle;
      graceEnds();
      expect(said()).toBe(true);
      hq(linkKeys.hq(ORG), { kind: "fault", fault: late, jitter: 0 });
      expect(said()).toBe(false);
      yield* Fiber.interrupt(fiber);
    }),
);

/** Three projects, whose searches answer late or trail; each one's services are its plain read. */
const servicesListed = (searches: boolean) =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const service = (id: string, name: string) => ({
      id,
      projectId: "p1",
      name,
      status: "ACTIVE",
    });
    const fixture = fixtureWire((request) =>
      request.path === SERVICE_SEARCH && !searches
        ? Effect.never
        : platform(
            (path) => ({
              items:
                path === PROJECT_SEARCH
                  ? ["p1", "p2", "p3"].map((id) => ({
                      id,
                      name: id,
                      clientId: ORG,
                      status: "ACTIVE",
                      _version: 1,
                    }))
                  : path === SERVICE_SEARCH &&
                      JSON.stringify(request.body?.search).includes("projectId")
                    ? [{ ...service("s-deleted", "gone"), _version: 1 }]
                    : [],
            }),
            (path) =>
              path === "/service-stack/s-new"
                ? { status: 200, body: service("s-new", "worker") }
                : path.startsWith("/project/p")
                  ? {
                      status: 200,
                      body: { list: path.includes("/p1/") ? [service("s1", "api")] : [] },
                    }
                  : { status: 403, body: null },
          )(request),
    );
    return { store, fixture, ...(yield* running(store, fixture)) };
  });
/** Past the wait of a listing's first read for its registrations. */
const searchLate = settle.pipe(Effect.andThen(TestClock.adjust(500)), Effect.andThen(settle));
const serviceNames = (store: AccountStore, projectId: string) =>
  projectServices
    .derive(readsOfState(store.state()), { orgId: ORG, projectId })
    .services?.map(({ name }) => name);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (coverageOf(scope) !== "unknown") return false; → if (coverageOf(scope) === "unknown") return false;
it.effect(
  "AD-SET-ASKS: While one listing of several projects' services is demanded, a project of it and a smaller set of them ask nothing of their own and read its answer, and ask once it is let go; breaks: every application's card asks Zerops again for the services the menu's listing holds",
  () =>
    Effect.gen(function* () {
      const { fixture, fiber, link, store } = yield* servicesListed(false);
      const asked = () =>
        fixture.requests.flatMap(
          ({ path }) => /^\/project\/(p\d)\/service-stack/.exec(path)?.[1] ?? [],
        );
      const release = link.demandDetail({
        family: "service",
        listing: PROJECTS_SERVICES,
        ownerId: "p1,p2,p3",
      });
      link.demandDetail({ family: "service", listing: PROJECTS_SERVICES, ownerId: "p1,p2" });
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* searchLate;
      expect(asked()).toEqual(["p1", "p2", "p3"]);
      expect(serviceNames(store, "p1")).toEqual(["api"]);
      release();
      yield* searchLate;
      expect(asked()).toEqual(["p1", "p2", "p3", "p1", "p2"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | rowsOf(spec.family, items).length === items.length; → true;
it.effect(
  "AD-SET-UNANSWERED: A set's owner refused, unreadable, damaged in one row or cut at the limit is not known to have nothing, its own listing is asked, and the others stand by the set; breaks: a project the reader may not list, or listed in part, reads as empty",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const ids = ["p1", "p2", "p3", "p4", "p5"];
      const row = (projectId: string, at = 0) => ({
        id: `${projectId}-${at}`,
        projectId,
        name: `api${at}`,
        status: "ACTIVE",
      });
      const answers: Readonly<Record<string, { status: number; body: unknown }>> = {
        p1: { status: 200, body: { list: [row("p1")] } },
        p2: { status: 403, body: null },
        p3: { status: 200, body: { rows: [] } },
        p4: { status: 200, body: { list: [row("p4"), { name: "damaged" }] } },
        p5: { status: 200, body: { list: Array.from({ length: 500 }, (_, at) => row("p5", at)) } },
      };
      const projectOf = (path: string) => /^\/project\/(p\d)\/service-stack/.exec(path)?.[1];
      const fixture = fixtureWire(
        platform(
          (path) => ({
            items:
              path === PROJECT_SEARCH
                ? ids.map((id) => ({
                    id,
                    name: id,
                    clientId: ORG,
                    status: "ACTIVE",
                    _version: 1,
                  }))
                : [],
          }),
          (path) => answers[projectOf(path) ?? ""] ?? { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const asked = () => fixture.requests.flatMap(({ path }) => projectOf(path) ?? []);
      const key = { orgId: ORG, projectIds: ids };
      const demands = () => projectsServices.demand!(readsOfState(store.state()), key);
      for (const demand of demands()) link.demandDetail(demand);
      yield* searchLate;
      expect(asked()).toEqual(ids);
      const read = projectsServices.derive(readsOfState(store.state()), key);
      expect(ids.filter((id) => read[id]?.services !== undefined)).toEqual(["p1"]);
      const own = demands().slice(1);
      expect(own.map(({ ownerId }) => ownerId)).toEqual(["p2", "p3", "p4", "p5"]);
      for (const demand of own) link.demandDetail(demand);
      yield* searchLate;
      expect(asked().slice(ids.length).toSorted()).toEqual(
        expect.arrayContaining(["p2", "p3", "p4", "p5"]),
      );
      expect(asked().slice(ids.length)).not.toContain("p1");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/projections/mate/mateContainers.ts | read.fact("service", mate.serviceId).kind === "deleted" → false
it.effect(
  "AD-COMPUTER-DELETED: A stopped computer deleted later, its id still at HQ, has no computer only once its project's whole listing says so; breaks: the deleted computer stays stopped for good, or its missing id alone says none is left",
  () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const store = makeAccountStore(registry);
      const now = { deleted: false };
      const listed = yield* Deferred.make<void>();
      const answer = platform(
        (path) => ({
          items:
            path === PROJECT_SEARCH
              ? [{ id: "p1", name: "p1", clientId: ORG, status: "ACTIVE", _version: 1 }]
              : [],
        }),
        (path) =>
          path === "/service-stack/zcp-p1"
            ? now.deleted
              ? { status: 404, body: { error: { code: "serviceStackNotFound" } } }
              : {
                  status: 200,
                  body: {
                    id: "zcp-p1",
                    projectId: "p1",
                    name: "zcp",
                    base: "zcp@1",
                    status: "STOPPED",
                  },
                }
            : path.startsWith("/project/p1/service-stack")
              ? { status: 200, body: { list: [] } }
              : { status: 403, body: null },
      );
      const fixture = fixtureWire((request) =>
        request.path.startsWith("/project/p1/service-stack")
          ? Effect.andThen(Deferred.await(listed), answer(request))
          : answer(request),
      );
      const { fiber, link } = yield* running(store, fixture);
      seedHqNavigation(store, ORG, {
        structure: {
          apps: [],
          ungrouped: [{ projectId: "p1", name: "p1", mate: { face: "" } }],
        },
        served: { p1: { serviceId: "zcp-p1", origin: SHOP.origin, state: "offline" } },
        mates: {
          p1: { presence: { online: false, since: "2026-12-23T11:00:00Z", overview: "none" } },
        },
      });
      const release = holdMateComputers({
        store,
        orgId: ORG,
        demandDetail: link.demandDetail,
        revalidate: link.revalidate,
      });
      const row = () =>
        mateRow.derive(readsOfState(store.state()), { orgId: ORG, projectId: "p1" });
      yield* searchLate;
      expect(row()).toMatchObject({ stop: "stopped", noContainer: false });
      now.deleted = true;
      link.revalidate(serviceDemand("zcp-p1"));
      yield* searchLate;
      expect(row().noContainer).toBe(false);
      yield* Deferred.succeed(listed, undefined);
      yield* searchLate;
      expect(row().noContainer).toBe(true);
      release();
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | Effect.timeoutOption(FOLLOW_BEFORE_READ_MS) → Effect.asVoid
it.effect(
  "AD-PLAINLIST: A project's services stand from their plain read while every search hangs; breaks: a place or a vault waits seconds for Zerops' search",
  () =>
    Effect.gen(function* () {
      const { fiber, link, store } = yield* servicesListed(false);
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* searchLate;
      expect(serviceNames(store, "p1")).toEqual(["api"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | verified ?? (owed ? undefined : yield* takenAhead(scope)); → verified;
it.effect(
  "AD-SERVICES-ONCE: A project's services read ahead for its Mate's page are its listing's first read; breaks: opening a Mate asks Zerops for the same services twice at once",
  () =>
    Effect.gen(function* () {
      const { fixture, fiber, link, store } = yield* servicesListed(false);
      link.demandDetail({ family: "service", listing: ROUTE_SERVICES, ownerId: "p1" });
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* settle;
      expect(
        fixture.requests.filter(({ path }) => path.startsWith("/project/p1/service-stack")),
      ).toMatchObject([{ rest: true }]);
      expect(serviceNames(store, "p1")).toEqual(["api"]);
      expect(streamOf(store.state(), projectServicesScope(ORG, "p1")).phase).toBe("live");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (!begun()) return; → if (false) return;
it.effect(
  "AD-PLAINFOLLOWS: A listing whose search registrations stand in time is read plainly once, after them, holds what that read says and not the search's late rows, and follows their frames; breaks: a deleted service comes back, or every place opened asks Zerops for its services twice",
  () =>
    Effect.gen(function* () {
      const { fixture, fiber, link, store } = yield* servicesListed(true);
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* settle;
      const reads = () =>
        fixture.requests.filter(({ path }) => path.startsWith("/project/p1/service-stack")).length;
      expect(reads()).toBe(1);
      expect(serviceNames(store, "p1")).toEqual(["api"]);
      yield* fixture.push(fixture.subscription(SERVICE_SEARCH, "listStream"), { add: ["s-new"] });
      yield* settle;
      expect(serviceNames(store, "p1")).toEqual(["api", "worker"]);
      expect(reads()).toBe(1);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | begun = true; → begun = false;
it.effect(
  "AD-LATEFOLLOWS: A listing read before its search registrations stood is read once more when they do; breaks: a service made while a slow search registered stays unseen",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const registered = yield* Deferred.make<void>();
      const answer = platform(
        () => ({ items: [] }),
        (path) =>
          path.startsWith("/project/p1/service-stack")
            ? { status: 200, body: { list: [] } }
            : { status: 403, body: null },
      );
      const fixture = fixtureWire((request) =>
        request.path === SERVICE_SEARCH
          ? Effect.andThen(Deferred.await(registered), answer(request))
          : answer(request),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      const reads = () =>
        fixture.requests.filter(({ path }) => path.startsWith("/project/p1/service-stack")).length;
      yield* searchLate;
      expect(reads()).toBe(1);
      yield* Deferred.succeed(registered, undefined);
      yield* settle;
      expect(reads()).toBe(2);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | observed.set(scope, generationOf(scope)); → observed.set(scope, streamOf(store.state(), scope).generation);
it.effect(
  "AD84: A detail asked to be read again as its read answers, before that read has ended, is read again at once; breaks: the ask starts no read, so the detail stands unanswered until its deadline passes ten seconds later and shows a failed read before its retry reads it",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const now = { roleCode: "BASIC_USER" };
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (path) =>
            path === "/user/info"
              ? {
                  status: 200,
                  body: {
                    id: "v4",
                    email: "v5@v6.test",
                    clientUserList: [
                      {
                        id: "v7",
                        clientId: ORG,
                        status: "ACTIVE",
                        roleCode: now.roleCode,
                        canCreateProjects: false,
                      },
                    ],
                  },
                }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const demand = { family: "organizationUser", ownerId: ORG } as const;
      const scope = detailScopeOf(ORG, demand);
      // The publication that turns the detail live runs before its read's fiber ends: the ask lands there.
      const stop = store.subscribe(() => {
        if (store.state().streams.get(scope)?.phase !== "live") return;
        stop();
        now.roleCode = "NO_ACCESS";
        link.revalidate(demand);
      });
      link.demandDetail(demand);
      yield* settle;
      expect(platformMembership.derive(readsOfState(store.state()), ORG).viewer?.roleCode).toBe(
        "NO_ACCESS",
      );
      expect(fixture.requests.filter(({ path }) => path === "/user/info").length).toBe(2);
      yield* Fiber.interrupt(fiber);
    }),
);

/** A service's restart that Zerops answers by its id, on a link that follows it. */
const followedRestart = Effect.gen(function* () {
  const store = makeAccountStore(AtomRegistry.make());
  const row = {
    id: "v-proc",
    projectId: "v2",
    status: "RUNNING",
    actionName: "stack.restart",
    created: "2026-12-22T01:00:01Z",
    serviceStacks: [{ id: "v-app" }],
  };
  const zerops = { status: "RUNNING" };
  const fixture = fixtureWire(
    platform(
      () => ({ items: [] }),
      () => ({ status: 200, body: { ...row, status: zerops.status } }),
    ),
  );
  const { fiber, link } = yield* running(store, fixture);
  const demand = followingProcess(row.id);
  link.demandDetail(demand);
  yield* settle;
  return {
    link,
    demand,
    zerops,
    reads: () => fixture.requests.filter(({ path }) => path === "/process/v-proc").length,
    said: () => {
      const fact = readsOfState(store.state()).fact("process", row.id);
      return fact.kind === "known" ? fact.value.status : fact.kind;
    },
    stream: () => streamOf(store.state(), processScope(ORG, row.id)),
    push: (status: string, version: number) =>
      fixture
        .push(fixture.subscription("/process/search", "updateStream"), {
          update: [{ ...row, status, _version: version }],
        })
        .pipe(Effect.andThen(settle)),
    pass: (ms: number) => TestClock.adjust(ms).pipe(Effect.andThen(settle)),
    stop: Fiber.interrupt(fiber),
  };
});

// witness: packages/client-runtime/src/data/reducer.ts |     ended(current.content.value) && →     false &&
it.effect(
  "AD-FOLLOWEND: A process known to run is read by its id until its end, then no more, and a late push cannot make it run again; breaks: a restart of 13 s reads Restarting for two minutes",
  () =>
    Effect.gen(function* () {
      const restart = yield* followedRestart;
      expect([restart.said(), restart.reads()]).toEqual(["RUNNING", 1]);
      yield* restart.pass(1_000);
      expect(restart.reads()).toBe(2);
      // A restart may take a minute: its end is still read within two seconds.
      for (let second = 0; second < 60; second += 1) yield* restart.pass(1_000);
      restart.zerops.status = "FINISHED";
      yield* restart.pass(2_000);
      expect(restart.said()).toBe("FINISHED");
      const asked = restart.reads();
      yield* restart.push("RUNNING", 7);
      expect(restart.said()).toBe("FINISHED");
      yield* restart.pass(60_000);
      expect(restart.reads()).toBe(asked);
      yield* restart.stop;
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (hiddenTab && scopeListing(scope).detail?.follow !== undefined) continue; → if (false) continue;
it.effect(
  "AD-FOLLOWHIDDEN: A hidden tab reads no process it follows and looks once when it is shown again; breaks: every tab left open asks Zerops all day",
  () =>
    Effect.gen(function* () {
      const restart = yield* followedRestart;
      restart.link.visibility(true);
      yield* restart.pass(60_000);
      const whileHidden = restart.reads();
      expect(whileHidden).toBe(1);
      restart.zerops.status = "FINISHED";
      restart.link.visibility(false);
      yield* settle;
      expect([restart.said(), restart.reads()]).toEqual(["FINISHED", 2]);
      yield* restart.stop;
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (now - since >= detail.follow.boundMs) { → if (false) {
it.effect(
  "AD-FOLLOWBOUND: A process that says no end within an hour is asked no more until the person asks, and its reader is told why; breaks: it is asked for ever, or its button is held for ever",
  () =>
    Effect.gen(function* () {
      const restart = yield* followedRestart;
      for (let minute = 0; minute <= 61 * 6; minute += 1) yield* restart.pass(10_000);
      expect(restart.stream()).toMatchObject({
        phase: "refused",
        fault: { message: "Zerops has not said within an hour how it ended." },
      });
      const asked = restart.reads();
      expect(asked).toBeLessThan(500);
      yield* restart.pass(600_000);
      expect(restart.reads()).toBe(asked);
      restart.link.retryDetail(restart.demand);
      yield* settle;
      expect(restart.reads()).toBe(asked + 1);
      yield* restart.stop;
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | Effect.andThen(rereadMembership(projects)), → Effect.asVoid,
it.effect(
  "AD128: An inventory reread refreshes the projects once on their open receiver and keeps demanded details live",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = { id: "v2", clientId: ORG, name: "Shop", status: "ACTIVE", _version: 1 };
      let projects = [project];
      const fixture = fixtureWire(
        platform(
          (path) => ({
            items: path === PROJECT_SEARCH ? projects : [],
          }),
          (path) => ({
            status: 200,
            body: path === `/project/${project.id}` ? project : { list: [] },
          }),
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const demands = [
        { family: "project", listing: "project", ownerId: project.id },
        { family: "process", listing: "history", ownerId: project.id },
      ] as const;
      for (const demand of demands) link.demandDetail(demand);
      yield* settle;
      const details = () =>
        demands.map((demand) => store.state().streams.get(detailScopeOf(ORG, demand)));
      const before = details();
      expect(before).toMatchObject([{ phase: "live" }, { phase: "live" }]);

      const sent = fixture.requests.length;
      projects = [{ ...project, name: "Shop renamed", _version: 2 }];
      link.reread();
      yield* settle;

      expect(
        fixture.requests
          .slice(sent)
          .map(({ method, path, body }) => [method, path, body?.receiverId]),
      ).toEqual([["POST", PROJECT_SEARCH, undefined]]);
      expect(fixture.opens()).toBe(1);
      expect(store.state().streams.get(linkKeys.zerops(ORG))?.phase).toBe("live");
      expect(details()).toEqual(before);
      const read = readsOfState(store.state());
      expect(organizationProjects.derive(read, ORG).projects).toMatchObject([
        { name: "Shop renamed" },
      ]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | const { status, body } = yield* getMember(link.get, scope, id, path); → const { status, body } = yield* link.get(path);
it.effect(
  "AD129: A project's membership pushes list a birth and let its owner's deletion end an unopened arrival, even before its first row is read",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = { id: "v2", clientId: ORG, name: "Shop", status: "NEW", _version: 1 };
      const unreadProjectId = "v3";
      let projects: ReadonlyArray<typeof project> = [];
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? projects : [] }),
          () => ({ status: 404, body: null }),
        ),
      );
      const { fiber } = yield* running(store, fixture);
      const subscription = fixture.subscription(PROJECT_SEARCH, "listStream");
      projects = [project];
      yield* fixture.push(subscription, { add: [project.id] });
      yield* settle;
      const read = () => readsOfState(store.state());
      expect(organizationProjects.derive(read(), ORG).projects.map(({ id }) => id)).toEqual([
        project.id,
      ]);

      projects = [];
      yield* fixture.push(subscription, { add: [unreadProjectId] });
      yield* settle;
      expect(read().fact("project", unreadProjectId).kind).toBe("unknown");
      yield* fixture.push(subscription, { delete: [project.id, unreadProjectId] });
      yield* settle;

      expect(organizationProjects.derive(read(), ORG).projects).toEqual([]);
      for (const projectId of [project.id, unreadProjectId]) {
        const recovery = mateRecovery.derive(read(), {
          orgId: ORG,
          projectId,
          serviceId: undefined,
        });
        expect(
          mateArrival({
            birth: { kind: "none" },
            firstBuild: { kind: "unread" },
            candidate: undefined,
            tab: { made: { startedAt: 0 } },
            nowMs: 0,
            recovery,
          }).page,
        ).toEqual({
          kind: "unreachable",
          reachability: { kind: "gone", because: "direct-not-found" },
        });
      }
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zeropsWire.ts | [/^\/process\/[^/?]+$/u, "processNotFound"], → [/^\/process\/[^/?]+$/u, "processGone"],
it.effect(
  "AD86: A process Zerops answers processNotFound for is read once for as long as the page stands, through a retry, a re-read of the listing and a new hold; breaks: every retry asks Zerops again for a process that no longer exists",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      // The session's own client as Zerops answers a gone process (measured: 404 processNotFound).
      const client = {
        requestData: () =>
          Promise.reject(new ZeropsApiError("v3", "not-found", 404, "processNotFound")),
      } as unknown as ZeropsWireClient;
      const session = makeZeropsWire({ client });
      const fixture = fixtureWire((request) =>
        request.method === "GET" && request.path === "/process/v2"
          ? session.read!(request.path)
          : platform(() => ({ items: [] }))(request),
      );
      const { fiber, link } = yield* running(store, fixture);
      const demand = { family: "process", listing: "process", ownerId: "v2" } as const;
      const asks = () => fixture.requests.filter(({ path }) => path === "/process/v2").length;
      const release = link.demandDetail(demand);
      yield* settle;
      expect(asks()).toBe(1);
      link.retryDetail(demand);
      yield* settle;
      expect(asks()).toBe(1);
      link.reread();
      yield* settle;
      expect(asks()).toBe(1);
      yield* reopened(store, fixture);
      expect(asks()).toBe(1);
      release();
      yield* settle;
      link.demandDetail(demand);
      yield* settle;
      expect(asks()).toBe(1);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | isFinalDeletion(family, factOf(store.state(), family, id)) → isFinalDeletion(family, factOf(store.state(), family, orgId))
it.effect(
  "AD126: After a Zerops service read answers gone, a stale catalogue or another detail hold cannot read that service again in the session",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const service = { id: "v2", projectId: "v3", name: "v4", status: "ACTIVE", _version: 2 };
      const path = `/service-stack/${service.id}`;
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (get) =>
            get === "/project/v3/service-stack?limit=500"
              ? { status: 200, body: { list: [service] } }
              : { status: get === path ? 404 : 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const detail = { family: "service", listing: "service", ownerId: service.id } as const;
      const listing = { family: "service", listing: PROJECT_SERVICES, ownerId: "v3" } as const;
      const read = () => readsOfState(store.state());
      link.demandDetail(listing);
      yield* settle;
      expect(read().fact("service", service.id).kind).toBe("known");
      yield* fixture.push(fixture.subscription(SERVICE_SEARCH, "listStream"), {
        delete: [service.id],
      });
      yield* settle;
      expect(fixture.requests).toContainEqual({ method: "GET", path });
      expect(read().fact("service", service.id).kind).toBe("deleted");
      const afterDeletion = fixture.requests.length;

      // The receiver reconnects and the project's list still names the deleted service.
      yield* reopened(store, fixture);
      link.revalidate(listing);
      yield* settle;
      expect(read().members(projectServicesScope(ORG, "v3")).ids).toEqual([]);
      expect(read().fact("service", service.id).kind).toBe("deleted");
      link.demandDetail(detail);
      yield* settle;
      link.retryDetail(detail);
      yield* settle;

      expect(
        fixture.requests.slice(afterDeletion).filter((request) => request.path === path),
      ).toEqual([]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/process.ts | value.actionName === "stack.delete" && value.status === "FINISHED" → value.actionName === "stack.delete" && value.status === "RUNNING"
it.effect(
  "AD-DELETEDSERVICE: A service whose deletion process ends finished is read by its id, and its owner's not-found takes it out of its project's services; breaks: a deleted service stays on its environment's page, its Delete offered again, until a reload",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const service = { id: "v2", projectId: "v3", name: "v4", status: "STOPPED", _version: 1 };
      const path = `/service-stack/${service.id}`;
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (get) =>
            get === "/project/v3/service-stack?limit=500"
              ? { status: 200, body: { list: [service] } }
              : { status: get === path ? 404 : 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const read = () => readsOfState(store.state());
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "v3" });
      yield* settle;
      expect(read().fact("service", service.id).kind).toBe("known");

      // Zerops ends the deletion; no frame says the service left its listing.
      yield* fixture.push(fixture.subscription("/process/search", "updateStream"), {
        update: [
          {
            id: "v5",
            projectId: service.projectId,
            status: "FINISHED",
            actionName: "stack.delete",
            serviceStacks: [{ id: service.id }],
            created: "2026-01-01T00:00:00Z",
            _version: 2,
          },
        ],
      });
      yield* settle;

      expect(fixture.requests).toContainEqual({ method: "GET", path });
      expect(read().fact("service", service.id).kind).toBe("deleted");
      expect(read().index("serviceProject", service.projectId).size).toBe(0);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (coveredWhole()) return; → if (coveredWhole()) yield* Effect.void;
it.effect(
  "AD-AHEAD-LISTED: The route's project is not read ahead once the organization's list has answered for it, nor its services once their own listing has; breaks: a conversation opened after the menu asks Zerops again for the project the menu just listed",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const project = { id: "p1", clientId: ORG, name: "Shop", status: "ACTIVE", _version: 1 };
      const service = { id: "s1", projectId: "p1", name: "api", status: "ACTIVE", _version: 1 };
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? [project] : [] }),
          () => ({ status: 200, body: { list: [service] } }),
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "service", listing: PROJECT_SERVICES, ownerId: "p1" });
      yield* settle;
      link.demandDetail({ family: "project", listing: ROUTE_PROJECT, ownerId: "p1" });
      link.demandDetail({ family: "service", listing: ROUTE_SERVICES, ownerId: "p1" });
      yield* settle;
      expect(
        fixture.requests.flatMap(({ path }) => (path.startsWith("/project/p1") ? [path] : [])),
      ).toEqual(["/project/p1/service-stack?limit=500"]);
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (spec.family === "publicRouting" && answer.status !== 200) return; → if (spec.family === "publicRouting" && answer.status === 0) return;
it.effect(
  "AD-ROUTINGS-AHEAD: A project's routings refused to the viewer ahead of the organization's search leave the project as it reads, and none are read once that search answered; breaks: a member who may read a project loses it from the menu for its addresses",
  () =>
    Effect.gen(function* () {
      const project = { id: "p1", clientId: ORG, name: "Shop", status: "ACTIVE", _version: 1 };
      const asked = (requests: ReadonlyArray<WireRequest>) =>
        requests.filter(({ path }) => path.startsWith("/project/p1/public-http-routing")).length;
      for (const answered of [false, true]) {
        const store = makeAccountStore(AtomRegistry.make());
        const fixture = fixtureWire((request) =>
          request.path === "/public-http-routing/search" && !answered
            ? Effect.never
            : platform((path) => ({ items: path === PROJECT_SEARCH ? [project] : [] }))(request),
        );
        const { fiber, link } = yield* running(store, fixture);
        link.demandDetail({ family: "publicRouting", listing: ROUTINGS_AHEAD, ownerId: "p1" });
        yield* settle;
        expect(asked(fixture.requests)).toBe(answered ? 0 : 1);
        expect(readsOfState(store.state()).fact("project", "p1").kind).toBe("known");
        yield* Fiber.interrupt(fiber);
      }
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | return projectListingCovers(read, orgId, owner.ownerId); → return read.coverage(projectsScope(orgId)) === "complete";
it.effect(
  "AD146: A project just made, which the organization's lists read whole before it existed do not name, keeps its own row and services read ahead; breaks: a birth's Mate opens only once the platform's socket lists its project, seconds after its services were read",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const listed = { id: "v2", clientId: ORG, name: "Shop", status: "ACTIVE", _version: 1 };
      const born = { id: "v9", clientId: ORG, name: "Fresh", status: "ACTIVE" };
      const fixture = fixtureWire(
        platform(
          (path) => ({ items: path === PROJECT_SEARCH ? [listed] : [] }),
          (path) =>
            path === `/project/${born.id}`
              ? { status: 200, body: born }
              : path === `/project/${born.id}/service-stack?limit=500`
                ? { status: 200, body: { list: [{ id: "v10", name: "mate", status: "ACTIVE" }] } }
                : { status: 404, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      const before = readsOfState(store.state());
      expect(before.coverage(projectsScope(ORG))).toBe("complete");

      link.demandDetail({ family: "project", listing: ROUTE_PROJECT, ownerId: born.id });
      link.demandDetail({ family: "service", listing: ROUTE_SERVICES, ownerId: born.id });
      yield* settle;

      const services = projectServices.derive(readsOfState(store.state()), {
        orgId: ORG,
        projectId: born.id,
      }).services;
      expect(services?.map((service) => service.id)).toEqual(["v10"]);
      yield* Fiber.interrupt(fiber);
    }),
);

/** An organization's money as Zerops answers it: whether it is verified, a type's limits, its add-ons. */
const readMoney = Effect.gen(function* () {
  const store = makeAccountStore(AtomRegistry.make());
  const zerops = { paid: false, addonsCounted: 1 };
  const resource = (cpuCoreCount: number) => ({ cpuCoreCount, memoryGBytes: cpuCoreCount });
  const answers = platform(
    (path) =>
      path === "/transaction-debit/search"
        ? {
            items: [{ totalPrice: 10, chargedDate: "2026-12-02T12:00:00Z" }],
            totalHits: zerops.addonsCounted,
          }
        : { items: [] },
    (path) => ({
      status: 200,
      body:
        path === `/client/${ORG}`
          ? { verifiedByTopUp: zerops.paid }
          : {
              serviceStackTypeVersionList: [
                {
                  status: "ACTIVE",
                  config: {
                    verticalAutoscaling: {
                      minResource: resource(1),
                      maxResource: resource(zerops.paid ? 8 : 3),
                    },
                    horizontalAutoscaling: { maxContainerCount: zerops.paid ? 10 : 3 },
                  },
                },
              ],
            },
    }),
  );
  const fixture = fixtureWire((request) =>
    request.path === "/client-status/search" ? Effect.succeed({ items: [] }) : answers(request),
  );
  const { fiber, link } = yield* running(store, fixture);
  const read = () => readsOfState(store.state());
  const asked = (path: string) => fixture.requests.filter((sent) => sent.path === path).length;
  return {
    link,
    zerops,
    verified: () => {
      const fact = read().fact("organizationCredit", ORG);
      return fact.kind === "known" ? fact.value.verified : fact.kind;
    },
    containers: () => {
      const fact = read().fact("serviceTypeLimits", "nodejs");
      return fact.kind === "known" ? fact.value.containers?.most : fact.kind;
    },
    addonsWhole: () => {
      const fact = read().fact("organizationAddonSpend", ORG);
      return fact.kind === "known" ? fact.value.complete : fact.kind;
    },
    addonReads: () => asked("/transaction-debit/search"),
    balanceMoves: (credit: number) =>
      fixture
        .push(fixture.subscription("/client-status/search", "updateStream"), {
          update: [{ id: `v-status-${String(credit)}`, clientId: ORG, credit }],
        })
        .pipe(Effect.andThen(settle)),
    reopened: reopened(store, fixture),
    stop: Fiber.interrupt(fiber),
  };
});

// witness: packages/client-runtime/src/data/adapters/zerops.ts | return detail === null && spec.sampled?.refreshOn !== undefined; → return detail === null && spec.sampled?.refreshOn !== undefined && spec.sampled.freshMs === null;
it.effect(
  "AD-PAIDAWAY: What a moved balance reads again is read again after the Zerops socket was lost too, however fresh it is; breaks: a person who paid while their connection was down stays on the free tier for an hour",
  () =>
    Effect.gen(function* () {
      const money = yield* readMoney;
      money.link.demandDetail({ family: "organizationCredit", ownerId: ORG });
      money.link.demandDetail({ family: "clientStatus", ownerId: ORG });
      yield* settle;
      expect(money.verified()).toBe(false);
      // The top-up lands while no socket is registered: Zerops replays no word of it.
      money.zerops.paid = true;
      yield* money.reopened;
      expect(money.verified()).toBe(true);
      yield* money.stop;
    }),
);

// witness: packages/client-runtime/src/data/families/serviceTypeLimits.ts |     refreshOn: ({ orgId }, row) => balanceMoved(orgId, row), →     refreshOn: () => false,
it.effect(
  "AD-LIMITSPAID: What an organization may set a service to is read again when its balance moves; breaks: a person who pays on Put live is still held to the free tier's containers until they reload",
  () =>
    Effect.gen(function* () {
      const money = yield* readMoney;
      money.link.demandDetail({ family: "serviceTypeLimits", ownerId: "nodejs" });
      money.link.demandDetail({ family: "clientStatus", ownerId: ORG });
      yield* settle;
      expect(money.containers()).toBe(3);
      money.zerops.paid = true;
      yield* money.balanceMoves(10);
      expect(money.containers()).toBe(10);
      yield* money.stop;
    }),
);

// witness: packages/client-runtime/src/data/adapters/zerops.ts | if (scopeListing(scope).detail === null && phase === "live") return revalidateScope(scope); →
it.effect(
  "AD-RETRYPARTIAL: A person's Try again reads a sampled value again though its last answer arrived, once a press; breaks: Spending says it holds only part of the charges and Try again asks nothing for an hour",
  () =>
    Effect.gen(function* () {
      const money = yield* readMoney;
      const demand = { family: "organizationAddonSpend", ownerId: ORG } as const;
      money.zerops.addonsCounted = 2;
      money.link.demandDetail(demand);
      yield* settle;
      expect([money.addonsWhole(), money.addonReads()]).toEqual([false, 1]);
      money.zerops.addonsCounted = 1;
      money.link.retryDetail(demand);
      yield* settle;
      expect([money.addonsWhole(), money.addonReads()]).toEqual([true, 2]);
      yield* money.stop;
    }),
);

/** A project's variables as Zerops' plain reads answer them, its services one read each. */
const readVault = Effect.gen(function* () {
  const store = makeAccountStore(AtomRegistry.make());
  const variable = (id: string, content: string) => ({
    id,
    key: id.toUpperCase(),
    content,
    type: "USER",
    editable: true,
    sensitive: false,
  });
  const zerops = { api: "v-old", total: 2 };
  const fixture = fixtureWire(
    platform(
      () => ({ items: [] }),
      (path) => {
        const answers: Readonly<Record<string, unknown>> = {
          "/project/v2/env": { items: [variable("v-shared", "v-1")] },
          "/project/v2/service-stack?limit=500": {
            list: [{ id: "v-api" }, { id: "v-core", isSystem: true }, { id: "v-deleted" }],
          },
          "/service-stack/v-api/user-data?limit=1000": {
            total: zerops.total,
            list: [
              { ...variable("v-token", zerops.api), serviceStackId: "v-api" },
              { ...variable("v-inner", "v-2"), serviceStackId: "v-api", internal: true },
            ],
          },
        };
        return path in answers
          ? { status: 200, body: answers[path] }
          : { status: 404, body: { error: { code: "serviceStackNotFound" } } };
      },
    ),
  );
  const { fiber, link } = yield* running(store, fixture);
  const demand = { family: "serviceVariable", ownerId: "v2" } as const;
  link.demandDetail({ family: "projectVariables", ownerId: "v2" });
  link.demandDetail(demand);
  yield* settle;
  return {
    link,
    demand,
    zerops,
    requests: fixture.requests,
    shared: () => readsOfState(store.state()).fact("projectVariables", "v2"),
    values: () => {
      const read = readsOfState(store.state());
      return read.members(serviceVariablesScope(ORG, "v2")).ids.map((id) => {
        const fact = read.fact("serviceVariable", id);
        return [id, fact.kind === "known" ? fact.value.value : fact.kind];
      });
    },
    phase: () => streamOf(store.state(), serviceVariablesScope(ORG, "v2")).phase,
    processSays: (status: string, version: number) =>
      fixture
        .push(fixture.subscription("/process/search", "updateStream"), {
          update: [
            {
              id: "v-proc",
              projectId: "v2",
              status,
              actionName: "stack.userData.update",
              created: "2026-12-22T01:00:01Z",
              serviceStacks: [{ id: "v-api" }],
              _version: version,
            },
          ],
        })
        .pipe(Effect.andThen(settle)),
    stop: Fiber.interrupt(fiber),
  };
});

// witness: packages/client-runtime/src/data/families/serviceVariables.ts | read.list.filter((row) => !isInternal(row)) → read.list
it.effect(
  "AD-VAULTREADS: A project's vault is read by plain reads of the project and of each service it lists, without Zerops' own rows, its system services or a service deleted meanwhile, and asks no search; breaks: the vault waits on a search of seconds, or shows rows a person cannot use",
  () =>
    Effect.gen(function* () {
      const vault = yield* readVault;
      expect(vault.values()).toEqual([["v-token", "v-old"]]);
      expect(vault.shared()).toMatchObject({
        kind: "known",
        value: { complete: true, rows: [{ id: "v-shared", value: "v-1" }] },
      });
      const asked = vault.requests.map(({ path }) => path);
      expect(asked).not.toContain("/service-stack/v-core/user-data?limit=1000");
      expect(
        asked.filter((path) => /(user-data|env)\/search|^\/project\/v2\/search/.test(path)),
      ).toEqual([]);
      yield* vault.stop;
    }),
);

// witness: packages/client-runtime/src/data/families/serviceVariables.ts | read.list.length < read.total → false
it.effect(
  "AD-VAULTSHORT: A service's variables answered shorter than Zerops counts them are no answer, and the vault keeps what it held; breaks: a variable past the first page reads as removed",
  () =>
    Effect.gen(function* () {
      const vault = yield* readVault;
      vault.zerops.total = 3;
      vault.zerops.api = "v-new";
      vault.link.revalidate(vault.demand);
      yield* settle;
      expect(vault.phase()).not.toBe("live");
      expect(vault.values()).toEqual([["v-token", "v-old"]]);
      yield* vault.stop;
    }),
);

// witness: packages/client-runtime/src/data/families/serviceVariables.ts | refreshOn: ({ ownerId }, row, previous) => projectProcessEnded(ownerId, row, previous), → refreshOn: () => false,
it.effect(
  "AD-VAULTFOLLOWS: A process of the project that ends has its vault read again, once, and one still running does not; breaks: a variable another person or a Mate saved stays unseen until the page is opened again",
  () =>
    Effect.gen(function* () {
      const vault = yield* readVault;
      vault.zerops.api = "v-new";
      const reads = () =>
        vault.requests.filter(({ path }) => path.startsWith("/service-stack/v-api/")).length;
      yield* vault.processSays("RUNNING", 1);
      expect(reads()).toBe(1);
      yield* vault.processSays("FINISHED", 2);
      expect(vault.values()).toEqual([["v-token", "v-new"]]);
      yield* vault.processSays("FINISHED", 3);
      expect(reads()).toBe(2);
      yield* vault.stop;
    }),
);

// witness: packages/client-runtime/src/data/families/memberProjectRoles.ts | freshMs: MEMBER_ROLES_FRESH_MS, → freshMs: null,
it.effect(
  "AD-GRANTSAGE: A colleague's project levels that a page names are read again once five minutes old, and not before; breaks: Team shows the levels they had when the tab opened, for as long as it is open",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const now = { roleCode: "READ_ONLY" };
      const fixture = fixtureWire(
        platform(
          () => ({ items: [] }),
          (path) =>
            path === "/client-user/v7/roles"
              ? {
                  status: 200,
                  body: { projectRoleList: [{ projectId: "v2", roleCode: now.roleCode }] },
                }
              : { status: 403, body: null },
        ),
      );
      const { fiber, link } = yield* running(store, fixture);
      link.demandDetail({ family: "memberProjectRoles", ownerId: "v7" });
      yield* settle;
      const level = () => {
        const fact = readsOfState(store.state()).fact("memberProjectRoles", "v7");
        return fact.kind === "known" ? fact.value[0]?.roleCode : fact.kind;
      };
      now.roleCode = "BASIC_USER";
      yield* TestClock.adjust(299_000);
      yield* settle;
      expect(level()).toBe("READ_ONLY");
      yield* TestClock.adjust(2_000);
      yield* settle;
      expect(level()).toBe("BASIC_USER");
      yield* Fiber.interrupt(fiber);
    }),
);

// witness: packages/client-runtime/src/data/families/memberProjectRoles.ts | projects.has(projectId) → projects.has(roleCode)
it("AD-SEEN-EMPTY: An absent or incomplete grant list cannot prove that a member has no other grants.", () => {
  const decode = memberProjectRolesFamily.sampled!.decode;
  const grant = { projectId: "p1", roleCode: "ADMIN" };
  expect(decode({})).toBeNull();
  expect(decode({ projectRoleList: [grant, {}] })).toBeNull();
  expect(decode({ projectRoleList: [grant, grant] })).toBeNull();
  expect(decode({ projectRoleList: [] })).toEqual([]);
});
