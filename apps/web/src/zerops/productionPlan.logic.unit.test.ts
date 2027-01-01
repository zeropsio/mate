import type { ReadTierFacts } from "@t3tools/shared/hqRecipe";
import { describe, expect, it } from "vite-plus/test";

import {
  editPlan,
  memoryOf,
  presetOf,
  productionPlan,
  productionServicesOf,
  settingsOf,
  limitsOf,
  linesOn,
  linesStanding,
  PLATFORM_LIMITS,
  answersKnown,
  shapesSaying,
  type PlanEdits,
  type PlanService,
} from "./productionPlan.logic";
import {
  nobodyReaches,
  publicAsks,
  publicNames,
  publicPartsOf,
  publicSent,
} from "./publicParts.logic";
import { putLivePlanServices, type PutLiveShapeChoice } from "./putLive.logic";

const app: PlanService = {
  hostname: "app",
  kind: "Bun 1.4",
  managed: false,
  haOffered: true,
  line: { kind: "several" },
  limits: PLATFORM_LIMITS,
};
/** A runtime whose setup says it runs one, and why. */
const files: PlanService = {
  ...app,
  hostname: "files",
  line: { kind: "one", because: "it keeps uploads on its own disk" },
};
/** A runtime whose setup says nothing of its containers. */
const old: PlanService = { ...app, hostname: "old", line: { kind: "none" } };
const db: PlanService = {
  hostname: "db",
  kind: "PostgreSQL 18",
  managed: true,
  haOffered: true,
  servers: 3,
  variantMemory: { single: 0.25, ha: 1 },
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
  // witness: apps/web/src/zerops/productionPlan.logic.ts |  return { ha: grown > 1, upTo: grown }; →   return { ha, upTo: grown };
  it("CDS-PLAN-PRESET: High availability presets every managed service highly available and a runtime whose setup says it can run several growing to 4 containers, any other runtime one, Standard one non-HA container, a type with no HA variant stays non-HA, and a runtime that can run several takes its number as its only setting; breaks: a part that keeps files on its disk is started twice, a tryout production is billed for HA containers, or Meilisearch is sent as HA and HQ refuses it", () => {
    expect(presetOf(app, "small")).toEqual({
      ha: false,
      upTo: 1,
      cpu: "shared",
      cores: 2,
      memory: 2,
    });
    expect(presetOf(app, "available")).toMatchObject({ ha: true, upTo: 4 });
    for (const part of [files, old])
      expect(presetOf(part, "available")).toMatchObject({ ha: false, upTo: 1 });
    expect(settingsOf(files, "available", { files: { ha: true, upTo: 4 } })).toMatchObject({
      ha: false,
      upTo: 1,
    });
    expect(settingsOf(app, "available", { app: { upTo: 1 } })).toMatchObject({
      ha: false,
      upTo: 1,
    });
    expect(settingsOf(app, "small", { app: { upTo: 3 } })).toMatchObject({ ha: true, upTo: 3 });
    expect(presetOf(db, "available").ha).toBe(true);
    expect(presetOf(search, "available").ha).toBe(false);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   for (const key of KEYS) if (next[key] === preset[key]) delete next[key]; →   for (const key of KEYS) if (next[key] === undefined) delete next[key];
  it("CDS-PLAN-EDITS: A setting changed back to the answer's value is no change, and a change is kept across a switch of answer and said on the picked answer; breaks: the answer says Changed after the person undid it, or a worker made non-HA still grows to several containers and runs its jobs twice", () => {
    const once = editPlan({}, old, "small", { ha: true });
    expect(once).toEqual({ old: { ha: true, upTo: 4 } });
    expect(editPlan(once, old, "small", { ha: false })).toEqual({});
    expect(editPlan({ app: { upTo: 1 } }, app, "available", { upTo: 4 })).toEqual({});
    const edits = editPlan({}, db, "available", { ha: false });
    const plan = productionPlan([db, app], "available", edits);
    expect(plan.edited).toBe("db: 1\u00a0server.");
    const both = editPlan(editPlan({}, app, "available", { upTo: 1 }), db, "available", {
      ha: false,
    });
    expect(productionPlan([db, app], "available", both).edited).toBe(
      "db: 1\u00a0server; app: 1\u00a0container.",
    );
    expect(plan.changed).toBe(1);
    expect(productionPlan([db, app], "small", edits).edited).toBeUndefined();
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts | (row) => row.service.line?.kind === "none" && row.settings.upTo > 1, → (row) => row.settings.upTo > 1,
  it("CDS-PLAN-SEVERAL: What an app must handle on several containers is said only where a runtime whose setup says nothing of it may grow past one container, highly available or not; breaks: an old worker switched to 4 containers runs its jobs four times with no word of it, or a part that can run several is asked for what it already does", () => {
    expect(productionPlan([old, db], "available", {}).severalContainers).toBe(false);
    expect(productionPlan([old, db], "small", { old: { upTo: 4 } }).severalContainers).toBe(true);
    expect(productionPlan([app, files, db], "available", {}).severalContainers).toBe(false);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   settings.ha ? HA_CONTAINERS : 1; →   settings.ha ? 1 : 1;
  it("CDS-PLAN-HA-CONTAINERS: A highly available runtime runs on at least two containers, and containers and cores stay within Zerops' 1–10 and 1–8; breaks: HA is ticked but production starts on one container, or HQ refuses a value Zerops never takes", () => {
    expect(settingsOf(old, "small", { old: { ha: true } })).toMatchObject({ ha: true, upTo: 2 });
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
    ).toEqual({ ha: true, upTo: 3, least: 2, cpu: "shared", cores: 3, memory: 6 });
    expect(memoryOf(0.5, free)).toBe(1);
    expect(limitsOf(undefined, false)).toEqual(PLATFORM_LIMITS);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   const core = PRICE_LIST.core[settings.cpu]; →   const core = PRICE_LIST.core.shared;
  it("CDS-PLAN-PRICE: The estimate is Zerops' dollars, a shared core $0.60 and a dedicated $6, from a container at rest to all grown, with the Serious core's $10 for customers; breaks: a dedicated processor is shown at the shared price", () => {
    const plan = productionPlan([db, app], "available", {});
    expect(plan.total?.from).toBeCloseTo(10 + 3 * 3.7 + 2 * 2.2);
    const dedicated = productionPlan(
      [app],
      "small",
      editPlan({}, app, "small", { cpu: "dedicated", cores: 3 }),
    );
    expect(dedicated.rows[0]?.parts).toEqual([
      "1 container",
      "Dedicated, up to 3 cores",
      "up to 2 GB",
    ]);
    expect(dedicated.total?.from).toBeCloseTo(6 + 1.5 + 0.1);
    expect(dedicated.total?.upTo).toBeCloseTo(3 * 6 + 2 * 3 + 0.1);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |       memoryGb: Math.min(Math.max(memoryGb, declared, variant), most), →       memoryGb: Math.min(memoryGb, most),
  it("CDS-PLAN-LEAST: A service is priced on no less than HQ imports it with: a highly available PostgreSQL on Zerops' 1 GB, a part under High availability on what its setup declares; breaks: a person pays more for a production at rest than the lowest price they read", () => {
    const priced = (
      shape: "small" | "available",
      edits: PlanEdits,
      service: ReadTierFacts["services"][number],
    ) =>
      productionPlan(
        putLivePlanServices({ services: [service], corePackage: "LIGHT" }, () => PLATFORM_LIMITS),
        shape,
        edits,
      ).rows[0]?.price;
    // mate-hq's own example (R-CHOICE-SIZED-IMPORT): it imports minRam 1 and maxRam 2.
    const database = {
      hostname: "db",
      type: "postgresql:single@18",
      minRam: 0.25,
      role: "managed",
      copies: 1,
      available: false,
    } as const;
    expect(priced("available", {}, database)?.from).toBeCloseTo(3 * (0.6 + 3 + 0.1));
    expect(priced("small", {}, database)?.from).toBeCloseTo(0.6 + 1.5 + 0.1);
    // A size chosen under the variant's least is raised to it.
    expect(priced("available", { db: { memory: 0.5 } }, database)?.upTo).toBeCloseTo(
      3 * (2 * 0.6 + 3 + 0.1),
    );
    const search = {
      ...database,
      hostname: "search",
      type: "meilisearch@1.20",
      minCpu: 2,
      minRam: 1.5,
      minDisk: 5,
    };
    expect(priced("available", {}, search)?.from).toBeCloseTo(2 * 0.6 + 1.5 * 3 + 0.5);
    expect(priced("available", { search: { memory: 1 } }, search)?.from).toBeCloseTo(
      2 * 0.6 + 3 + 0.5,
    );
    // Standard lowers the memory, never the processor or the disk.
    expect(priced("small", {}, search)?.from).toBeCloseTo(2 * 0.6 + 1.5 + 0.5);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |             : ha === given.ha && upTo === given.upTo →             : false
  it("CDS-PLAN-SENDS: The press sends each service's processor and memory, a managed one's ha only where its type has an HA variant, and a runtime's containers only where they are not what the answer and its line give; breaks: a 1 nobody chose is kept and holds the part on one container after its setup says it can run several, a chosen number is lost, or HQ refuses ha on Meilisearch", () => {
    const shared = { cpuMode: "SHARED", maxCpu: 2, maxRam: 2 };
    const sent = (services: ReadonlyArray<PlanService>, edits: PlanEdits) =>
      productionServicesOf(productionPlan(services, "available", edits), "available");
    expect(sent([app, files, old, db, search], { app: { memory: 1.5 } })).toEqual({
      app: { ...shared, maxRam: 1.5 },
      files: shared,
      old: shared,
      db: { ...shared, ha: true },
      search: shared,
    });
    expect(sent([app, files, old], { app: { upTo: 1 }, old: { ha: true, upTo: 4 } })).toEqual({
      app: { ...shared, ha: false, maxContainers: 1 },
      files: shared,
      old: { ...shared, ha: true, maxContainers: 4 },
    });
  });

  // witness: apps/web/src/zerops/publicParts.logic.ts | (edits[service] ?? starts) → starts
  it("CDS-PLAN-PUBLIC: The row names the parts that get a public address, one HQ cannot judge as maybe, and the press sends the address of every part a visitor may reach as it was read; breaks: a part the person closed goes public, or a part goes public that the window never named", () => {
    const answered = [
      { service: "web", visitors: "yes", public: true },
      { service: "api", visitors: "yes", public: false },
      { service: "engine", visitors: "unknown", public: true },
      { service: "worker", visitors: "no", public: false },
    ];
    expect(publicNames(publicPartsOf(answered, {}))).toBe("web and maybe engine");
    const parts = publicPartsOf(answered, { web: false, api: true });
    expect(publicNames(parts)).toBe("api and maybe engine");
    expect(publicSent(parts)).toEqual({ web: false, api: true, engine: true });
    const [web, , , worker] = answered;
    expect(publicAsks([web!])).toBe(false);
    expect(publicAsks([worker!])).toBe(false);
    expect(publicAsks([{ ...web!, public: false }])).toBe(true);
    expect(publicAsks(answered)).toBe(true);
    const old = { ...app, hostname: "api" };
    expect(
      productionServicesOf(productionPlan([old], "small", {}), "small", publicSent(parts)).api,
    ).toEqual({ cpuMode: "SHARED", maxCpu: 2, maxRam: 2, public: true });
  });

  // witness: apps/web/src/zerops/publicParts.logic.ts | parts?.every((part) => !part.public); → parts !== undefined && parts.every((part) => !part.public);
  it("CDS-PUBLIC-UNREAD: Whether any part gets a public address is unknown before HQ's reading, and after it some part's or none's; breaks: Put live promises an address before HQ said any part gets one", () => {
    const web = { service: "web", visitors: "yes", public: true };
    expect(nobodyReaches(undefined)).toBeUndefined();
    expect(nobodyReaches(publicPartsOf([web], {}))).toBe(false);
    expect(nobodyReaches(publicPartsOf([web], { web: false }))).toBe(true);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts | service.declared?.most ?? 0) → 0)
  it("CDS-PLAN-DECLARED: A part that can run as several and whose setup declares more containers than 2 to 4 says the setup's numbers for customers, and a number the person sets starts at two; breaks: the sheet says 2 to 4 and Production grows to 10 on its bill", () => {
    const wide = { ...app, declared: { least: 3, most: 10 } };
    const said = (service: PlanService, edits: PlanEdits = {}) =>
      productionPlan([service], "available", edits).rows[0]?.parts[0];
    expect(said(wide)).toBe("3 to 10 containers");
    expect(said({ ...app, declared: { least: 1, most: 2 } })).toBe("2 to 4 containers");
    expect(said(wide, { app: { upTo: 4 } })).toBe("2 to 4 containers");
    expect(said({ ...wide, line: { kind: "none" } })).toBe("1 container");
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     if (!both && choice.shape === "available") return []; →     if (both && choice.shape === "available") return [];
  it("CDS-PLAN-GIVES: High availability is an answer only where it would keep some part online that Standard does not, or where nobody could say; breaks: a person pays $10 more a month for an app that goes offline just the same", () => {
    const shapes: ReadonlyArray<PutLiveShapeChoice> = [
      { shape: "small", title: "Standard", figures: "" },
      { shape: "available", title: "High availability", figures: "" },
    ];
    const answers = (...services: ReadonlyArray<PlanService>) =>
      shapesSaying(shapes, services, {}, answersKnown("unknown", true, services))?.map(
        ({ shape }) => shape,
      );
    expect(answers(files)).toEqual(["small"]);
    expect(answers(old, search)).toEqual(["small"]);
    expect(answers(files, db)).toEqual(["small", "available"]);
    expect(answers(app)).toEqual(["small", "available"]);
    const { line: _line, ...unread } = files;
    expect(answers(unread)).toEqual(["small", "available"]);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   return read ?? (checking ? kept : undefined); →   return checking ? kept : undefined;
  it("CDS-PLAN-LINES-READ: What the review says of the merged code stands from the render it answers in, an older merge's only while the newer is read; breaks: for one render the review has answered and says nothing, and Put live asks a question the project does not have", () => {
    const old = { of: "a" };
    const now = { of: "b" };
    const of = "b";
    expect(linesStanding({ of, kept: undefined, read: now, checking: false })).toBe(now);
    expect(linesStanding({ of, kept: old, read: now, checking: false })).toBe(now);
    expect(linesStanding({ of, kept: old, read: undefined, checking: true })).toBe(old);
    expect(linesStanding({ of, kept: old, read: undefined, checking: false })).toBeUndefined();
    expect(linesStanding({ of, kept: now, read: undefined, checking: false })).toBe(now);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |   if (before === "both" || !read) return before; →   if (before === "both") return before;
  it("CDS-PLAN-KNOWN: No answer, price or question is said before everything it stands on is read, two answers once asked stay whatever is read later, and one becomes two with a newer merge; breaks: Put live asks how the app should run, then takes the question away", () => {
    const shapes: ReadonlyArray<PutLiveShapeChoice> = [
      { shape: "small", title: "Standard", figures: "" },
      { shape: "available", title: "High availability", figures: "" },
    ];
    const { line: _line, ...unread } = files;
    for (const services of [[], [unread], [unread, db], [files], [app]]) {
      const known = answersKnown("unknown", false, services);
      expect(shapesSaying(shapes, services, {}, known)).toBeUndefined();
    }
    expect(answersKnown("unknown", true, [files])).toBe("one");
    expect(answersKnown("one", false, [app])).toBe("one");
    expect(answersKnown("one", true, [app])).toBe("both");
    expect(answersKnown("both", true, [files])).toBe("both");
    expect(shapesSaying([], [], {}, "unknown")).toEqual([]);
  });

  // witness: apps/web/src/zerops/productionPlan.logic.ts |     total: services.some(unread) ? undefined : total, →     total,
  it("CDS-PLAN-LINES: Each runtime takes the line HQ's review names for it, none where it names no row, one says its reason beside its number, and where no review answered no runtime has a number and no answer for customers a price; breaks: a person reads 1 container before anyone knows, or a part runs one with no word why", () => {
    const said = (services: ReadonlyArray<PlanService>) =>
      productionPlan(services, "available", {}).rows.map(({ why, parts }) => why ?? parts[0]);
    const bare = [app, files, old].map((service) => ({ ...service, line: undefined }));
    const read = linesOn(
      [...bare, db],
      [
        { service: "app", containers: "several" },
        { service: "files", containers: "one", because: "it keeps uploads on its own disk." },
      ],
    );
    expect(said(read)).toEqual([
      "2 to 4 containers",
      "1 container, because it keeps uploads on its own disk.",
      "1 container",
      "HA",
    ]);
    expect(linesOn(bare, undefined)).toEqual(bare);
    expect(said(bare)).toEqual(Array(3).fill("Shared, up to 2 cores"));
    const shapes: ReadonlyArray<PutLiveShapeChoice> = [
      { shape: "small", title: "", figures: "" },
      { shape: "available", title: "", figures: "" },
    ];
    const prices = (services: ReadonlyArray<PlanService>) =>
      shapesSaying(shapes, services, {}, "both")?.map(({ from }) => from !== undefined);
    expect(prices(bare)).toEqual([true, false]);
    expect(prices(read)).toEqual([true, true]);
  });
});

// witness: apps/web/src/zerops/putLive.logic.ts | most: service.mostCopies → most: service.copies
it("CDS-PJ-LIMITS: An inline runtime keeps its declared limits and storage adds no running copy", () => {
  const tierFacts = {
    corePackage: "LIGHT",
    services: [
      {
        hostname: "web",
        type: "bun@1",
        role: "empty",
        available: false,
        copies: 2,
        most: 4,
        minCpu: 0.5,
        minRam: 1.5,
        minDisk: 5,
      },
      { hostname: "store", type: "object-storage", role: "managed", available: false, copies: 1 },
    ],
  } as const;
  const services = putLivePlanServices(tierFacts, () => PLATFORM_LIMITS);
  expect(services).toMatchObject([
    {
      hostname: "web",
      declared: { least: 2, most: 4 },
      containerLeast: { cores: 0.5, memoryGb: 1.5, diskGb: 5 },
    },
  ]);
});
