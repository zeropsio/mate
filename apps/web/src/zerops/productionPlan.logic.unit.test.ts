import { describe, expect, it } from "vite-plus/test";

import {
  editPlan,
  memoryOf,
  presetOf,
  productionPlan,
  productionServicesOf,
  settingsOf,
  limitsOf,
  PLATFORM_LIMITS,
  type PlanService,
} from "./productionPlan.logic";

const app: PlanService = {
  hostname: "app",
  kind: "Bun 1.4",
  managed: false,
  haOffered: true,
  limits: PLATFORM_LIMITS,
};
const db: PlanService = {
  hostname: "db",
  kind: "PostgreSQL 18",
  managed: true,
  haOffered: true,
  servers: 3,
  limits: PLATFORM_LIMITS,
};
const search: PlanService = {
  hostname: "search",
  kind: "Meilisearch 1.20",
  managed: true,
  haOffered: false,
  limits: PLATFORM_LIMITS,
};

describe("productionPlan", () => {
  // witness: apps/web/src/zerops/productionPlan.logic.ts |     ha: customers && service.haOffered, →     ha: service.haOffered,
  it("CDS-PLAN-PRESET: For real customers presets every service highly available and a runtime growing to 4 containers, Trying it out one non-HA container, and a type with no HA variant stays non-HA; breaks: a tryout production is billed for HA containers, or Meilisearch is sent as HA and HQ refuses it", () => {
    expect(presetOf(app, "small")).toEqual({
      ha: false,
      upTo: 1,
      cpu: "shared",
      cores: 2,
      memory: 2,
    });
    expect(presetOf(app, "available")).toMatchObject({ ha: true, upTo: 4 });
    expect(presetOf(db, "available").ha).toBe(true);
    expect(presetOf(search, "available").ha).toBe(false);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   for (const key of KEYS) if (next[key] === preset[key]) delete next[key]; →   for (const key of KEYS) if (next[key] === undefined) delete next[key];
  it("CDS-PLAN-EDITS: A setting changed back to the answer's value is no change, and a change is kept across a switch of answer and said on the picked answer; breaks: the answer says Changed after the person undid it, or a worker made non-HA still grows to several containers and runs its jobs twice", () => {
    const once = editPlan({}, app, "available", { ha: false });
    expect(once).toEqual({ app: { ha: false, upTo: 1 } });
    expect(editPlan(once, app, "available", { ha: true })).toEqual({});
    const edits = editPlan({}, db, "available", { ha: false });
    const plan = productionPlan([db, app], "available", edits);
    expect(plan.edited).toBe("db: 1\u00a0server.");
    const both = editPlan(editPlan({}, app, "available", { ha: false }), db, "available", {
      ha: false,
    });
    expect(productionPlan([db, app], "available", both).edited).toBe(
      "db: 1\u00a0server; app: 1\u00a0container.",
    );
    expect(plan.changed).toBe(1);
    expect(productionPlan([db, app], "small", edits).edited).toBeUndefined();
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     severalContainers: rows.some((row) => !row.service.managed && row.settings.upTo > 1), →     severalContainers: rows.some((row) => !row.service.managed && row.settings.ha),
  it("CDS-PLAN-SEVERAL: What an app must handle on several containers is said wherever a runtime may grow past one container, highly available or not; breaks: a worker made non-HA but growing to 4 containers runs its jobs four times with no word of it", () => {
    expect(productionPlan([app, db], "small", {}).severalContainers).toBe(false);
    expect(productionPlan([app, db], "small", { app: { upTo: 4 } }).severalContainers).toBe(true);
    expect(productionPlan([app, db], "available", {}).severalContainers).toBe(true);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   settings.ha ? HA_CONTAINERS : 1; →   settings.ha ? 1 : 1;
  it("CDS-PLAN-HA-CONTAINERS: A highly available runtime runs on at least two containers, and containers and cores stay within Zerops' 1–10 and 1–8; breaks: HA is ticked but production starts on one container, or HQ refuses a value Zerops never takes", () => {
    expect(settingsOf(app, "small", { app: { ha: true } })).toMatchObject({ ha: true, upTo: 2 });
    expect(settingsOf(app, "small", { app: { upTo: 40, cores: 12 } })).toMatchObject({
      upTo: 10,
      cores: 8,
    });
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     Math.round(typed / UNITS.memory.unit) * UNITS.memory.unit, →     typed,
  it("CDS-PLAN-MEMORY: Typed memory lands on Zerops' 0.125 GB step within 0.25–48 GB; breaks: a typed 1.3 GB is sent and HQ refuses the release", () => {
    expect(memoryOf(1.3, PLATFORM_LIMITS)).toBe(1.25);
    expect(memoryOf(0.1, PLATFORM_LIMITS)).toBe(0.25);
    expect(memoryOf(99, PLATFORM_LIMITS)).toBe(48);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     cpu: limits.freeTier ? "shared" : merged.cpu, →     cpu: merged.cpu,
  it("CDS-PLAN-ORG-LIMITS: Every setting stays within what Zerops answers for the organization and its type, and a free-tier organization keeps shared processors; breaks: a free-tier person sets 4 containers, 8 cores or Dedicated and production is created other than the dialog said", () => {
    // Zerops' answer for an organization before its first top-up (GET /client/{id}/settings/stack-type, 2026-12-21).
    const free = limitsOf(
      { containers: { most: 3 }, cores: { least: 1, most: 3 }, memory: { least: 1, most: 6 } },
      true,
    );
    const freeApp = { ...app, limits: free };
    expect(settingsOf(freeApp, "available", {})).toMatchObject({ upTo: 3, cores: 2 });
    expect(
      settingsOf(freeApp, "available", {
        app: { cpu: "dedicated", cores: 8, memory: 20, upTo: 9 },
      }),
    ).toEqual({ ha: true, upTo: 3, cpu: "shared", cores: 3, memory: 6 });
    expect(memoryOf(0.5, free)).toBe(1);
    expect(limitsOf(undefined, false)).toEqual(PLATFORM_LIMITS);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   const core = PRICE_LIST.core[settings.cpu]; →   const core = PRICE_LIST.core.shared;
  it("CDS-PLAN-PRICE: The estimate is Zerops' dollars, a shared core $0.60 and a dedicated $6, from a container at rest to all grown, with the Serious core's $10 for customers; breaks: a dedicated processor is shown at the shared price", () => {
    const plan = productionPlan([db, app], "available", {});
    expect(plan.total.from).toBeCloseTo(10 + 3 * 2.2 + 2 * 2.2);
    const dedicated = productionPlan(
      [app],
      "small",
      editPlan({}, app, "small", { cpu: "dedicated", cores: 3 }),
    );
    expect(dedicated.rows[0]?.words).toBe(
      "Non-HA · 1 container · Dedicated, up to 3 cores · up to 2 GB",
    );
    expect(dedicated.total.from).toBeCloseTo(6 + 1.5 + 0.1);
    expect(dedicated.total.upTo).toBeCloseTo(3 * 6 + 2 * 3 + 0.1);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |         ...(service.haOffered ? { ha: settings.ha } : {}), →         ...{ ha: settings.ha },
  it("CDS-PLAN-SENDS: The press sends every service as shown, a runtime's containers and ha only where the type has an HA variant; breaks: production is created other than the dialog showed, or HQ refuses ha on Meilisearch", () => {
    const plan = productionPlan([app, db, search], "available", { app: { memory: 1.5 } });
    expect(productionServicesOf(plan)).toEqual({
      app: { ha: true, maxContainers: 4, cpuMode: "SHARED", maxCpu: 2, maxRam: 1.5 },
      db: { ha: true, cpuMode: "SHARED", maxCpu: 2, maxRam: 2 },
      search: { cpuMode: "SHARED", maxCpu: 2, maxRam: 2 },
    });
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   const several = customers && (service.note === undefined || service.note.kind === "several"); →   const several = customers;
  it("CDS-PLAN-NOTES: For real customers only a part whose comment says several gets more than one container, one on one says why, and a Mate is offered the parts not right on one for good; breaks: a chat kept in one container's memory starts on two and people miss each other's messages", () => {
    const part = (hostname: string, note: PlanService["note"]): PlanService => ({
      ...app,
      hostname,
      note,
    });
    const parts = [
      part("web", { kind: "several" }),
      part("bot", { kind: "one-fine", why: "Only one may answer the chat." }),
      part("chat", { kind: "one-for-now", why: "people would miss each other's messages." }),
      part("jobs", { kind: "not-known" }),
    ];
    const plan = productionPlan(parts, "available", {});
    expect(plan.rows.map(({ settings, why }) => [settings.ha, settings.upTo, why])).toEqual([
      [true, 4, undefined],
      [false, 1, "Only one may answer the chat."],
      [false, 1, "On several, people would miss each other's messages."],
      [false, 1, "Not known yet whether it can run on more."],
    ]);
    expect(plan.toReady).toEqual(["chat", "jobs"]);
    expect(productionPlan(parts, "available", { chat: { upTo: 2 } }).toReady).toEqual(["jobs"]);
    const small = productionPlan(parts, "small", {});
    expect(small.toReady).toEqual([]);
    expect(small.rows.every(({ why, settings }) => why === undefined && settings.upTo === 1)).toBe(
      true,
    );
  });
});
