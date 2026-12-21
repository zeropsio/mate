import { describe, expect, it } from "vite-plus/test";

import {
  editPlan,
  presetOf,
  productionPlan,
  settingsOf,
  type PlanService,
} from "./productionPlan.logic";

const app: PlanService = { hostname: "app", kind: "Bun 1.4", role: "web", haOffered: false };
const jobs: PlanService = { hostname: "jobs", kind: "Bun 1.4", role: "worker", haOffered: false };
const db: PlanService = { hostname: "db", kind: "PostgreSQL 18", role: "managed", haOffered: true };
const files: PlanService = {
  hostname: "files",
  kind: "Object storage",
  role: "storage",
  haOffered: false,
};

describe("productionPlan", () => {
  it("presets each tile: one copy for trying out, two growing to three for customers", () => {
    expect(presetOf(app, "small")).toMatchObject({ always: 1, upTo: 1, cpu: "shared" });
    expect(presetOf(app, "available")).toMatchObject({ always: 2, upTo: 3 });
    expect(presetOf(jobs, "available")).toMatchObject({ always: 1, upTo: 1 });
    expect(presetOf(db, "available").highlyAvailable).toBe(true);
    expect(presetOf(db, "small").highlyAvailable).toBe(false);
  });

  it("drops an edit back at the preset, so an untouched plan has no edits", () => {
    const once = editPlan({}, app, "available", { always: 1 });
    expect(once).toEqual({ app: { always: 1 } });
    expect(editPlan(once, app, "available", { always: 2 })).toEqual({});
  });

  it("keeps growth at or above what always runs", () => {
    const edits = editPlan({}, app, "available", { always: 5 });
    expect(settingsOf(app, "available", edits)).toMatchObject({ always: 5, upTo: 5 });
  });

  it("keeps edits across a change of tile and says them on the tile", () => {
    const edits = editPlan({}, db, "available", { highlyAvailable: false });
    const plan = productionPlan([db, app], "available", edits);
    expect(plan.edited).toBe("Changed: db one server.");
    expect(plan.changed).toBe(1);
    // On Trying it out a single server is the preset: the kept edit changes nothing there.
    const small = productionPlan([db, app], "small", edits);
    expect(small.rows[0]?.settings.highlyAvailable).toBe(false);
    expect(small.edited).toBeUndefined();
  });

  it("prices from rest to the limit, with the Serious core and storage unpriced", () => {
    const plan = productionPlan([db, app, files], "available", {});
    expect(plan.total.from).toBeCloseTo(10 + 3 * 2.2 + 2 * 2.2);
    expect(plan.total.upTo).toBeGreaterThan(plan.total.from);
    expect(plan.partial).toBe(true);
    expect(plan.rows[2]?.price).toBeUndefined();
    expect(productionPlan([app], "small", {}).total.from).toBeCloseTo(2.2);
  });

  it("raises a dedicated processor's price and says it on the row", () => {
    const edits = editPlan({}, app, "small", { cpu: "dedicated" });
    const plan = productionPlan([app], "small", edits);
    expect(plan.rows[0]?.words).toBe("1 copy, dedicated");
    expect(plan.total.from).toBeCloseTo(6 + 1.5 + 0.1);
  });

  it("flags several copies of a runtime, never of a database", () => {
    expect(productionPlan([db], "available", {}).severalCopies).toBe(false);
    expect(productionPlan([app], "available", {}).severalCopies).toBe(true);
  });
});
