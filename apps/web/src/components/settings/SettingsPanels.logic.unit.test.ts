import { DEFAULT_SERVER_SETTINGS, EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { generalSettingsEnvironment, generalSettingsTarget } from "./SettingsPanels.logic";

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | return selected ?? primary; → return primary;
it("TI-BACKGROUND-TARGET: General settings use the last opened environment for background checks even without a primary environment", () => {
  const selected = EnvironmentId.make("selected");
  const primary = EnvironmentId.make("primary");
  for (const [last, local, expected] of [
    [selected, null, selected],
    [selected, primary, selected],
    [null, primary, primary],
    [null, null, null],
  ] as const) {
    expect(generalSettingsEnvironment(last, local)).toBe(expected);
  }
});

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | !operate || environment?.connection.phase → environment?.connection.phase
it("TI-BACKGROUND-ACCESS: Background checks can change only on a connected environment with settings and operate access", () => {
  const environmentId = EnvironmentId.make("selected");
  const settings = DEFAULT_SERVER_SETTINGS;
  const connected = {
    environmentId,
    connection: { phase: "connected" },
    serverConfig: { settings },
  } as const;
  for (const [environment, operate, expected] of [
    [connected, true, { environmentId, settings }],
    [connected, false, null],
    [{ ...connected, connection: { phase: "offline" } }, true, null],
    [{ ...connected, serverConfig: null }, true, null],
    [null, true, null],
  ] as const) {
    expect(generalSettingsTarget(environment, operate)).toEqual(expected);
  }
});
