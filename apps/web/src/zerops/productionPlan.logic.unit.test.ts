import { describe, expect, it } from "vite-plus/test";

import {
  editPlan,
  memoryOf,
  presetOf,
  productionPlan,
  productionServicesOf,
  settingsOf,
  type PlanService,
} from "./productionPlan.logic";

const app: PlanService = { hostname: "app", kind: "Bun 1.4", managed: false, haOffered: true };
const db: PlanService = {
  hostname: "db",
  kind: "PostgreSQL 18",
  managed: true,
  haOffered: true,
  servers: 3,
};
const search: PlanService = {
  hostname: "search",
  kind: "Meilisearch 1.20",
  managed: true,
  haOffered: false,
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
    expect(plan.edited).toBe("Changed: db non-HA.");
    expect(plan.changed).toBe(1);
    expect(productionPlan([db, app], "small", edits).edited).toBeUndefined();
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   settings.ha ? HA_CONTAINERS : 1; →   settings.ha ? 1 : 1;
  it("CDS-PLAN-HA-CONTAINERS: A highly available runtime runs on at least two containers, and containers and cores stay within Zerops' 1–10 and 1–8; breaks: HA is ticked but production starts on one container, or HQ refuses a value Zerops never takes", () => {
    expect(settingsOf(app, "small", { app: { ha: true } })).toMatchObject({ ha: true, upTo: 2 });
    expect(settingsOf(app, "small", { app: { upTo: 40, cores: 12 } })).toMatchObject({
      upTo: 10,
      cores: 8,
    });
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     Math.round(typed / LIMITS.memory.unit) * LIMITS.memory.unit, →     typed,
  it("CDS-PLAN-MEMORY: Typed memory lands on Zerops' 0.125 GB step within 0.25–48 GB; breaks: a typed 1.3 GB is sent and HQ refuses the release", () => {
    expect(memoryOf(1.3)).toBe(1.25);
    expect(memoryOf(0.1)).toBe(0.25);
    expect(memoryOf(99)).toBe(48);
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
});
