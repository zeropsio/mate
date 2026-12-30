import { cacheAsk, databaseAsk } from "./service-asks.fixtures";

const cache = { hostname: cacheAsk.hostname, type: cacheAsk.type, definition: "a".repeat(64) };
const database = {
  hostname: databaseAsk.hostname,
  type: databaseAsk.type,
  definition: "b".repeat(64),
};
const noop = () => {};
const base = {
  open: true,
  onOpenChange: noop,
  onCancel: noop,
  onSubmit: noop,
  name: "Lark",
  names: { check: () => ({ kind: "ok" as const }), opensKeptCode: () => false },
  choices: { apps: [{ id: "app", name: "Plant shop", roles: ["dev"] }], newApp: [], none: false },
  currentGroupId: undefined,
  currentRole: "dev",
  live: {
    live: true,
    reconnecting: false,
    services: [{ id: "computer", name: "mate", projectId: "project", status: "ACTIVE" }],
  },
  offers: { app: [cache, database] },
} as const;
export const moveMateFixtures = {
  one: {
    ...base,
    live: {
      ...base.live,
      services: [...base.live.services, { ...base.live.services[0], id: "db", name: "postgresql" }],
    },
  },
  two: base,
  unknown: { ...base, offers: {} },
};
