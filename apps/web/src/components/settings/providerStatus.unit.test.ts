import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { getProviderSummary, PROVIDER_STATUS_TONE } from "./providerStatus";

// The snapshot a Mate reports for an enabled agent before its first check answers.
const beforeFirstCheck: ServerProvider = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: false,
  version: null,
  status: "warning",
  auth: { status: "unknown" },
  checkedAt: "2026-12-11T09:00:00.000Z",
  message: "Claude provider status has not been checked in this session yet.",
  models: [],
  inventory: "pending",
  slashCommands: [],
  skills: [],
};

// witness: apps/web/src/components/settings/providerStatus.ts | if (install === "checking") return CHECKING; → if (install === "installed") return CHECKING;
it("TI-AGENT-CHECKING: An agent whose first check has not answered reads as being checked, never as not installed, and once checked as not installed it says so; breaks: every agent's card says Not found while its Mate starts", () => {
  const checking = getProviderSummary(undefined);
  expect(getProviderSummary(beforeFirstCheck)).toEqual(checking);
  const { inventory: _answered, ...checkedMissing } = beforeFirstCheck;
  expect(getProviderSummary(checkedMissing)).not.toEqual(checking);
  // Nor does it wear an alarm: a Mate's first snapshot may call it an error.
  for (const unchecked of [undefined, { ...beforeFirstCheck, status: "error" as const }])
    expect(PROVIDER_STATUS_TONE[getProviderSummary(unchecked).status]).toBe("neutral");
  expect(
    PROVIDER_STATUS_TONE[getProviderSummary({ ...checkedMissing, status: "error" }).status],
  ).toBe("danger");
});

// witness: apps/web/src/components/settings/providerStatus.ts | return update === "queued" || update === "running"; → return false;
it("TI-AGENT-UPDATING: An agent its Mate is updating reads as updating, never as too old for the person to upgrade, and says its reason again when the update ends without mending it; breaks: an agent just turned on asks for an upgrade the Mate is already making", () => {
  const { inventory: _answered, ...checked } = beforeFirstCheck;
  const tooOld: ServerProvider = {
    ...checked,
    installed: true,
    version: "1.0.0",
    status: "error",
    message: "It is too old.",
  };
  const update = (status: "queued" | "running" | "failed"): ServerProvider => ({
    ...tooOld,
    updateState: { status, startedAt: null, finishedAt: null, message: null, output: null },
  });
  for (const status of ["queued", "running"] as const)
    expect(getProviderSummary(update(status))).toMatchObject({ status: "checking", detail: null });
  expect(getProviderSummary(update("failed"))).toEqual(getProviderSummary(tooOld));
});
