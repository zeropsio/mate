import { afterEach, beforeEach, expect, it } from "vite-plus/test";
import { createMemoryStorage } from "../lib/storage";
import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { homeLanding } from "./homeLanding";
import { readHomeShowMemory } from "./mateIdentityMemory";

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeEach(() => {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: createMemoryStorage(), CustomEvent }),
  });
  openAccountLifetime("home-landing");
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

const mine = { person: { mine: true } };

// witness: apps/web/src/zerops/homeLanding.ts | if (organizationId === null || remembered === undefined) return undefined; → if (organizationId === null || remembered === undefined) return {};
it("CDS-LANDING-FIRST: The empty link waits for HQ on an organization's first landing and then remembers where HQ placed it; breaks: a first visit opens All before HQ says the person has a Mate of their own.", () => {
  expect(homeLanding({ organizationId: "org", settled: false, facts: {} })).toBeUndefined();
  expect(homeLanding({ organizationId: "org", settled: true, facts: mine })).toEqual({
    show: "mine",
  });
  expect(readHomeShowMemory("org")).toBe("mine");
});

// witness: apps/web/src/zerops/homeLanding.ts | return searchOf(remembered); → return searchOf("all");
it("CDS-LANDING-REMEMBERED: The empty link opens the organization's remembered Mine or All before HQ answers; breaks: a reader whose landing is Mine opens on All until HQ answers.", () => {
  homeLanding({ organizationId: "org", settled: true, facts: {} });
  expect(homeLanding({ organizationId: "org", settled: false, facts: {} })).toEqual({});
  homeLanding({ organizationId: "org", settled: true, facts: mine });
  expect(homeLanding({ organizationId: "org", settled: false, facts: {} })).toEqual({
    show: "mine",
  });
});
