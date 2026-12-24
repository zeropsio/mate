import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { agentModels, agentPanel, modelListState } from "./modelListState";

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
  expect(
    modelListState({ ...reachable, installed: false, status: "error", models: [] }),
  ).toBeNull();
});

// witness: apps/web/src/components/chat/modelListState.ts |   if (status.inventory === "pending") →   if (status.inventory !== "pending")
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

// witness: apps/web/src/components/chat/modelListState.ts |   if (availability !== undefined && availability.kind !== "ready" && agentId !== undefined) →   if (availability !== undefined && availability.kind === "unknown" && agentId !== undefined)
it("CS-SIGNIN-FIRST: In the composer's model picker and a crewmate's alike, an agent the Mate's sign-in facts say needs signing in shows its sign-in, even while its first model read has not answered; one signed in shows its models' state; breaks: the crewmate's picker says Loading Codex's models while the composer's says Codex needs sign-in", () => {
  const codex: ServerProvider = {
    ...reachable,
    instanceId: ProviderInstanceId.make("codex"),
    driver: ProviderDriverKind.make("codex"),
    models: [],
    inventory: "pending",
  };
  const entry = { driverKind: "codex", snapshot: codex };
  expect([
    agentPanel(entry, { kind: "needs-sign-in", signInKind: "not-authorized" })?.kind,
    agentPanel(entry, { kind: "ready" })?.kind,
    agentPanel({ ...entry, snapshot: reachable }, { kind: "ready" }),
  ]).toEqual(["sign-in", "models", null]);
});

// witness: apps/web/src/components/chat/modelListState.ts | if (reading && entry.snapshot.models.length > 0) return null; → if (reading && entry.snapshot.models.length > 999) return null;
it("CS-SIGNIN-READING: While an agent's sign-in is still read, the picker lists the models at hand; without models, or once the read failed, it says so; breaks: right after a page opens the picker says Checking whether Claude is signed in in place of the models", () => {
  const entry = { driverKind: "claudeAgent", snapshot: reachable };
  const unread = { kind: "unknown", read: { state: "unread", waitingFor: null } } as const;
  expect(agentPanel(entry, unread)).toBeNull();
  expect(agentPanel({ ...entry, snapshot: { ...reachable, models: [] } }, unread)?.kind).toBe(
    "sign-in",
  );
});

// witness: apps/web/src/components/chat/modelListState.ts |     return nowMs !== undefined && nowMs - Date.parse(status.checkedAt) > MODEL_LIST_WAIT_MS →     return nowMs !== undefined && nowMs - Date.parse(status.checkedAt) > 60 * MODEL_LIST_WAIT_MS
it("CS-LOADING-BOUND: A first model read still unanswered half a minute after the Mate began it offers Try again in place of loading; breaks: the picker says Loading Codex's models for as long as the read never answers", () => {
  const pending: ServerProvider = { ...reachable, models: [], inventory: "pending" };
  const began = Date.parse(pending.checkedAt);
  expect([
    modelListState(pending, began + 10_000),
    modelListState(pending, began + 5 * 60_000),
  ]).toEqual(["loading", "unreachable"]);
});
