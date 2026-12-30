import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";
import {
  fixtureOrganization,
  liveScopes,
  liveZerops,
  ORG,
  zeropsVersion,
} from "./__fixtures__/account.ts";
import { projectsServicesScope, ROUTE_SERVICES } from "./families/service.ts";
import { projectServices } from "./projections/services.ts";
import { detailScopeOf, type DetailDemand } from "./demand.ts";
import type { StreamEvent } from "./streamMachine.ts";
import { linkKeys } from "./model.ts";
import { mateVariablesScope } from "./families/mateVariables.ts";
import {
  accountReadsAtom,
  creditForecastAtom,
  freeTierAtom,
  holdRoutePreview,
  projectAddressesAtom,
  projectStandingAtom,
  readMateFlag,
  readMateFlagOnceLive,
} from "./reads.ts";
import { makeAccountStore, readsOfState, type Projection } from "./store.ts";
import { projectRoutingsScope, routingsScope } from "./families/publicRouting.ts";

// witness: packages/client-runtime/src/data/reads.ts | return get(account.data.project(projectStanding, → return get.once(account.data.project(projectStanding,
it("ST31: A denied or deleted project keeps its name for recovery without exposing its protected record", () => {
  for (const kind of ["denied", "deleted"] as const) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    liveZerops({
      running: [],
      projects: [{ id: "p1", name: "Shop", description: "Private project description" }],
    }).forEach(store.dispatch);
    registry.set(accountReadsAtom, {
      data: store.data,
      organization: fixtureOrganization(ORG),
      demandDetail: () => () => {},
      renewHeld: () => {},
    });
    const atom = projectStandingAtom("p1");
    const unmount = registry.mount(atom);
    expect(registry.get(atom)).toMatchObject({ kind: "listed", project: { name: "Shop" } });

    store.dispatch(
      kind === "denied"
        ? { kind: "access", family: "project", id: "p1", access: "denied" }
        : { kind: "proven-deletion", family: "project", id: "p1", evidence: "projectNotFound" },
    );
    expect(registry.get(atom)).toEqual({ kind, name: "Shop" });
    expect(readsOfState(store.state()).fact("project", "p1")).not.toHaveProperty("value");
    unmount();
    store.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/place/applicationPlaces.ts | return projectRoutings(read, key).readsProject → return !projectRoutings(read, key).readsProject
it("ST32: A project's public access is read from its own routings while the organization's routings are refused, held until the account closes", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [{ id: "p1" }], services: [] }).forEach(store.dispatch);
  // What is held now, each read by how many holds it has.
  const holds = new Map<string, number>();
  const held = () => [...holds].flatMap(([key, count]) => (count > 0 ? [key] : [])).sort();
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: (demand) => {
      const key = `${demand.family}:${demand.listing ?? ""}:${demand.ownerId}`;
      holds.set(key, (holds.get(key) ?? 0) + 1);
      return () => void holds.set(key, (holds.get(key) ?? 0) - 1);
    },
    renewHeld: () => {},
  });
  const atom = projectAddressesAtom("p1");
  const stop = registry.mount(atom);
  expect(held()).toEqual(["publicRouting:routings-ahead:p1", "service:project-services:p1"]);
  const scope = routingsScope(ORG);
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    {
      kind: "fault",
      fault: { outcome: "authoritative-denial", message: "Insufficient permissions" },
      jitter: 0,
    },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, now: 0, event });
  expect(registry.get(atom).readsProject).toBe(true);
  expect(held()).toEqual(["publicRouting:projectRoutings:p1", "service:project-services:p1"]);
  const own = projectRoutingsScope(ORG, "p1");
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: own, now: 0, event });
  store.dispatch({ kind: "baseline-begin", scope: own, generation: 1 });
  store.dispatch({
    kind: "baseline-commit",
    scope: own,
    generation: 1,
    via: "zerops-realtime",
    members: [],
    rows: [],
  });
  store.dispatch({ kind: "stream", key: own, now: 0, event: { kind: "baseline-committed" } });
  expect(registry.get(atom).state).toBe("ready");
  expect(held()).toEqual(["publicRouting:projectRoutings:p1", "service:project-services:p1"]);
  registry.set(accountReadsAtom, null);
  expect(registry.get(atom).readsProject).toBe(false);
  expect(held()).toEqual([]);
  stop();
  registry.dispose();
});

const SCOPE = mateVariablesScope(ORG, "zcp");
/** The account mounted over the organization's live link; demands reach its store as the adapter's do. */
const mounted = () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], services: [{ id: "zcp", projectId: "p1" }] }).forEach(store.dispatch);
  const holds: Array<string> = [];
  let notifyDemand: (() => void) | undefined;
  registry.set(accountReadsAtom, {
    renewHeld: () => {},
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: (demand) => {
      const scope = detailScopeOf(ORG, demand);
      holds.push(scope);
      store.dispatch({
        kind: "stream",
        key: scope,
        now: 0,
        event: { kind: "demand", demanded: true },
      });
      notifyDemand?.();
      notifyDemand = undefined;
      return () => {
        holds.splice(holds.indexOf(scope), 1);
        if (!holds.includes(scope))
          store.dispatch({
            kind: "stream",
            key: scope,
            now: 0,
            event: { kind: "demand", demanded: false },
          });
      };
    },
  });
  let generation = 0;
  /** Its search answers: `zcp`'s flag as written, absent where `undefined`. */
  const answer = (content: string | undefined) => {
    generation += 1;
    for (const event of [{ kind: "attempt" }, { kind: "handshake" }] as const)
      store.dispatch({ kind: "stream", key: SCOPE, now: 0, event });
    store.dispatch({ kind: "baseline-begin", scope: SCOPE, generation });
    store.dispatch({
      kind: "baseline-commit",
      scope: SCOPE,
      generation,
      via: "zerops-read",
      members: ["zcp"],
      rows: [
        {
          family: "mateVariables",
          id: "zcp",
          value: { flag: content === undefined ? null : content === "1" },
          revision: { kind: "zerops", version: null },
        },
      ],
    });
    store.dispatch({
      kind: "stream",
      key: SCOPE,
      now: 0,
      event: { kind: "baseline-committed" },
    });
  };
  const nextDemand = () => new Promise<void>((resolve) => (notifyDemand = resolve));
  return { registry, store, answer, nextDemand };
};
/** What the read answered once every answer already due has run; `pending` if none did. */
const settled = async <T>(promise: Promise<T>): Promise<T | "pending"> => {
  let answer: T | "pending" = "pending";
  void promise.then((value) => {
    answer = value;
  });
  // These reads settle through Promise reactions after synchronous store updates.
  await new Promise<void>((resolve) => setImmediate(resolve));
  return answer;
};

// witness: packages/client-runtime/src/data/reads.ts | if (stream.phase === "live") { → if (stream.phase === "live" || typeof get(account.data.project(mateVariables, { orgId: account.orgId, serviceId })).flag === "boolean") {
it("ST33: A Mate's flag read waits for a fresh answer, never the one a let-go read last gave", async () => {
  const { registry, answer } = mounted();
  const first = readMateFlag(registry, "zcp");
  answer("0");
  expect(await first).toBe(false);

  const again = readMateFlag(registry, "zcp");
  expect(await settled(again)).toBe("pending");
  answer("1");
  expect(await again).toBe(true);
});

// witness: packages/client-runtime/src/data/reads.ts | return stream.phase === "connecting" || → if (stream.phase === "refused") return false; return stream.phase === "connecting" ||
it("ST34: A refused Mate flag read is unknown, never off", async () => {
  const { registry, store } = mounted();
  const flag = readMateFlag(registry, "zcp");
  store.dispatch({ kind: "stream", key: SCOPE, now: 0, event: { kind: "attempt" } });
  store.dispatch({
    kind: "stream",
    key: SCOPE,
    now: 0,
    event: {
      kind: "fault",
      fault: { outcome: "authoritative-denial", message: "HTTP 403" },
      jitter: 0,
    },
  });
  expect(await flag).toBe("unknown");
});

// witness: packages/client-runtime/src/data/reads.ts | before === null || before === "live" → before === null || before !== "live"
it("ST35: A Mate's flag that could not be read while the organization's link was down is read again once the link is live, and stays unknown when the link is refused", async () => {
  for (const { back, flag } of [
    { back: true, flag: true },
    { back: false, flag: "unknown" },
  ] as const) {
    const { registry, store, answer, nextDemand } = mounted();
    const link = (event: StreamEvent) =>
      store.dispatch({ kind: "stream", key: linkKeys.zerops(ORG), now: 0, event });
    link({ kind: "fault", fault: { outcome: "transient", message: "socket closed" }, jitter: 0 });
    const read = readMateFlagOnceLive(registry, "zcp");
    expect(await settled(read)).toBe("pending");

    if (back) {
      const requested = nextDemand();
      link({ kind: "retry-due" });
      link({ kind: "handshake" });
      link({ kind: "baseline-committed" });
      await requested;
      answer("1");
    } else {
      link({
        kind: "fault",
        fault: { outcome: "definitive-refusal", message: "refused" },
        jitter: 0,
      });
    }

    expect(await read).toBe(flag);
  }
});

// witness: packages/client-runtime/src/data/store.ts | (stream, name) => get(fieldOf(stream, name)), → (stream, name) => get(cell<StreamState>(`stream:${stream}`))[name],
it("ST-HOLD: A stream's steps that keep its demand never derive again an answer that reads only its demand, while its hold does", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const scope = routingsScope(ORG);
  let derived = 0;
  const held: Projection<typeof scope, boolean> = {
    name: "held",
    derive: (read, key) => {
      derived += 1;
      return read.demanded(key);
    },
    equals: Object.is,
    keyOf: (key) => key,
  };
  const atom = store.data.project(held, scope);
  const stop = registry.mount(atom);
  expect(registry.get(atom)).toBe(false);
  const step = (event: StreamEvent) =>
    store.dispatch({ kind: "stream", key: scope, now: 0, event });
  step({ kind: "demand", demanded: true });
  expect(registry.get(atom)).toBe(true);
  const heldOnce = derived;
  const before = readsOfState(store.state()).stream(scope);
  step({ kind: "attempt" });
  step({ kind: "handshake" });
  expect(readsOfState(store.state()).stream(scope)).not.toEqual(before);
  expect(registry.get(atom)).toBe(true);
  expect(derived).toBe(heldOnce);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/store.ts | (inner, innerKey) => get(project(inner, innerKey)), → undefined,
it("ST-ITEM: A change of one item re-derives that item's answer, never the answers of the items beside it", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const scopes = [routingsScope(ORG), projectRoutingsScope(ORG, "p1")] as const;
  const derivedFor = new Map<string, number>();
  const item: Projection<string, string> = {
    name: "item",
    derive: (read, key) => {
      derivedFor.set(key, (derivedFor.get(key) ?? 0) + 1);
      return read.phase(key as (typeof scopes)[number]);
    },
    equals: Object.is,
    keyOf: (key) => key,
  };
  const list: Projection<string, ReadonlyArray<string>> = {
    name: "list",
    derive: (read) => scopes.map((scope) => read.derived(item, scope)),
    equals: (left, right) => left.join() === right.join(),
    keyOf: (key) => key,
  };
  const atom = store.data.project(list, ORG);
  const stop = registry.mount(atom);
  expect(registry.get(atom)).toEqual(["idle", "idle"]);
  const [first, second] = scopes;
  const beside = derivedFor.get(second);
  store.dispatch({ kind: "stream", key: first, now: 0, event: { kind: "demand", demanded: true } });
  expect(registry.get(atom)[0]).not.toBe("idle");
  expect(derivedFor.get(second)).toBe(beside);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/store.ts | if (coveringChanged(changed, key)) registry.set(cells.get(key)!, valueOf(state, key)); → if (false) registry.set(cells.get(key)!, valueOf(state, key));
it("ST-COVER: A project's services shown alone become known when a listing of a set naming it is read whole; breaks: a project's card stays checking what runs there after the menu's one listing of every project has answered", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [{ id: "p1" }, { id: "p2" }] }).forEach(store.dispatch);
  const atom = store.data.project(projectServices, { orgId: ORG, projectId: "p1" });
  const stop = registry.mount(atom);
  expect(registry.get(atom).services).toBeUndefined();
  liveScopes(linkKeys.zerops(ORG), [
    {
      scope: projectsServicesScope(ORG, ["p1", "p2"]),
      via: "zerops-realtime",
      members: ["s1"],
      rows: [
        {
          family: "service",
          id: "s1",
          value: { id: "s1", projectId: "p1", name: "s1", status: "ACTIVE" },
          revision: zeropsVersion(1),
        },
      ],
    },
  ]).forEach(store.dispatch);
  expect(registry.get(atom).services?.map(({ id }) => id)).toEqual(["s1"]);
  stop();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/reads.ts | listing: ROUTE_SERVICES, → listing: PROJECT_SERVICES,
it("ST-ROUTE-SERVICES: A Mate opened by its address has its project's services read once, ahead of the organization's listings; breaks: a reload's turn report draws a service it had dropped once the conversation is shown, when the project's own listing answers late", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const demands: DetailDemand[] = [];
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: (demand) => {
      demands.push(demand);
      return () => {};
    },
    renewHeld: () => {},
  });
  const release = holdRoutePreview(registry, "p1");
  expect(demands.filter(({ family }) => family === "service")).toEqual([
    { family: "service", listing: ROUTE_SERVICES, ownerId: "p1" },
  ]);
  release();
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/reads.ts | ["organizationCredit", "clientStatus"] as const → ["organizationCredit"] as const
it("ST-CREDITARRIVES: Whatever shows that an organization needs its first top-up follows the word that its balance moved; breaks: the dialog for topping up credit waits on after the credit arrived, until somebody reloads the page", () => {
  for (const atom of [creditForecastAtom(ORG, 0), freeTierAtom(ORG)]) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    const held = new Set<string>();
    registry.set(accountReadsAtom, {
      data: store.data,
      organization: fixtureOrganization(ORG),
      demandDetail: ({ family }) => {
        held.add(family);
        return () => void held.delete(family);
      },
      renewHeld: () => {},
    });
    const stop = registry.mount(atom as typeof atom & Parameters<typeof registry.mount>[0]);
    expect([...held].sort()).toEqual(["clientStatus", "organizationCredit"]);
    stop();
    store.close();
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/store.ts | () => valueOf(state, key), → ((seed) => () => seed)(valueOf(state, key)),
it("ST-LETGO: What a reader read once is not kept once its scope is forgotten: read afresh, it answers as the store is now; breaks: a day of opened conversations stays in memory whole", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  liveZerops({ running: [], projects: [{ id: "p1", name: "Shop" }] }).forEach(store.dispatch);
  const atom = store.data.fact("project", "p1");
  expect(registry.get(atom)).toMatchObject({ kind: "known", value: { name: "Shop" } });
  const scope = store.state().facts.get("project:p1")!.scope;
  store.dispatch({ kind: "forget", scopes: [scope] });
  expect(registry.get(atom).kind).toBe("unknown");
  registry.refresh(atom);
  expect(registry.get(atom).kind).toBe("unknown");
  store.close();
  registry.dispose();
});
