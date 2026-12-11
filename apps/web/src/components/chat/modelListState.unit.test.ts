import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { agentModels, modelListState } from "./modelListState";

const reachable: ServerProvider = {
  instanceId: ProviderInstanceId.make("opencode"),
  driver: ProviderDriverKind.make("opencode"),
  enabled: true,
  installed: true,
  version: "1.14.19",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-11T09:00:00.000Z",
  models: [{ slug: "opencode/free", name: "Free", isCustom: false, capabilities: null }],
  slashCommands: [],
  skills: [],
};
const unreachable: ServerProvider = {
  ...reachable,
  status: "error",
  auth: { status: "unknown" },
  models: [],
  inventory: "unreachable",
};

// witness: apps/web/src/components/chat/modelListState.ts | if (status.inventory === "unreachable") return "unreachable"; → if (status.status === "error") return "unreachable";
it("CS-UNREACHED: The picker offers Try again in place of an agent's models only when the Mate could not read its model list, never for an agent that is signed out, disabled or not installed", () => {
  expect(modelListState(unreachable)).toBe("unreachable");
  expect(modelListState(reachable)).toBeNull();
  expect(
    modelListState({ ...reachable, status: "error", auth: { status: "unauthenticated" } }),
  ).toBeNull();
  expect(modelListState({ ...unreachable, enabled: false, status: "disabled" })).toBeNull();
  expect(modelListState({ ...unreachable, installed: false })).toBeNull();
});

// witness: apps/web/src/components/chat/modelListState.ts | return status.inventory === "pending" && status.models.length === 0 ? "loading" : null; → return status.inventory === "pending" ? "loading" : null;
it("CS-MODELSCOMING: A signed-in agent whose first model read has not answered says its models are loading instead of an empty list, and one that already has models to show shows them", () => {
  const pending: ServerProvider = { ...reachable, models: [], inventory: "pending" };
  expect(modelListState(pending)).toBe("loading");
  expect(modelListState({ ...pending, models: reachable.models })).toBeNull();
  expect(modelListState({ ...reachable, models: [] })).toBeNull();
});

// witness: apps/web/src/components/chat/modelListState.ts | return status.status === "ready" && status.availability !== "unavailable" ? "usable" : "unusable"; → return status.status !== "error" && status.availability !== "unavailable" ? "usable" : "unusable";
it("CS-MODELSUSABLE: Both model pickers and the agent's settings row call an agent's models usable only when it is ready and its list was read; one with no model provider, signed out or missing on this Mate is unusable, and a disabled one is not offered", () => {
  expect(agentModels(reachable)).toBe("usable");
  expect(
    agentModels({ ...reachable, status: "warning", auth: { status: "unknown" }, models: [] }),
  ).toBe("unusable");
  expect(agentModels({ ...reachable, status: "error", auth: { status: "unauthenticated" } })).toBe(
    "unusable",
  );
  expect(agentModels({ ...reachable, availability: "unavailable" })).toBe("unusable");
  expect(agentModels(unreachable)).toBe("unreachable");
  expect(agentModels({ ...reachable, enabled: false, status: "disabled" })).toBeNull();
});
