import { expect, it } from "vite-plus/test";

import { refsOf, type RefService, type RefWorld } from "./vaultReferences.ts";

const service = (
  patch: Partial<RefService> & Pick<RefService, "serviceId" | "hostname">,
): RefService => ({
  kind: "runtime",
  system: new Set(["hostname", "serviceId", "PATH"]),
  entries: new Map(),
  own: new Map(),
  ...patch,
});

const app = (entries: Record<string, string>, own: Record<string, string | null> = {}) =>
  service({
    serviceId: "s-app",
    hostname: "appdev",
    entries: new Map(Object.entries(entries)),
    own: new Map(Object.entries(own)),
  });

const db = service({
  serviceId: "s-db",
  hostname: "db",
  kind: "managed",
  system: new Set(["projectId", "serviceId"]),
  own: new Map<string, string | null>([
    ["password", null],
    ["user", "db"],
    ["port", "5432"],
    ["hostname", "db"],
    ["connectionString", "postgresql://${user}:${password}@${hostname}:${port}"],
    ["BACKUP_PERIOD", "daily"],
  ]),
});

const zcp = service({
  serviceId: "s-zcp",
  hostname: "zcp",
  kind: "other",
  own: new Map([["ZCP_TOKEN", null]]),
});

const world = (appService: RefService, shared: Record<string, string | null> = {}): RefWorld => ({
  shared: new Map(Object.entries(shared)),
  sharedSystem: new Set(["zeropsSubdomainHost", "envIsolation"]),
  services: [appService, db, zcp],
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | if (service.own.has(name)) → if (service.own.has(name) && !world.shared.has(name))
it("PJ57: A reference resolves to the service's own value of that name, else to Shared's", () => {
  const own = app({ LOG: "${LOG_LEVEL}" }, { LOG_LEVEL: "debug" });
  expect(refsOf(world(own, { LOG_LEVEL: "info" }), own, "LOG")).toEqual([
    {
      kind: "value",
      name: "LOG_LEVEL",
      scope: { kind: "service", serviceId: "s-app" },
      key: "LOG_LEVEL",
    },
  ]);
  const plain = app({ LOG: "${LOG_LEVEL}" });
  expect(refsOf(world(plain, { LOG_LEVEL: "info" }), plain, "LOG")).toEqual([
    { kind: "value", name: "LOG_LEVEL", scope: { kind: "shared" }, key: "LOG_LEVEL" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | const REFERENCE = /\$\{([A-Za-z0-9_]+)(:-[^|}]*)?(?:\|[^|}]*)*\}/g; → const REFERENCE = /\$\{([A-Za-z0-9_]+)\}/g;
it("PJ-REFMODIFIED: A reference with a default or a modifier resolves to the value the plain one does; breaks: an app that reads a value with a default is not named as its reader and runs on with the old value", () => {
  for (const template of [
    "${LOG_LEVEL:-info}",
    "${LOG_LEVEL:-}",
    "${LOG_LEVEL|upper}",
    "${LOG_LEVEL:-info|upper|twice}",
  ]) {
    const reader = app({ LOG: template });
    expect(refsOf(world(reader, { LOG_LEVEL: "debug" }), reader, "LOG"), template).toMatchObject([
      { kind: "value", name: "LOG_LEVEL", scope: { kind: "shared" }, key: "LOG_LEVEL" },
    ]);
  }
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | return { kind: "missing", name, ...(defaulted ? { defaulted: true } : {}) }; → return { kind: "missing", name };
it("PJ-REFDEFAULTED: A name nothing has is missing, and says so apart where its reference states a default; breaks: an app that gets its default is said to read the literal text", () => {
  const reader = app({ ADDRESS: "${NOPE:-x}:${NOPE:-}:${NOPE}:${NOPE|upper}" });
  expect(refsOf(world(reader), reader, "ADDRESS")).toEqual([
    { kind: "missing", name: "NOPE", defaulted: true },
    { kind: "missing", name: "NOPE", defaulted: true },
    { kind: "missing", name: "NOPE" },
    { kind: "missing", name: "NOPE" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/vaultReferences.ts | .some(({ name }) => name === key); → .some(({ name, defaulted }) => name === key && !defaulted);
it("PJ-REFSELFDEFAULT: An entry that references its own name with a default reaches the app as literal text, and so does another entry naming it; breaks: the vault says the app reads a value Zerops never gives it", () => {
  const reader = app({ KEY: "${KEY:-x}", OTHER: "${KEY}" });
  for (const entry of ["KEY", "OTHER"])
    expect(refsOf(world(reader, { KEY: "saved" }), reader, entry), entry).toEqual([
      { kind: "self", name: "KEY" },
    ]);
});
