import {
  defaultInstanceIdForDriver,
  ProviderDriverKind,
  type ModelSelection,
  type ServerProvider,
} from "@t3tools/contracts";
import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { closeAccountLifetime, openAccountLifetime } from "./accountLifetime";
import { forgetLoadMemory } from "./mateIdentityMemory";
import {
  agentsToRemember,
  rememberAgents,
  rememberConversationModel,
  rememberedAgents,
  rememberedConversationModel,
} from "./modelMemory";

const kept = new Map<string, string>();
const storage: Storage = {
  get length() {
    return kept.size;
  },
  key: (index) => [...kept.keys()][index] ?? null,
  getItem: (key) => kept.get(key) ?? null,
  setItem: (key, value) => void kept.set(key, value),
  removeItem: (key) => void kept.delete(key),
  clear: () => kept.clear(),
};
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

beforeEach(() => {
  storage.clear();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage: storage, CustomEvent }),
  });
  openAccountLifetime("model-memory");
});

afterEach(async () => {
  await closeAccountLifetime();
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

const claude = ProviderDriverKind.make("claudeAgent");
const agent = (patch: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: defaultInstanceIdForDriver(claude),
  driver: claude,
  enabled: true,
  installed: true,
  version: "2.0.0",
  status: "ready",
  auth: { status: "authenticated", email: "fern@example.test", label: "Max" },
  checkedAt: "2026-12-24T05:00:00.000Z",
  message: "Signed in as fern@example.test",
  models: [{ slug: "sonnet", name: "Sonnet", isCustom: false, capabilities: null }],
  slashCommands: [{ name: "deploy" }],
  skills: [],
  ...patch,
});
const NO_SETTINGS = { providerInstances: {} };
const picks = (slug: string): ModelSelection => ({
  instanceId: defaultInstanceIdForDriver(claude),
  model: slug,
});

// witness: apps/web/src/zerops/modelMemory.ts | auth: { status: "unknown" } → auth: snapshot.auth
it("CDS-MODELMODELSONLY: The models a Mate offered are there on the next load, with nothing of whose account its agent runs on; breaks: the picker says Reading models… on every load, or the browser keeps an e-mail address", () => {
  rememberAgents("fern", agentsToRemember([agent()], NO_SETTINGS));
  const [remembered] = rememberedAgents("fern");
  expect(remembered?.models.map((model) => model.slug)).toEqual(["sonnet"]);
  expect(remembered?.auth).toEqual({ status: "unknown" });
  expect([...kept.values()].join()).not.toContain("example.test");
});

// witness: apps/web/src/zerops/modelMemory.ts | entry.status !== "error" && → true &&
it("CDS-MODELPICKABLE: An agent that is off, broken or without models is not offered from memory; breaks: a load offers an agent the Mate then takes back", () => {
  expect(agentsToRemember([agent({ status: "error" })], NO_SETTINGS)).toEqual([]);
  expect(agentsToRemember([agent({ models: [] })], NO_SETTINGS)).toEqual([]);
  const signedOut = agent({ auth: { status: "unauthenticated" } });
  expect(agentsToRemember([signedOut], NO_SETTINGS)).toEqual([]);
  expect(
    agentsToRemember([agent()], {
      providerInstances: {
        [defaultInstanceIdForDriver(claude)]: { driver: claude, enabled: false },
      },
    }),
  ).toEqual([]);
});

// witness: apps/web/src/zerops/modelMemory.ts | slice(1 - kept) → slice(0)
it("CDS-MODELBOUNDED: A browser keeps the models of the Mates opened last, not of every Mate ever opened; breaks: the storage fills and the page remembers nothing more", () => {
  const agents = agentsToRemember([agent()], NO_SETTINGS);
  for (let mate = 0; mate < 20; mate++) rememberAgents(`mate-${mate}`, agents);
  expect(rememberedAgents("mate-7")).toEqual([]);
  expect(rememberedAgents("mate-8")).toHaveLength(1);
  expect(rememberedAgents("mate-19")).toHaveLength(1);
});

// witness: apps/web/src/zerops/modelMemory.ts | conversations.write(withNewest(held, key, selection, CONVERSATIONS_KEPT)) → conversations.write(held)
it("CDS-MODELCONVERSATION: A conversation's model stands on the next load, and one not said yet replaces nothing; breaks: a reload names no model until the Mate answers", () => {
  rememberConversationModel("fern/main", picks("sonnet"));
  rememberConversationModel("fern/main", picks(""));
  expect(rememberedConversationModel("fern/main")).toEqual(picks("sonnet"));
});

// witness: apps/web/src/zerops/mateIdentityMemory.ts | |agent-models|thread-models) → )
it("CDS-MODELSIGNOUT: Signing out forgets the models too; breaks: whoever opens the app next sees which Mates and models the last person used", () => {
  rememberAgents("fern", agentsToRemember([agent()], NO_SETTINGS));
  rememberConversationModel("fern/main", picks("sonnet"));
  forgetLoadMemory(storage);
  expect(rememberedAgents("fern")).toEqual([]);
  expect(rememberedConversationModel("fern/main")).toBeUndefined();
});
