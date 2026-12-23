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
