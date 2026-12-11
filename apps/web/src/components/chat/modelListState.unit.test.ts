import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { modelListState } from "./modelListState";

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

// witness: apps/web/src/components/chat/modelListState.ts | return status.inventory === "unreachable" ? "unreachable" : null; → return status.status === "error" ? "unreachable" : null;
it("CS-UNREACHED: The picker offers Try again in place of an agent's models only when the Mate could not read its model list, never for an agent that is signed out, disabled or not installed", () => {
  expect(modelListState(unreachable)).toBe("unreachable");
  expect(modelListState(reachable)).toBeNull();
  expect(
    modelListState({ ...reachable, status: "error", auth: { status: "unauthenticated" } }),
  ).toBeNull();
  expect(modelListState({ ...unreachable, enabled: false, status: "disabled" })).toBeNull();
  expect(modelListState({ ...unreachable, installed: false })).toBeNull();
});
