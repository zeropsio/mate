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

// witness: apps/web/src/components/chat/modelListState.ts | if (status.inventory === "pending") return "loading"; → if (status.inventory !== "pending") return "loading";
it("CS-MODELSCOMING: A signed-in agent whose first model read has not answered says its models are loading instead of an empty list, and one that already has models to show shows them", () => {
  const pending: ServerProvider = { ...reachable, models: [], inventory: "pending" };
  expect(modelListState(pending)).toBe("loading");
  expect(modelListState({ ...pending, models: reachable.models })).toBeNull();
});

// witness: apps/web/src/components/chat/modelListState.ts |   return status.status === "ready" ? "none" : null; →   return null;
it("CS-SAYSWHY: An agent that cannot be used says why in place of its models: one the Mate updates says it is updating, and one signed in whose list answered empty offers Check again, never an empty list with nothing to press; breaks: a signed-in agent with no models reads No model matches", () => {
  expect(modelListState({ ...reachable, models: [] })).toBe("none");
  expect(
    modelListState({
      ...reachable,
      status: "error",
      auth: { status: "unauthenticated" },
      models: [],
    }),
  ).toBeNull();
  const update = { startedAt: null, finishedAt: null, message: null, output: null };
  expect(modelListState({ ...reachable, updateState: { ...update, status: "running" } })).toBe(
    "updating",
  );
  expect(modelListState({ ...reachable, updateState: { ...update, status: "succeeded" } })).toBe(
    null,
  );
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

// witness: apps/web/src/components/chat/modelListState.ts | if (!status.enabled || agentInstall(status) === "missing") return null; → if (!status.enabled || !status.installed) return null;
it("CS-CHECKING-LOADS: An agent whose first check has not answered says its models are loading, though its snapshot says not installed until then, and one checked as not installed shows nothing; breaks: the picker shows a just-started Mate's Claude with no models and no word why", () => {
  const beforeFirstCheck: ServerProvider = {
    ...reachable,
    installed: false,
    status: "warning",
    auth: { status: "unknown" },
    models: [],
    inventory: "pending",
  };
  expect(modelListState(beforeFirstCheck)).toBe("loading");
  const { inventory: _answered, ...checkedMissing } = beforeFirstCheck;
  expect(modelListState(checkedMissing)).toBeNull();
});

// witness: apps/web/src/components/chat/modelListState.ts | if (agentInstall(status) === "missing" || !status.enabled) return null; → if (!status.installed || !status.enabled) return null;
it("CS-CHECKING-ROW: An agent's settings row reads its models as loading while its first check has not answered, never as an agent that is not there", () => {
  const beforeFirstCheck: ServerProvider = {
    ...reachable,
    installed: false,
    status: "warning",
    auth: { status: "unknown" },
    models: [],
    inventory: "pending",
  };
  expect(agentModels(beforeFirstCheck)).toBe("loading");
  const { inventory: _answered, ...checkedMissing } = beforeFirstCheck;
  expect(agentModels(checkedMissing)).toBeNull();
});
