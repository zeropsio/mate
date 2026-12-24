import { afterEach, expect, it } from "vite-plus/test";
import { AtomRegistry } from "effect/reactivity";

import { makeAccountStore } from "../store.ts";
import { makeMateAdapter, type MateTarget } from "./mate.ts";

const KEY = "project-ada:service-zcp" as MateTarget["key"];
const ORIGIN = "https://ada.example";

const target = (platform: MateTarget["platform"]): MateTarget => ({
  key: KEY,
  orgId: "org-1",
  presence: { kind: "present", origin: ORIGIN },
  origin: ORIGIN,
  platform,
  record: null,
});

const closes: Array<() => void> = [];
afterEach(() => closes.splice(0).forEach((close) => close()));

/** A Mate a route waits on (or no one), known by its address before the platform listed it. */
async function opening(route: ReadonlyArray<MateTarget["key"]> = [KEY]) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const never = () => new Promise<never>(() => undefined);
  const asked = { probe: 0, exchange: 0 };
  const count = (port: keyof typeof asked) => () => {
    asked[port] += 1;
    return never();
  };
  const adapter = makeMateAdapter<string>({
    store,
    clock: {
      now: () => ({ wall: 1_000, mono: 1_000 }),
      random: () => 0.5,
      setTimer: () => () => undefined,
    },
    exchange: count("exchange"),
    install: never,
    readDescriptor: never,
    retryLink: () => undefined,
    retire: () => undefined,
    probe: count("probe"),
    readInitAt: never,
    readMateFlag: never,
    intents: { read: () => null, write: () => undefined },
  });
  closes.push(() => {
    adapter.dispose();
    store.close();
    registry.dispose();
  });
  adapter.setAccount({ verified: true, zeropsState: "live" });
  adapter.setVisible(true);
  adapter.setDemand("route", route);
  adapter.setTargets([target(null)]);
  await adapter.settled();
  return { adapter, asked };
}

// witness: packages/client-runtime/src/data/adapters/mate.ts | (known.project !== null && !sameStatus(platform.project, known.project)) → !sameStatus(platform.project, known.project)
it("AD-ONEASK: The platform's first word on a Mate being opened does not ask that Mate a second time", async () => {
  const { adapter, asked } = await opening();
  expect(asked.exchange).toBe(1);
  adapter.setTargets([target({ project: "ACTIVE", service: "ACTIVE" })]);
  await adapter.settled();
  expect(asked.probe).toBe(0);
  adapter.setTargets([target({ project: "ACTIVE", service: "UPGRADING" })]);
  adapter.setTargets([target({ project: "ACTIVE", service: "ACTIVE" })]);
  await adapter.settled();
  expect(asked.probe).toBe(1);
});

// witness: packages/client-runtime/src/data/adapters/mate.ts | if (entry.environment.credential.kind !== "exchanging") → if (true)
it("AD-ONEDOOR: A connect asked while the Mate is already being reached does not ask it a second time", async () => {
  const { adapter, asked } = await opening();
  void adapter.connect(KEY, "user");
  await adapter.settled();
  expect(asked.exchange).toBe(1);
  expect(asked.probe).toBe(0);
});

// witness: packages/client-runtime/src/data/adapters/mate.ts | reason === "action" || reason === "user" || reason === "ahead"; → reason === "action" || reason === "user";
it("AD-AHEAD: A conversation read ahead reaches its Mate though no page shows it, once", async () => {
  const { adapter, asked } = await opening([]);
  expect(asked.exchange).toBe(0);
  adapter.hold(KEY, "ahead");
  adapter.hold(KEY, "ahead");
  await adapter.settled();
  expect(asked.exchange).toBe(1);
});

/** A stopped Mate opened with no address, started, and linked to HQ while Zerops still says STARTING. */
async function waking() {
  const { adapter, asked } = await opening([]);
  const without = (
    service: "STOPPED" | "STARTING",
    presence: MateTarget["presence"],
  ): MateTarget => ({
    ...target({ project: "ACTIVE", service }),
    key: "project-ada:service-woken" as MateTarget["key"],
    presence,
    origin: null,
  });
  const stopped = without("STOPPED", { kind: "inactive", status: "STOPPED" });
  adapter.setDemand("route", [stopped.key]);
  adapter.setTargets([stopped]);
  adapter.presence(stopped.key, "restarting");
  adapter.setTargets([without("STARTING", { kind: "transitioning", status: "STARTING" })]);
  adapter.process(stopped.key, true);
  await adapter.settled();
  const arrives = () =>
    adapter.setTargets([{ ...target({ project: "ACTIVE", service: "ACTIVE" }), key: stopped.key }]);
  return { adapter, asked, key: stopped.key, arrives };
}

// witness: packages/client-runtime/src/data/adapters/mate.ts | } else if (pushed || moved) { → } else if (false) {
it("AD-WOKEN: A woken Mate is asked as soon as its address arrives, whether HQ said it is back before or has not yet", async () => {
  for (const word of ["live", "restarting"] as const) {
    const { adapter, asked, key, arrives } = await waking();
    adapter.presence(key, word);
    adapter.process(key, false);
    await adapter.settled();
    expect(asked.probe).toBe(0);
    arrives();
    await adapter.settled();
    expect(asked.probe).toBe(1);
  }
});

// witness: packages/client-runtime/src/data/adapters/mate.ts | if (entry.container.hq === "coming") return; → if (false) return;
it("AD-COMING: A Mate HQ says has no server yet is not asked when its address arrives, only at HQ's word", async () => {
  const { adapter, asked, key, arrives } = await waking();
  adapter.presence(key, "coming");
  arrives();
  await adapter.settled();
  expect(asked.probe).toBe(0);
  adapter.presence(key, "live");
  await adapter.settled();
  expect(asked.probe).toBe(1);
});
