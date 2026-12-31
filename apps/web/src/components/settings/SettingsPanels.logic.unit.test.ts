import { DEFAULT_SERVER_SETTINGS, EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  generalSettingsEnvironment,
  generalSettingsTarget,
  mateSettingsLine,
} from "./SettingsPanels.logic";

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | const preferred = selected ?? primary; → const preferred = primary;
it("TI-BACKGROUND-TARGET: General prefers the last opened writable environment even without a primary environment", () => {
  const selected = EnvironmentId.make("selected");
  const primary = EnvironmentId.make("primary");
  for (const [last, local, expected] of [
    [selected, null, selected],
    [selected, primary, selected],
    [null, primary, primary],
    [null, null, null],
  ] as const) {
    expect(generalSettingsEnvironment(last, local, new Map(), new Set())).toBe(expected);
  }
});

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | !readOnly.has(projectId) → readOnly.has(projectId)
it("TI-SETTINGS-FALLBACK: If the last opened Mate is read-only, General holds a writable Mate even before it connects", () => {
  const last = EnvironmentId.make("last");
  const other = EnvironmentId.make("other");
  for (const [connected, readOnly, expected] of [
    [false, ["last"], other],
    [true, ["last"], other],
    [true, ["last", "other"], last],
    [true, [], last],
  ] as const) {
    const directory = new Map([
      [last, { projectId: "last", connected: true }],
      [other, { projectId: "other", connected }],
    ]);
    expect(generalSettingsEnvironment(last, null, directory, new Set(readOnly))).toBe(expected);
  }
});

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | if (!operate) → if (operate)
it("TI-BACKGROUND-ACCESS: Background checks can change only on a connected environment with settings and operate access", () => {
  const environmentId = EnvironmentId.make("selected");
  const settings = DEFAULT_SERVER_SETTINGS;
  const connected = {
    environmentId,
    connection: { phase: "connected" },
    serverConfig: { settings },
  } as const;
  for (const [environment, operate, expected] of [
    [connected, true, { editable: { environmentId, settings }, name: "selected", refusal: null }],
    [connected, false, { editable: null, refusal: "selected is read-only." }],
    [
      { ...connected, connection: { phase: "offline" } },
      true,
      { editable: null, refusal: "selected isn’t connected." },
    ],
    [
      { ...connected, serverConfig: null },
      true,
      { editable: null, refusal: "Settings for selected haven’t loaded yet." },
    ],
    [null, true, { editable: null, refusal: "Open a Mate to edit its settings." }],
  ] as const) {
    expect(generalSettingsTarget(environment, operate, environment?.environmentId)).toEqual(
      expected,
    );
  }
});

// witness: apps/web/src/components/settings/SettingsPanels.logic.ts | return target.refusal ?? possessive(target.name, thing); → return target.refusal;
it("TI-SETTINGS-WHOSE: One line says whose settings a group or a row holds, or why they cannot be changed; breaks: a person changes a setting without knowing which Mate it belongs to", () => {
  const id = EnvironmentId.make("wren");
  const target = generalSettingsTarget(
    {
      environmentId: id,
      connection: { phase: "connected" },
      serverConfig: { settings: DEFAULT_SERVER_SETTINGS },
    },
    true,
    "Wren",
  );
  expect(mateSettingsLine(target, "settings")).toBe("Wren's settings");
  expect(mateSettingsLine(target, "setting")).toBe("Wren's setting");
  expect(mateSettingsLine(generalSettingsTarget(null, true, undefined), "settings")).toBe(
    "Open a Mate to edit its settings.",
  );
});
