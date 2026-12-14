import { expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";

import { ClientSettingsSchema, DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts";

import { storedClientSettings } from "./clientSettingsStore.ts";

// witness: packages/shared/src/clientSettingsStore.ts |       ([key, value]) => JSON.stringify(value) !== JSON.stringify(ENCODED_CLIENT_DEFAULTS[key]), →       ([key, value]) => value !== ENCODED_CLIENT_DEFAULTS[key],
it("SH-STORED-SETTINGS: A client settings store keeps only the settings that differ from the defaults, lists and records left empty included, and reads back whole with every other setting at its default; breaks: a setting left at its default is stored and freezes it, so a default the code changes never reaches a person who changed some other setting", () => {
  const settings = { ...DEFAULT_CLIENT_SETTINGS, timestampFormat: "12-hour" as const };
  const stored = storedClientSettings(settings);
  expect(stored).toEqual({ timestampFormat: "12-hour" });
  expect(Schema.decodeUnknownSync(ClientSettingsSchema)(stored)).toEqual(settings);
});
