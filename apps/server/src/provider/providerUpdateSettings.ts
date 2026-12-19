import type { CustomModelSetting, ServerSettings, ServerSettingsError } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import type * as ServerSettingsModule from "../serverSettings.ts";

export interface ProviderSnapshotSettings<Settings> {
  readonly provider: Settings;
  readonly enableProviderUpdateChecks: boolean;
}

function makeProviderSnapshotSettings<Settings>(
  provider: Settings,
  settings: ServerSettings,
): ProviderSnapshotSettings<Settings> {
  return {
    provider,
    enableProviderUpdateChecks: settings.enableProviderUpdateChecks,
  };
}

export function haveProviderSnapshotSettingsChanged<Settings>(
  previous: ProviderSnapshotSettings<Settings>,
  next: ProviderSnapshotSettings<Settings>,
): boolean {
  return !Equal.equals(previous, next);
}

/**
 * An instance's settings with the custom models it lists now. A model-list edit in Settings
 * reaches the running instance (`ProviderInstance.setCustomModels`) instead of replacing it,
 * which would stop every session it runs; everything that lists the instance's models reads
 * `settings`.
 */
export const makeLiveCustomModels = <
  Settings extends { readonly customModels: ReadonlyArray<CustomModelSetting> },
>(
  settings: Settings,
) =>
  Effect.map(Ref.make(settings.customModels), (customModels) => ({
    settings: Effect.map(Ref.get(customModels), (models): Settings => ({
      ...settings,
      customModels: models,
    })),
    set: (models: ReadonlyArray<CustomModelSetting>) => Ref.set(customModels, models),
  }));

export function makeProviderSnapshotSettingsSource<Settings>(
  provider: Effect.Effect<Settings>,
  serverSettings: ServerSettingsModule.ServerSettingsService["Service"],
): {
  readonly getSettings: Effect.Effect<ProviderSnapshotSettings<Settings>, ServerSettingsError>;
  readonly streamSettings: Stream.Stream<ProviderSnapshotSettings<Settings>>;
} {
  const mapSettings = (settings: ServerSettings) =>
    Effect.map(provider, (current) => makeProviderSnapshotSettings(current, settings));
  return {
    getSettings: serverSettings.getSettings.pipe(Effect.flatMap(mapSettings)),
    streamSettings: serverSettings.streamChanges.pipe(Stream.mapEffect(mapSettings)),
  };
}
