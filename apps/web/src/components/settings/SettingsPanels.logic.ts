import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import type {
  BackgroundActivityProfile,
  BackgroundActivitySettings,
  EnvironmentId,
  ServerSettings,
  UnifiedSettings,
} from "@t3tools/contracts";
import { DEFAULT_UNIFIED_SETTINGS } from "@t3tools/contracts/settings";
import {
  getBackgroundActivityBaseProfile,
  normalizeBackgroundActivitySettings,
  normalizeServerBackgroundActivitySettings,
  resolveServerBackgroundActivitySettings,
} from "@t3tools/shared/backgroundActivitySettings";
import * as Duration from "effect/Duration";
import * as Equal from "effect/Equal";

import type { ZeropsMateIdentity } from "../../zerops/mateIdentities";
import { possessive } from "../zerops/MatePanelPlaces.logic";

export function generalSettingsEnvironment(
  selected: EnvironmentId | null,
  primary: EnvironmentId | null,
  directory: ReadonlyMap<EnvironmentId, Pick<ZeropsMateIdentity, "projectId" | "connected"> | null>,
  readOnly: ReadonlySet<string>,
) {
  const preferred = selected ?? primary;
  const projectId = preferred === null ? undefined : directory.get(preferred)?.projectId;
  if (projectId === undefined || !readOnly.has(projectId)) return preferred;

  let fallback: EnvironmentId | null = null;
  for (const [id, mate] of directory) {
    if (mate?.projectId === undefined || readOnly.has(mate.projectId)) continue;
    if (mate.connected) return id;
    fallback ??= id;
  }
  return fallback ?? preferred;
}

export function generalSettingsTarget(
  environment: {
    readonly environmentId: EnvironmentId;
    readonly connection: { readonly phase: EnvironmentConnectionPhase };
    readonly serverConfig: { readonly settings: ServerSettings } | null;
  } | null,
  operate: boolean,
  name: string | undefined,
) {
  if (name === undefined) return { editable: null, refusal: "Open a Mate to edit its settings." };
  if (!operate) return { editable: null, refusal: `${name} is read-only.` };
  if (environment?.connection.phase !== "connected") {
    return { editable: null, refusal: `${name} isn’t connected.` };
  }
  if (environment.serverConfig === null) {
    return { editable: null, refusal: `Settings for ${name} haven’t loaded yet.` };
  }
  return {
    editable: {
      environmentId: environment.environmentId,
      settings: environment.serverConfig.settings,
    },
    name,
    refusal: null,
  };
}

/**
 * Whose settings a group ("Wren's settings") or a row alone ("Wren's setting") holds, or why they
 * cannot be changed now: said once for all of them.
 */
export function mateSettingsLine(
  target: ReturnType<typeof generalSettingsTarget>,
  thing: "settings" | "setting",
): string {
  return target.refusal ?? possessive(target.name, thing);
}

export function hasChangedBackgroundActivitySettings(
  settings: Pick<
    UnifiedSettings,
    "backgroundActivity" | "backgroundActivityProfile" | "automaticGitFetchInterval"
  >,
): boolean {
  return (
    !Equal.equals(settings.backgroundActivity, DEFAULT_UNIFIED_SETTINGS.backgroundActivity) ||
    settings.backgroundActivityProfile !== DEFAULT_UNIFIED_SETTINGS.backgroundActivityProfile ||
    !Equal.equals(
      settings.automaticGitFetchInterval,
      DEFAULT_UNIFIED_SETTINGS.automaticGitFetchInterval,
    )
  );
}

type TypographySettings = Pick<
  UnifiedSettings,
  | "fontFamilySans"
  | "fontFamilyComposer"
  | "fontFamilyCode"
  | "fontFamilyTerminal"
  | "fontSizeInterface"
  | "fontSizePrompt"
  | "fontSizeCode"
  | "fontSizeTerminal"
>;

/** Labels the font rows whose family or size differs from the defaults. */
export function getChangedTypographySettingLabels(settings: TypographySettings): string[] {
  return [
    ...(settings.fontFamilySans !== DEFAULT_UNIFIED_SETTINGS.fontFamilySans ||
    settings.fontSizeInterface !== DEFAULT_UNIFIED_SETTINGS.fontSizeInterface
      ? ["Words"]
      : []),
    ...(settings.fontFamilyComposer !== DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer ||
    settings.fontSizePrompt !== DEFAULT_UNIFIED_SETTINGS.fontSizePrompt
      ? ["Writing box"]
      : []),
    ...(settings.fontFamilyCode !== DEFAULT_UNIFIED_SETTINGS.fontFamilyCode ||
    settings.fontSizeCode !== DEFAULT_UNIFIED_SETTINGS.fontSizeCode
      ? ["Code and terminal"]
      : []),
    ...(settings.fontFamilyTerminal !== DEFAULT_UNIFIED_SETTINGS.fontFamilyTerminal ||
    settings.fontSizeTerminal !== DEFAULT_UNIFIED_SETTINGS.fontSizeTerminal
      ? ["Terminal"]
      : []),
  ];
}

export function resolveBackgroundActivityProfileOption(
  settings: ServerSettings,
): BackgroundActivityProfile | "advanced" {
  const resolved = resolveServerBackgroundActivitySettings(settings);
  const normalized = normalizeBackgroundActivitySettings({
    schemaVersion: 1,
    profile: "custom",
    baseProfile: resolved.profile,
    overrides: {
      automaticGitFetchInterval: resolved.automaticGitFetchInterval,
      idleClientTtl: resolved.idleClientTtl,
      pauseWhenClientLowPower: resolved.pauseWhenClientLowPower,
      pauseWhenOnBattery: resolved.pauseWhenOnBattery,
    },
  });
  return normalized.profile === "custom" ? "advanced" : normalized.profile;
}

export function backgroundActivitySharedPolicySettings(
  settings: ServerSettings,
  profile: BackgroundActivityProfile,
): BackgroundActivitySettings {
  const normalized = normalizeServerBackgroundActivitySettings(settings);
  return {
    schemaVersion: 1,
    profile: "custom",
    baseProfile: profile,
    overrides: normalized.profile === "custom" ? normalized.overrides : {},
  };
}

// ── Background-activity interval helpers ─────────────────────────────
// Used by the General panel's interval rows.

type BackgroundActivityOverridePatch = Partial<{
  [K in keyof BackgroundActivitySettings["overrides"]]:
    | BackgroundActivitySettings["overrides"][K]
    | undefined;
}>;

export function durationToSeconds(duration: Duration.Duration): number {
  return Math.round(Duration.toMillis(duration) / 1_000);
}

export function normalizeIntervalSeconds(value: number | null, minimum = 0): number {
  if (value === null || !Number.isFinite(value)) {
    return minimum;
  }
  return Math.max(minimum, Math.round(value));
}

export function backgroundActivityOverrideSettings(
  current: BackgroundActivitySettings,
  resolved: ReturnType<typeof resolveServerBackgroundActivitySettings>,
  overrides: BackgroundActivityOverridePatch,
) {
  const nextOverrides: BackgroundActivityOverridePatch = {
    automaticGitFetchInterval: resolved.automaticGitFetchInterval,
    idleClientTtl: resolved.idleClientTtl,
    pauseWhenClientLowPower: resolved.pauseWhenClientLowPower,
    pauseWhenOnBattery: resolved.pauseWhenOnBattery,
    ...overrides,
  };
  for (const [key, value] of Object.entries(nextOverrides)) {
    if (value === undefined) {
      delete nextOverrides[key as keyof typeof nextOverrides];
    }
  }
  return {
    backgroundActivity: {
      schemaVersion: 1 as const,
      profile: "custom" as const,
      baseProfile: getBackgroundActivityBaseProfile(current),
      overrides: nextOverrides as BackgroundActivitySettings["overrides"],
    },
  };
}
