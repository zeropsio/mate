import {
  ClientSettingsSchema,
  DEFAULT_CLIENT_SETTINGS,
  type ClientSettings,
} from "@t3tools/contracts";
import * as Schema from "effect/Schema";

const encodeClientSettings = Schema.encodeSync(ClientSettingsSchema);
const ENCODED_CLIENT_DEFAULTS: Readonly<Record<string, unknown>> =
  encodeClientSettings(DEFAULT_CLIENT_SETTINGS);

/**
 * What a client settings store keeps: only the settings that differ from the defaults, so a
 * default the code changes reaches everyone who left it alone. A stored document decodes whole
 * through `ClientSettingsSchema`, each missing setting at its default.
 */
export function storedClientSettings(settings: ClientSettings): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(encodeClientSettings(settings)).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(ENCODED_CLIENT_DEFAULTS[key]),
    ),
  );
}
