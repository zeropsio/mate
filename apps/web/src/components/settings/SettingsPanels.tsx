import { ArchiveIcon, ArchiveX, ChevronDownIcon, SlidersHorizontalIcon } from "lucide-react";
import { ConfirmDialog } from "~/components/ConfirmDialog";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BackgroundActivityProfile,
  ScopedThreadRef,
  UnifiedSettings,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  settlePromise,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  DEFAULT_UNIFIED_SETTINGS,
  MAX_APPEARANCE_CONTRAST,
  MAX_CODE_FONT_SIZE,
  MAX_GLASS_OPACITY,
  MAX_INTERFACE_FONT_SIZE,
  MAX_PROMPT_FONT_SIZE,
  MAX_TERMINAL_FONT_SIZE,
  MIN_CODE_FONT_SIZE,
  MIN_APPEARANCE_CONTRAST,
  MIN_GLASS_OPACITY,
  MIN_INTERFACE_FONT_SIZE,
  MIN_PROMPT_FONT_SIZE,
  MIN_TERMINAL_FONT_SIZE,
  type ResponseStreamingMode,
  type TimestampFormat,
} from "@t3tools/contracts/settings";
import { resolveServerBackgroundActivitySettings } from "@t3tools/shared/backgroundActivitySettings";
import * as Duration from "effect/Duration";
import * as Equal from "effect/Equal";
import { APP_COMMIT, APP_VERSION } from "../../branding";
import {
  readAppearanceModePreference,
  type ThemePreferenceMode,
  useTheme,
} from "../../hooks/useTheme";
import { getThemeColorsForAppearance, ZEROPS_THEME } from "@t3tools/shared/themePalettes";
import { usePrimarySettings, useUpdatePrimarySettings } from "../../hooks/useSettings";
import { expressClientId } from "../express/expressSdk";
import { useThreadActions } from "../../hooks/useThreadActions";
import { askConfirm } from "../../confirmDialog";
import { readLocalApi } from "../../localApi";
import { cn, isMacPlatform } from "../../lib/utils";
import { useProjects } from "../../state/entities";
import { useArchivedThreadSnapshots } from "../../lib/archivedThreadsState";
import { buildThreadRouteParams } from "../../threadRoutes";
import { agoWords } from "@t3tools/shared/timeWords";
import { EmptyState } from "../ui/empty";
import { Loading } from "../ui/loading";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import {
  DEFAULT_CODE_FONT_STACK,
  DEFAULT_SANS_FONT_STACK,
  isFontFamilyAvailable,
  isMonospaceFamily,
  resolveDefaultFamilyLabel,
  resolveTerminalFontPreference,
  typographyAdvancedPreference,
} from "../../appearanceFonts";
import { CodeFontPreview, PromptFontPreview, TerminalFontPreview } from "./SettingsFontPreviews";
import { MacAppRow } from "./MacAppRow";
import { discoverInstalledFonts, FontFamilyPicker, useFontEnumeration } from "./FontFamilyPicker";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "../ui/number-field";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Slider } from "../ui/slider";
import { Switch } from "../ui/switch";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  backgroundActivityOverrideSettings,
  backgroundActivitySharedPolicySettings,
  durationToSeconds,
  getChangedTypographySettingLabels,
  normalizeIntervalSeconds,
  hasChangedBackgroundActivitySettings,
  resolveBackgroundActivityProfileOption,
} from "./SettingsPanels.logic";
import {
  SettingResetButton,
  SettingsGroup,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
  useSettingsSearchTarget,
  useSettingsSearchTargetId,
} from "./settingsLayout";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { MessageBubble } from "../ui/message-bubble";
import { Radio, RadioGroup } from "../ui/radio-group";
import { Row } from "../ui/row";
import { SettingsChoice, type SettingsOption } from "./settingsParts";
import { searchableSetting } from "./settingsSearch";
import { ProjectFavicon } from "../ProjectFavicon";
import { Text } from "~/components/ui/text";
import { Card } from "~/components/ui/card";
import { List } from "~/components/ui/list";
import { failureWords } from "@t3tools/shared/failureWords";
import { noticeDoor } from "~/lib/notices";
import { Version } from "~/components/ui/version";
import {
  DEFAULT_PROJECT_ORDER,
  PROJECT_ORDER_CHOICES,
  readMenuProjectOrder,
  useProjectOrder,
} from "~/zerops/projectOrderPreference";

/** How an answer appears, in the order the row offers them; word by word only after its warning. */
const ANSWER_CHOICES: ReadonlyArray<SettingsOption<ResponseStreamingMode>> = [
  { value: "paragraph", label: "By paragraph" },
  { value: "turn", label: "When finished" },
  { value: "token", label: "Word by word" },
];

const TIME_CHOICES: ReadonlyArray<SettingsOption<TimestampFormat>> = [
  { value: "locale", label: "As your system" },
  { value: "24-hour", label: "24 h" },
  { value: "12-hour", label: "12 h" },
];

const FOLLOW_UP_CHOICES: ReadonlyArray<SettingsOption<UnifiedSettings["followUps"]>> = [
  { value: "queue", label: "Waits its turn" },
  { value: "steer", label: "Steers it now" },
];

/** How much a Mate checks while nobody looks, less to more. */
const BACKGROUND_CHOICES: ReadonlyArray<SettingsOption<BackgroundActivityProfile>> = [
  { value: "battery-saver", label: "Less" },
  { value: "balanced", label: "Balanced" },
  { value: "performance", label: "More" },
];

const BACKGROUND_ACTIVITY_PROFILE_LABELS: Record<BackgroundActivityProfile, string> = {
  balanced: "Balanced",
  performance: "More",
  "battery-saver": "Less",
};

const BACKGROUND_ACTIVITY_BOOLEAN_OVERRIDES: ReadonlyArray<{
  readonly key: "pauseWhenClientLowPower" | "pauseWhenOnBattery";
  readonly label: string;
}> = [
  { key: "pauseWhenClientLowPower", label: "Pause when your device saves power" },
  { key: "pauseWhenOnBattery", label: "Pause on battery" },
];

function resetBackgroundActivitySettings() {
  return {
    backgroundActivity: DEFAULT_UNIFIED_SETTINGS.backgroundActivity,
  };
}

function backgroundActivityProfileSettings(profile: BackgroundActivityProfile) {
  return {
    backgroundActivity: {
      schemaVersion: 1 as const,
      profile,
      overrides: {},
    },
  };
}

export function useSettingsRestore(onRestored?: () => void) {
  const { appearanceMode, setAppearanceMode } = useTheme();
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();

  const isBackgroundActivityDirty = hasChangedBackgroundActivitySettings(settings);

  const changedSettingLabels = useMemo(
    () => [
      ...(appearanceMode !== "system" ? ["Light or dark"] : []),
      ...(settings.appearanceContrast !== DEFAULT_UNIFIED_SETTINGS.appearanceContrast
        ? ["Contrast"]
        : []),
      ...(settings.glassOpacity !== DEFAULT_UNIFIED_SETTINGS.glassOpacity ? ["Glass"] : []),
      ...(settings.diffColorScheme !== DEFAULT_UNIFIED_SETTINGS.diffColorScheme
        ? ["Added and removed lines"]
        : []),
      ...(settings.timestampFormat !== DEFAULT_UNIFIED_SETTINGS.timestampFormat ? ["Time"] : []),
      ...(settings.sendShortcut !== DEFAULT_UNIFIED_SETTINGS.sendShortcut ? ["Send with"] : []),
      ...(settings.wordWrap !== DEFAULT_UNIFIED_SETTINGS.wordWrap ? ["Wrap long lines"] : []),
      ...getChangedTypographySettingLabels(settings),
      ...(settings.diffIgnoreWhitespace !== DEFAULT_UNIFIED_SETTINGS.diffIgnoreWhitespace
        ? ["Hide whitespace in changes"]
        : []),
      ...(settings.showSkillsInSlashMenu !== DEFAULT_UNIFIED_SETTINGS.showSkillsInSlashMenu
        ? ["Skills in the / menu"]
        : []),
      ...(settings.followUps !== DEFAULT_UNIFIED_SETTINGS.followUps
        ? ["A message while it works"]
        : []),
      ...(settings.responseStreamingMode !== DEFAULT_UNIFIED_SETTINGS.responseStreamingMode
        ? ["Answers appear"]
        : []),
      ...(settings.enableProviderUpdateChecks !==
      DEFAULT_UNIFIED_SETTINGS.enableProviderUpdateChecks
        ? ["Look for newer coding agents"]
        : []),
      ...(settings.adobeExpressPanel ? ["Adobe Express"] : []),
      ...(isBackgroundActivityDirty ? ["Check in the background"] : []),
    ],
    [
      isBackgroundActivityDirty,
      settings.adobeExpressPanel,
      settings.appearanceContrast,
      settings.diffColorScheme,
      settings.followUps,
      settings.diffIgnoreWhitespace,
      settings.fontFamilyCode,
      settings.fontFamilyComposer,
      settings.fontFamilySans,
      settings.fontFamilyTerminal,
      settings.fontSizeCode,
      settings.fontSizeInterface,
      settings.fontSizePrompt,
      settings.fontSizeTerminal,
      settings.glassOpacity,
      settings.responseStreamingMode,
      settings.enableProviderUpdateChecks,
      settings.showSkillsInSlashMenu,
      settings.timestampFormat,
      settings.sendShortcut,
      settings.wordWrap,
      appearanceMode,
    ],
  );

  const restoreDefaults = useCallback(async () => {
    if (changedSettingLabels.length === 0) return;
    const confirmed = await askConfirm({
      title: "Restore default settings?",
      description: `This will reset: ${changedSettingLabels.join(", ")}.`,
      confirm: "Restore defaults",
      tone: "destructive",
    });
    if (!confirmed) return;

    // The stored scheme is re-read after the confirmation dialog: another tab
    // or this one may have changed it while the dialog was open. A failed
    // write leaves the other settings unrestored too.
    if (readAppearanceModePreference() !== "system" && !setAppearanceMode("system")) {
      noticeDoor.add(
        noticeDoor.stacked({
          type: "error",
          title: "Couldn’t restore the color scheme",
          description: "Try again.",
        }),
      );
      return;
    }
    updateSettings({
      adobeExpressPanel: false,
      appearanceContrast: DEFAULT_UNIFIED_SETTINGS.appearanceContrast,
      diffColorScheme: DEFAULT_UNIFIED_SETTINGS.diffColorScheme,
      timestampFormat: DEFAULT_UNIFIED_SETTINGS.timestampFormat,
      sendShortcut: DEFAULT_UNIFIED_SETTINGS.sendShortcut,
      wordWrap: DEFAULT_UNIFIED_SETTINGS.wordWrap,
      diffIgnoreWhitespace: DEFAULT_UNIFIED_SETTINGS.diffIgnoreWhitespace,
      showSkillsInSlashMenu: DEFAULT_UNIFIED_SETTINGS.showSkillsInSlashMenu,
      followUps: DEFAULT_UNIFIED_SETTINGS.followUps,
      glassOpacity: DEFAULT_UNIFIED_SETTINGS.glassOpacity,
      responseStreamingMode: DEFAULT_UNIFIED_SETTINGS.responseStreamingMode,
      enableProviderUpdateChecks: DEFAULT_UNIFIED_SETTINGS.enableProviderUpdateChecks,
      backgroundActivity: DEFAULT_UNIFIED_SETTINGS.backgroundActivity,
      backgroundActivityProfile: DEFAULT_UNIFIED_SETTINGS.backgroundActivityProfile,
      automaticGitFetchInterval: DEFAULT_UNIFIED_SETTINGS.automaticGitFetchInterval,
      fontFamilySans: DEFAULT_UNIFIED_SETTINGS.fontFamilySans,
      fontFamilyComposer: DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer,
      fontFamilyCode: DEFAULT_UNIFIED_SETTINGS.fontFamilyCode,
      fontFamilyTerminal: DEFAULT_UNIFIED_SETTINGS.fontFamilyTerminal,
      fontSizeInterface: DEFAULT_UNIFIED_SETTINGS.fontSizeInterface,
      fontSizePrompt: DEFAULT_UNIFIED_SETTINGS.fontSizePrompt,
      fontSizeCode: DEFAULT_UNIFIED_SETTINGS.fontSizeCode,
      fontSizeTerminal: DEFAULT_UNIFIED_SETTINGS.fontSizeTerminal,
    });
    onRestored?.();
  }, [changedSettingLabels, onRestored, setAppearanceMode, updateSettings]);

  return {
    changedSettingLabels,
    restoreDefaults,
  };
}

function BackgroundActivityAdvancedDialog({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const resolvedBackgroundActivity = resolveServerBackgroundActivitySettings(settings);
  const activeProfile = resolvedBackgroundActivity.profile;
  const automaticGitFetchIntervalSeconds = durationToSeconds(
    resolvedBackgroundActivity.automaticGitFetchInterval,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Check in the background</DialogTitle>
          <DialogDescription>
            How often your Mates refresh what they show while nothing asks them to.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <Card className="overflow-hidden">
            <List>
              <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="text-body font-medium">Shared policy</div>
                  <p className="text-caption leading-relaxed text-muted-foreground">
                    Controls whether background work may run after a subscribed interval fires.
                  </p>
                </div>
                <Select
                  value={activeProfile}
                  onValueChange={(value) => {
                    if (
                      value === "balanced" ||
                      value === "performance" ||
                      value === "battery-saver"
                    ) {
                      updateSettings({
                        backgroundActivity: backgroundActivitySharedPolicySettings(settings, value),
                      });
                    }
                  }}
                >
                  <SelectTrigger className="w-full sm:w-40" aria-label="Shared background policy">
                    <SelectValue>{BACKGROUND_ACTIVITY_PROFILE_LABELS[activeProfile]}</SelectValue>
                  </SelectTrigger>
                  <SelectPopup align="end" alignItemWithTrigger={false}>
                    <SelectItem hideIndicator value="balanced">
                      {BACKGROUND_ACTIVITY_PROFILE_LABELS.balanced}
                    </SelectItem>
                    <SelectItem hideIndicator value="performance">
                      {BACKGROUND_ACTIVITY_PROFILE_LABELS.performance}
                    </SelectItem>
                    <SelectItem hideIndicator value="battery-saver">
                      {BACKGROUND_ACTIVITY_PROFILE_LABELS["battery-saver"]}
                    </SelectItem>
                  </SelectPopup>
                </Select>
              </div>

              <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="text-body font-medium">Git fetch interval</div>
                  <p className="text-caption leading-relaxed text-muted-foreground">
                    Refresh remote branch status in the background.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <NumberField
                    value={automaticGitFetchIntervalSeconds}
                    min={0}
                    step={5}
                    size="sm"
                    className="w-32"
                    onValueChange={(value) =>
                      updateSettings(
                        backgroundActivityOverrideSettings(
                          settings.backgroundActivity,
                          resolvedBackgroundActivity,
                          {
                            automaticGitFetchInterval: Duration.seconds(
                              normalizeIntervalSeconds(value),
                            ),
                          },
                        ),
                      )
                    }
                  >
                    <NumberFieldGroup>
                      <NumberFieldDecrement aria-label="Decrease Git fetch interval" />
                      <NumberFieldInput aria-label="Git fetch interval in seconds" />
                      <NumberFieldIncrement aria-label="Increase Git fetch interval" />
                    </NumberFieldGroup>
                  </NumberField>
                  <Text variant="note">seconds</Text>
                </div>
              </div>

              <div className="grid gap-0 sm:grid-cols-2">
                {BACKGROUND_ACTIVITY_BOOLEAN_OVERRIDES.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3 last:border-b-0 sm:border-r sm:even:border-r-0"
                  >
                    <span className="text-body font-medium">{label}</span>
                    <Switch
                      checked={resolvedBackgroundActivity[key]}
                      onCheckedChange={(checked) =>
                        updateSettings(
                          backgroundActivityOverrideSettings(
                            settings.backgroundActivity,
                            resolvedBackgroundActivity,
                            {
                              [key]: Boolean(checked),
                            },
                          ),
                        )
                      }
                      aria-label={label}
                    />
                  </label>
                ))}
              </div>
            </List>
          </Card>
        </DialogPanel>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => updateSettings(resetBackgroundActivitySettings())}
          >
            Reset all
          </Button>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const LOOKS = [
  { mode: "system", label: "As your system" },
  { mode: "light", label: "Light" },
  { mode: "dark", label: "Dark" },
] as const satisfies ReadonlyArray<{ readonly mode: ThemePreferenceMode; readonly label: string }>;

const LOOK_INKS = {
  light: getThemeColorsForAppearance(ZEROPS_THEME, "light"),
  dark: getThemeColorsForAppearance(ZEROPS_THEME, "dark"),
} as const;

const MINI_FACES = ["sky", "amber", "olive", "rose", "violet"] as const;

/**
 * Mate itself, small, in one appearance's own colours whatever the page wears: its menu with the
 * capsule at the top, faces with their two lines, a conversation and the box you write in.
 */
function MiniMate({ look }: { readonly look: "light" | "dark" }) {
  const ink = LOOK_INKS[look];
  if (ink === null) return null;
  return (
    <svg
      aria-hidden="true"
      className="block size-full"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 264 150"
    >
      <rect fill={ink.canvas} height="150" width="264" />
      <rect fill={ink.sidebar} height="150" width="86" />
      <rect fill={ink.updateSurface} height="13" rx="6.5" width="34" x="8" y="8" />
      <rect fill={ink.update} height="7" rx="2" width="6" x="13" y="11" />
      <circle cx="28" cy="14.5" fill="var(--zerops-mate-tint-sand)" r="4.5" />
      {MINI_FACES.map((tint, at) => (
        <g key={tint} transform={`translate(0 ${String(32 + at * 23)})`}>
          <rect fill={`var(--zerops-mate-tint-${tint})`} height="12" rx="4.5" width="12" x="9" />
          <rect
            fill={ink.text}
            height="3"
            opacity="0.8"
            rx="1.5"
            width={[30, 26, 34, 22, 28][at]}
            x="27"
            y="1.5"
          />
          <rect
            fill={ink.mutedForeground}
            height="3"
            opacity="0.45"
            rx="1.5"
            width={[46, 42, 38, 48, 36][at]}
            x="27"
            y="7.5"
          />
        </g>
      ))}
      <rect fill={ink.messageSurface} height="16" rx="6" width="74" x="172" y="24" />
      <rect
        fill={ink.mutedForeground}
        height="3"
        opacity="0.45"
        rx="1.5"
        width="56"
        x="181"
        y="30.5"
      />
      {[54, 63, 72].map((y, at) => (
        <rect
          fill={ink.text}
          height="3"
          key={y}
          opacity="0.62"
          rx="1.5"
          width={[118, 104, 66][at]}
          x="104"
          y={y}
        />
      ))}
      <rect fill={ink.surface} height="26" rx="7" stroke={ink.border} width="142" x="104" y="112" />
      <rect
        fill={ink.mutedForeground}
        height="3"
        opacity="0.45"
        rx="1.5"
        width="60"
        x="113"
        y="121"
      />
      <circle cx="235" cy="125" fill={ink.text} r="6" />
    </svg>
  );
}

/** The system's look: light on its left, dark on a diagonal to its right. */
const SYSTEM_SPLIT = { clipPath: "polygon(58% 0, 100% 0, 100% 100%, 42% 100%)" } as const;

/** Light, dark or as the system: one radio group, each choice drawn as Mate in that look. */
function LookChoice() {
  const { appearanceMode, setAppearanceMode } = useTheme();
  const { id, title } = searchableSetting("color-scheme");
  const targetRef = useSettingsSearchTarget<HTMLDivElement>(id);
  return (
    <RadioGroup
      aria-label={title}
      id={id}
      layout="row"
      onValueChange={(next) => {
        const picked = LOOKS.find((look) => look.mode === next);
        if (picked === undefined || setAppearanceMode(picked.mode)) return;
        noticeDoor.add(
          noticeDoor.stacked({
            type: "error",
            title: "Couldn’t save the look",
            description: "Try again.",
          }),
        );
      }}
      ref={targetRef}
      tabIndex={-1}
      value={appearanceMode}
    >
      {LOOKS.map((look) => (
        <label className="group/look grid min-w-0 cursor-pointer gap-2.5" key={look.mode}>
          <span
            className={cn(
              "relative block aspect-video overflow-hidden rounded-card transition-shadow duration-150 ease-out-strong",
              appearanceMode === look.mode
                ? "ring-2 ring-primary"
                : "ring-1 ring-border group-hover/look:ring-foreground/30",
            )}
          >
            {look.mode === "system" ? (
              <>
                <MiniMate look="light" />
                <span className="absolute inset-0" style={SYSTEM_SPLIT}>
                  <MiniMate look="dark" />
                </span>
              </>
            ) : (
              <MiniMate look={look.mode} />
            )}
          </span>
          <Text className="flex min-w-0 items-center gap-2" variant="heading">
            <Radio value={look.mode} />
            <span className="truncate">{look.label}</span>
          </Text>
        </label>
      ))}
    </RadioGroup>
  );
}

/**
 * What the rows under it change, drawn by the app's own parts: the person's message, an answer and
 * a change in the diff panel's renderer, so contrast, the diff's colours and the fonts show here as
 * everywhere.
 */
function AppearanceSample() {
  return (
    <div className="flex flex-col gap-4 px-5 py-5">
      <div className="flex justify-end ps-16">
        <MessageBubble>Say hello by name on the start page.</MessageBubble>
      </div>
      <p className="m-0 text-prose text-foreground">
        Done. It greets people by their first name and falls back to “Hello” when there is none.
      </p>
      {/* The diff renders a beat after the page: its room is held so nothing under it moves. */}
      <div className="min-h-32">
        <CodeFontPreview />
      </div>
    </div>
  );
}

const DIFF_CHOICES: ReadonlyArray<SettingsOption<UnifiedSettings["diffColorScheme"]>> = [
  { value: "red-green", label: "Green and red" },
  { value: "blue-orange", label: "Blue and orange" },
];

/** A slider and its value in figures, the value read out with it. */
function PercentSlider({
  id,
  label,
  min,
  max,
  value,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <div className="flex w-full items-center gap-3 sm:w-60">
      <Slider
        aria-label={label}
        className="min-w-0 flex-1"
        id={id}
        max={max}
        min={min}
        onValueChange={onChange}
        step={5}
        value={value}
      />
      <Text className="w-10 shrink-0 text-end" render={<output htmlFor={id} />} variant="meta">
        {value} %
      </Text>
    </div>
  );
}

export function AppearanceSettingsPanel() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <SettingsPageContainer>
      <LookChoice />
      <SettingsGroup title="Try it here">
        <AppearanceSample />
        <SettingsRow
          {...searchableSetting("setting-appearance-contrast")}
          resetAction={resetTo(
            settings.appearanceContrast !== DEFAULT_UNIFIED_SETTINGS.appearanceContrast,
            "contrast",
            () =>
              updateSettings({ appearanceContrast: DEFAULT_UNIFIED_SETTINGS.appearanceContrast }),
          )}
          control={
            <PercentSlider
              id="appearance-contrast"
              label="Contrast"
              max={MAX_APPEARANCE_CONTRAST}
              min={MIN_APPEARANCE_CONTRAST}
              onChange={(appearanceContrast) => updateSettings({ appearanceContrast })}
              value={settings.appearanceContrast}
            />
          }
        />
        <SettingsRow
          {...searchableSetting("setting-glass-opacity")}
          description="The notices and tabs over the box you write in"
          resetAction={resetTo(
            settings.glassOpacity !== DEFAULT_UNIFIED_SETTINGS.glassOpacity,
            "glass",
            () => updateSettings({ glassOpacity: DEFAULT_UNIFIED_SETTINGS.glassOpacity }),
          )}
          control={
            <PercentSlider
              id="glass-opacity"
              label="Glass"
              max={MAX_GLASS_OPACITY}
              min={MIN_GLASS_OPACITY}
              onChange={(glassOpacity) => updateSettings({ glassOpacity })}
              value={settings.glassOpacity}
            />
          }
        />
        <SettingsRow
          {...searchableSetting("diff-color-scheme")}
          resetAction={resetTo(
            settings.diffColorScheme !== DEFAULT_UNIFIED_SETTINGS.diffColorScheme,
            "added and removed lines",
            () => updateSettings({ diffColorScheme: DEFAULT_UNIFIED_SETTINGS.diffColorScheme }),
          )}
          control={
            <SettingsChoice
              label="Added and removed lines"
              onChange={(diffColorScheme) => updateSettings({ diffColorScheme })}
              options={DIFF_CHOICES}
              value={settings.diffColorScheme}
            />
          }
        />
        <TypeRows />
      </SettingsGroup>
    </SettingsPageContainer>
  );
}

function useFontDefaultFamilies() {
  const settings = usePrimarySettings();
  // An unset preference shows the first available face in its default stack,
  // so the bundled interface default resolves to Roboto while the code default
  // still follows the first installed monospace face.
  const defaults = useMemo(
    () => ({
      sans: resolveDefaultFamilyLabel(DEFAULT_SANS_FONT_STACK) ?? "System default",
      code: resolveDefaultFamilyLabel(DEFAULT_CODE_FONT_STACK) ?? "System monospace",
    }),
    [],
  );
  return {
    sans: defaults.sans,
    code: defaults.code,
    // The composer inherits whatever the interface preference resolves to.
    interfaceFamily: settings.fontFamilySans.trim() || defaults.sans,
  };
}

function InterfaceFontRow() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const defaults = useFontDefaultFamilies();
  return (
    <FontFamilySettingsRow
      {...searchableSetting("interface-font")}
      defaultFamily={defaults.sans}
      defaultValue={DEFAULT_UNIFIED_SETTINGS.fontFamilySans}
      value={settings.fontFamilySans}
      onValueChange={(fontFamilySans) => updateSettings({ fontFamilySans })}
      onReset={() =>
        updateSettings({
          fontFamilySans: DEFAULT_UNIFIED_SETTINGS.fontFamilySans,
          fontSizeInterface: DEFAULT_UNIFIED_SETTINGS.fontSizeInterface,
        })
      }
      size={{
        label: "Size of words",
        min: MIN_INTERFACE_FONT_SIZE,
        max: MAX_INTERFACE_FONT_SIZE,
        value: settings.fontSizeInterface,
        defaultValue: DEFAULT_UNIFIED_SETTINGS.fontSizeInterface,
        onChange: (fontSizeInterface) => updateSettings({ fontSizeInterface }),
      }}
    />
  );
}

function PromptFontRow() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const defaults = useFontDefaultFamilies();
  return (
    <FontFamilySettingsRow
      {...searchableSetting("prompt-font")}
      description="Mono works well here"
      defaultFamily={defaults.interfaceFamily}
      defaultValue={DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer}
      value={settings.fontFamilyComposer}
      onValueChange={(fontFamilyComposer) => updateSettings({ fontFamilyComposer })}
      onReset={() =>
        updateSettings({
          fontFamilyComposer: DEFAULT_UNIFIED_SETTINGS.fontFamilyComposer,
          fontSizePrompt: DEFAULT_UNIFIED_SETTINGS.fontSizePrompt,
        })
      }
      size={{
        label: "Size in the writing box",
        min: MIN_PROMPT_FONT_SIZE,
        max: MAX_PROMPT_FONT_SIZE,
        value: settings.fontSizePrompt,
        defaultValue: DEFAULT_UNIFIED_SETTINGS.fontSizePrompt,
        onChange: (fontSizePrompt) => updateSettings({ fontSizePrompt }),
      }}
      preview={<PromptFontPreview />}
    />
  );
}

/** Code's font; the terminal's too until More about type gives the terminal its own. */
function CodeFontRow({ ownTerminal }: { readonly ownTerminal: boolean }) {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const defaults = useFontDefaultFamilies();
  return (
    <FontFamilySettingsRow
      {...searchableSetting("code-font")}
      {...(ownTerminal ? { title: "Code" } : {})}
      defaultFamily={defaults.code}
      defaultValue={DEFAULT_UNIFIED_SETTINGS.fontFamilyCode}
      value={settings.fontFamilyCode}
      onValueChange={(fontFamilyCode) => updateSettings({ fontFamilyCode })}
      onReset={() =>
        updateSettings({
          fontFamilyCode: DEFAULT_UNIFIED_SETTINGS.fontFamilyCode,
          fontSizeCode: DEFAULT_UNIFIED_SETTINGS.fontSizeCode,
        })
      }
      requireMonospace
      size={{
        label: "Size of code",
        min: MIN_CODE_FONT_SIZE,
        max: MAX_CODE_FONT_SIZE,
        value: settings.fontSizeCode,
        defaultValue: DEFAULT_UNIFIED_SETTINGS.fontSizeCode,
        onChange: (fontSizeCode) => updateSettings({ fontSizeCode }),
      }}
    />
  );
}

function TerminalFontRow() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const defaults = useFontDefaultFamilies();
  return (
    <FontFamilySettingsRow
      {...searchableSetting("terminal-font")}
      defaultFamily={defaults.code}
      defaultValue={DEFAULT_UNIFIED_SETTINGS.fontFamilyTerminal}
      value={settings.fontFamilyTerminal}
      onValueChange={(fontFamilyTerminal) => updateSettings({ fontFamilyTerminal })}
      onReset={() =>
        updateSettings({
          fontFamilyTerminal: DEFAULT_UNIFIED_SETTINGS.fontFamilyTerminal,
          fontSizeTerminal: DEFAULT_UNIFIED_SETTINGS.fontSizeTerminal,
        })
      }
      requireMonospace
      size={{
        label: "Size in the terminal",
        min: MIN_TERMINAL_FONT_SIZE,
        max: MAX_TERMINAL_FONT_SIZE,
        value: settings.fontSizeTerminal,
        defaultValue: DEFAULT_UNIFIED_SETTINGS.fontSizeTerminal,
        onChange: (fontSizeTerminal) => updateSettings({ fontSizeTerminal }),
      }}
      preview={
        <TerminalFontPreview
          family={resolveTerminalFontPreference({
            advanced: true,
            code: settings.fontFamilyCode,
            terminal: settings.fontFamilyTerminal,
          })}
          size={settings.fontSizeTerminal}
        />
      }
    />
  );
}

function FontSmoothingRow() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  if (!isMacPlatform(navigator.platform)) return null;
  return (
    <SettingsRow
      {...searchableSetting("font-smoothing")}
      description="Thinner strokes than the Mac's own"
      resetAction={resetTo(
        settings.fontSmoothing !== DEFAULT_UNIFIED_SETTINGS.fontSmoothing,
        "lighter letters",
        () => updateSettings({ fontSmoothing: DEFAULT_UNIFIED_SETTINGS.fontSmoothing }),
      )}
      control={
        <Switch
          aria-label="Lighter letters"
          checked={settings.fontSmoothing}
          onCheckedChange={(checked) => updateSettings({ fontSmoothing: Boolean(checked) })}
        />
      }
    />
  );
}

function WordWrapRow() {
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  return (
    <SettingsRow
      {...searchableSetting("word-wrap")}
      description="Code, tables, changes and files"
      resetAction={resetTo(
        settings.wordWrap !== DEFAULT_UNIFIED_SETTINGS.wordWrap,
        "wrap long lines",
        () => updateSettings({ wordWrap: DEFAULT_UNIFIED_SETTINGS.wordWrap }),
      )}
      control={
        <Switch
          aria-label="Wrap long lines"
          checked={settings.wordWrap}
          onCheckedChange={(checked) => updateSettings({ wordWrap: Boolean(checked) })}
        />
      }
    />
  );
}

// Font smoothing only renders on macOS, so a search jump to it elsewhere
// must not unfold the type rows: the target would never mount to be scrolled to.
const MORE_ABOUT_TYPE_TARGET_IDS: ReadonlySet<string> = new Set([
  "prompt-font",
  "terminal-font",
  ...(typeof navigator !== "undefined" && isMacPlatform(navigator.platform)
    ? ["font-smoothing"]
    : []),
]);

/**
 * The fonts: words, and code with the terminal, in sight; More about type unfolds in place the
 * writing box and the terminal with fonts of their own (the terminal then no longer follows code)
 * and the Mac's lighter letters. Unfolded stays unfolded on this device, and a search jump to a row
 * inside unfolds it so the row is there to land on.
 */
function TypeRows() {
  const [ownFonts, setOwnFonts] = typographyAdvancedPreference.useValue();
  const searchTargetId = useSettingsSearchTargetId();
  // Unfold once per search jump; the handled id lets the person fold it again without the
  // still-set target unfolding it at once.
  const lastUnfoldedTargetRef = useRef<string | null>(null);
  useEffect(() => {
    if (searchTargetId === null || !MORE_ABOUT_TYPE_TARGET_IDS.has(searchTargetId)) return;
    if (lastUnfoldedTargetRef.current === searchTargetId) return;
    lastUnfoldedTargetRef.current = searchTargetId;
    setOwnFonts(true);
  }, [searchTargetId, setOwnFonts]);
  return (
    <>
      <InterfaceFontRow />
      <CodeFontRow ownTerminal={ownFonts} />
      <WordWrapRow />
      <Collapsible onOpenChange={(open) => setOwnFonts(open)} open={ownFonts}>
        <div className="px-2.5 py-1">
          <CollapsibleTrigger
            nativeButton={false}
            render={
              <Row
                control={
                  <ChevronDownIcon
                    aria-hidden="true"
                    className="size-4 text-muted-foreground transition-transform duration-200 ease-out-strong group-aria-expanded/row:rotate-180 motion-reduce:transition-none"
                  />
                }
                controlStays
                line="The writing box and the terminal each with a font of their own"
                lineWraps
                pressable
                title="More about type"
              />
            }
          />
        </div>
        <CollapsiblePanel>
          <List edges="top">
            <PromptFontRow />
            <TerminalFontRow />
            <FontSmoothingRow />
          </List>
        </CollapsiblePanel>
      </Collapsible>
    </>
  );
}

function FontFamilySettingsRow({
  id,
  title,
  description,
  defaultFamily,
  defaultValue,
  preview,
  value,
  onValueChange,
  onReset,
  requireMonospace = false,
  size,
}: {
  id?: string;
  title: string;
  description?: string;
  /** What an unset preference renders as, e.g. "Menlo". */
  defaultFamily: string;
  /** The persisted family value supplied by the unified settings defaults. */
  defaultValue: string;
  preview?: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  onReset: () => void;
  requireMonospace?: boolean;
  size: {
    label: string;
    min: number;
    max: number;
    value: number;
    defaultValue: number;
    onChange: (v: number) => void;
  };
}) {
  const trimmed = value.trim();
  // The fallback input edits a draft; the preference only commits once typing
  // pauses and the text probes as an available font (or is an explicit
  // clear), so the current font holds and nothing reflows mid-word.
  const [draft, setDraft] = useState(value);
  const [draftSettled, setDraftSettled] = useState(true);
  const commitTimerRef = useRef<number | null>(null);
  const lastValueRef = useRef(value);
  if (lastValueRef.current !== value) {
    // The committed value changed externally (hydration, reset, picker
    // selection); adopt it and drop any pending commit of a stale draft.
    lastValueRef.current = value;
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    setDraft(value);
    setDraftSettled(true);
  }
  useEffect(
    () => () => {
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
    },
    [],
  );
  const acceptsFamily = (candidate: string) =>
    isFontFamilyAvailable(candidate) && (!requireMonospace || isMonospaceFamily(candidate));
  const commitDraft = (next: string) => {
    setDraftSettled(true);
    // A rejected name stays in the field, flagged: the terminal would silently
    // fall back to its default, so the row must not claim it took the value.
    if (next.trim().length === 0 || acceptsFamily(next)) {
      onValueChange(next);
    }
  };
  const flushDraft = () => {
    if (commitTimerRef.current === null) return;
    window.clearTimeout(commitTimerRef.current);
    commitTimerRef.current = null;
    commitDraft(draft);
  };
  const draftTrimmed = draft.trim();
  // Flag an unknown name only once typing pauses, and never for an empty
  // field - that is the starting state, not a rejected entry.
  const draftPending = draftSettled && draftTrimmed.length > 0 && draftTrimmed !== trimmed;
  const resetToDefault = () => {
    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    setDraft(defaultValue);
    setDraftSettled(true);
    onReset();
  };
  const resetAction =
    value !== defaultValue || size.value !== size.defaultValue ? (
      <SettingResetButton label={title.toLowerCase()} onClick={resetToDefault} />
    ) : null;
  const fontEnumeration = useFontEnumeration();
  // Everyone starts on the plain input; focusing it is the user gesture that
  // runs font discovery. Where the engine can enumerate, the control then
  // upgrades to the picker - popped open when the swap happens under focus,
  // so the interaction continues without a second click.
  const inputFocusedRef = useRef(false);
  const familyControl =
    fontEnumeration.status === "granted" ? (
      <FontFamilyPicker
        ariaLabel={`${title} family`}
        defaultFamily={defaultFamily}
        selectedFamily={trimmed}
        requireMonospace={requireMonospace}
        initialOpen={inputFocusedRef.current}
        onSelect={onValueChange}
      />
    ) : (
      <Input
        aria-label={`${title} family`}
        aria-invalid={draftPending || undefined}
        autoCapitalize="off"
        autoComplete="off"
        className="min-w-0 flex-1"
        maxLength={200}
        onFocus={() => {
          inputFocusedRef.current = true;
          discoverInstalledFonts();
        }}
        onBlur={() => {
          inputFocusedRef.current = false;
          flushDraft();
        }}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setDraft(next);
          setDraftSettled(false);
          if (commitTimerRef.current !== null) {
            window.clearTimeout(commitTimerRef.current);
          }
          commitTimerRef.current = window.setTimeout(() => {
            commitTimerRef.current = null;
            commitDraft(next);
          }, 400);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") flushDraft();
          if (event.key === "Escape") {
            // Discard uncommitted typing without closing the settings page,
            // which is what an unhandled Escape does.
            event.preventDefault();
            event.stopPropagation();
            if (commitTimerRef.current !== null) {
              window.clearTimeout(commitTimerRef.current);
              commitTimerRef.current = null;
            }
            setDraft(value);
            setDraftSettled(true);
          }
        }}
        placeholder={defaultFamily}
        spellCheck={false}
        value={draft}
      />
    );
  const control = (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <div className="min-w-0 flex-1 sm:w-44 sm:flex-none">{familyControl}</div>
      <Select
        value={String(size.value)}
        onValueChange={(next) => {
          if (typeof next !== "string") return;
          const parsed = Number(next);
          if (Number.isInteger(parsed) && parsed >= size.min && parsed <= size.max) {
            size.onChange(parsed);
          }
        }}
      >
        <SelectTrigger className="w-22 shrink-0" aria-label={size.label}>
          <SelectValue>{size.value} px</SelectValue>
        </SelectTrigger>
        <SelectPopup align="end" alignItemWithTrigger={false}>
          {Array.from({ length: size.max - size.min + 1 }, (_, index) => size.min + index).map(
            (px) => (
              <SelectItem hideIndicator key={px} value={String(px)}>
                {px} px
              </SelectItem>
            ),
          )}
        </SelectPopup>
      </Select>
    </div>
  );
  return (
    <SettingsRow
      {...(id !== undefined ? { id } : {})}
      title={title}
      {...(description === undefined ? {} : { description })}
      resetAction={resetAction}
      control={control}
    >
      {preview === undefined ? null : <div className="px-2.5 pb-2">{preview}</div>}
    </SettingsRow>
  );
}

/**
 * Gate in front of word by word. The primary action steers the person to paragraphs; word by word
 * is the quiet option.
 */
function TokenStreamingWarningDialog({
  open,
  onOpenChange,
  onConfirm,
  onUseParagraphs,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onUseParagraphs: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Word by word is harder to read"
      description="Every word repaints the message as it arrives: slower, harder to read, and more work for every device you have open. It stays only for those who still rely on it."
      confirm="Use paragraphs"
      tone="primary"
      onConfirm={onUseParagraphs}
      aside={{ label: "Use word by word", onPress: onConfirm }}
    />
  );
}

/** A row's way back to its default, there only while its value differs. */
function resetTo(changed: boolean, label: string, onReset: () => void): ReactNode {
  return changed ? <SettingResetButton label={label} onClick={onReset} /> : null;
}

/**
 * The person's own settings, grouped by when they meet them: writing to a Mate, reading its
 * answers, while they are away, the menu, Labs and the app itself. Every choice stands in sight.
 */
export function GeneralSettingsPanel() {
  const modifierLabel = isMacPlatform(navigator.platform) ? "⌘" : "Ctrl";
  const sendChoices: ReadonlyArray<SettingsOption<UnifiedSettings["sendShortcut"]>> = [
    { value: "enter", label: "Enter" },
    { value: "mod-enter-multiline", label: `${modifierLabel} Enter for many lines` },
    { value: "mod-enter", label: `${modifierLabel} Enter` },
  ];
  const settings = usePrimarySettings();
  const updateSettings = useUpdatePrimarySettings();
  const projectOrder = useProjectOrder();
  const [backgroundActivityDialogOpen, setBackgroundActivityDialogOpen] = useState(false);
  const [tokenStreamingWarningOpen, setTokenStreamingWarningOpen] = useState(false);

  const resolvedBackgroundActivity = resolveServerBackgroundActivitySettings(settings);
  const setByHand = resolveBackgroundActivityProfileOption(settings) === "advanced";
  const canResetBackgroundActivity = !Equal.equals(
    settings.backgroundActivity,
    DEFAULT_UNIFIED_SETTINGS.backgroundActivity,
  );

  return (
    <SettingsPageContainer>
      <SettingsGroup title="Writing to a Mate">
        <SettingsRow
          {...searchableSetting("send-shortcut")}
          resetAction={resetTo(
            settings.sendShortcut !== DEFAULT_UNIFIED_SETTINGS.sendShortcut,
            "send with",
            () => updateSettings({ sendShortcut: DEFAULT_UNIFIED_SETTINGS.sendShortcut }),
          )}
          control={
            <SettingsChoice
              label="Send with"
              onChange={(sendShortcut) => updateSettings({ sendShortcut })}
              options={sendChoices}
              value={settings.sendShortcut}
            />
          }
        />
        <SettingsRow
          {...searchableSetting("follow-up-behavior")}
          resetAction={resetTo(
            settings.followUps !== DEFAULT_UNIFIED_SETTINGS.followUps,
            "a message while it works",
            () => updateSettings({ followUps: DEFAULT_UNIFIED_SETTINGS.followUps }),
          )}
          control={
            <SettingsChoice
              label="A message while it works"
              onChange={(followUps) => updateSettings({ followUps })}
              options={FOLLOW_UP_CHOICES}
              value={settings.followUps}
            />
          }
        />
        <SettingsRow
          {...searchableSetting("skills-in-slash-menu")}
          description="Always there when you type $"
          resetAction={resetTo(
            settings.showSkillsInSlashMenu !== DEFAULT_UNIFIED_SETTINGS.showSkillsInSlashMenu,
            "skills in the / menu",
            () =>
              updateSettings({
                showSkillsInSlashMenu: DEFAULT_UNIFIED_SETTINGS.showSkillsInSlashMenu,
              }),
          )}
          control={
            <Switch
              aria-label="Skills in the / menu"
              checked={settings.showSkillsInSlashMenu}
              onCheckedChange={(checked) =>
                updateSettings({ showSkillsInSlashMenu: Boolean(checked) })
              }
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Reading">
        <SettingsRow
          {...searchableSetting("response-streaming")}
          resetAction={resetTo(
            settings.responseStreamingMode !== DEFAULT_UNIFIED_SETTINGS.responseStreamingMode,
            "answers appear",
            () =>
              updateSettings({
                responseStreamingMode: DEFAULT_UNIFIED_SETTINGS.responseStreamingMode,
              }),
          )}
          control={
            <>
              <SettingsChoice
                label="Answers appear"
                onChange={(responseStreamingMode) => {
                  // Word by word is asked for twice: its warning says why paragraphs read better.
                  if (responseStreamingMode === "token") setTokenStreamingWarningOpen(true);
                  else updateSettings({ responseStreamingMode });
                }}
                options={ANSWER_CHOICES}
                value={settings.responseStreamingMode}
              />
              <TokenStreamingWarningDialog
                open={tokenStreamingWarningOpen}
                onOpenChange={setTokenStreamingWarningOpen}
                onConfirm={() => {
                  updateSettings({ responseStreamingMode: "token" });
                  setTokenStreamingWarningOpen(false);
                }}
                onUseParagraphs={() => {
                  updateSettings({ responseStreamingMode: "paragraph" });
                  setTokenStreamingWarningOpen(false);
                }}
              />
            </>
          }
        />
        <SettingsRow
          {...searchableSetting("time-format")}
          resetAction={resetTo(
            settings.timestampFormat !== DEFAULT_UNIFIED_SETTINGS.timestampFormat,
            "time",
            () => updateSettings({ timestampFormat: DEFAULT_UNIFIED_SETTINGS.timestampFormat }),
          )}
          control={
            <SettingsChoice
              label="Time"
              onChange={(timestampFormat) => updateSettings({ timestampFormat })}
              options={TIME_CHOICES}
              value={settings.timestampFormat}
            />
          }
        />
        <SettingsRow
          {...searchableSetting("hide-whitespace-changes")}
          resetAction={resetTo(
            settings.diffIgnoreWhitespace !== DEFAULT_UNIFIED_SETTINGS.diffIgnoreWhitespace,
            "hide whitespace in changes",
            () =>
              updateSettings({
                diffIgnoreWhitespace: DEFAULT_UNIFIED_SETTINGS.diffIgnoreWhitespace,
              }),
          )}
          control={
            <Switch
              aria-label="Hide whitespace in changes"
              checked={settings.diffIgnoreWhitespace}
              onCheckedChange={(checked) =>
                updateSettings({ diffIgnoreWhitespace: Boolean(checked) })
              }
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="While you are away">
        <SettingsRow
          {...searchableSetting("background-activity")}
          {...(setByHand ? { description: "Set by hand" } : {})}
          resetAction={resetTo(canResetBackgroundActivity, "check in the background", () =>
            updateSettings(resetBackgroundActivitySettings()),
          )}
          control={
            <>
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      aria-label="Set it by hand"
                      onClick={() => setBackgroundActivityDialogOpen(true)}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <SlidersHorizontalIcon />
                    </Button>
                  }
                />
                <TooltipPopup side="top">Set it by hand</TooltipPopup>
              </Tooltip>
              <SettingsChoice
                label="Check in the background"
                onChange={(profile) => updateSettings(backgroundActivityProfileSettings(profile))}
                options={BACKGROUND_CHOICES}
                value={resolvedBackgroundActivity.profile}
              />
              <BackgroundActivityAdvancedDialog
                open={backgroundActivityDialogOpen}
                onOpenChange={setBackgroundActivityDialogOpen}
              />
            </>
          }
        />
        <SettingsRow
          {...searchableSetting("provider-update-checks")}
          resetAction={resetTo(
            settings.enableProviderUpdateChecks !==
              DEFAULT_UNIFIED_SETTINGS.enableProviderUpdateChecks,
            "look for newer coding agents",
            () =>
              updateSettings({
                enableProviderUpdateChecks: DEFAULT_UNIFIED_SETTINGS.enableProviderUpdateChecks,
              }),
          )}
          control={
            <Switch
              aria-label="Look for newer coding agents"
              checked={settings.enableProviderUpdateChecks}
              onCheckedChange={(checked) =>
                updateSettings({ enableProviderUpdateChecks: Boolean(checked) })
              }
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="The menu">
        <SettingsRow
          {...searchableSetting("menu-order")}
          resetAction={resetTo(projectOrder.order !== DEFAULT_PROJECT_ORDER, "Mates by", () =>
            projectOrder.choose(DEFAULT_PROJECT_ORDER, readMenuProjectOrder()),
          )}
          control={
            <SettingsChoice
              label="Mates by"
              onChange={(order) => projectOrder.choose(order, readMenuProjectOrder())}
              options={PROJECT_ORDER_CHOICES}
              value={projectOrder.order}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Labs">
        <SettingsRow
          {...searchableSetting("labs-adobe-express")}
          description={
            expressClientId === null
              ? "Not set up in this build"
              : "Edit pictures beside the conversation"
          }
          control={
            <Switch
              aria-label="Adobe Express"
              checked={settings.adobeExpressPanel}
              disabled={expressClientId === null}
              onCheckedChange={(checked) => updateSettings({ adobeExpressPanel: Boolean(checked) })}
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="App">
        <MacAppRow />
        <SettingsRow
          title="Version"
          control={
            <Text variant="meta">
              <Version>{APP_VERSION}</Version>
              {APP_COMMIT ? ` · ${APP_COMMIT.slice(0, 7)}` : null}
            </Text>
          }
        />
      </SettingsGroup>
    </SettingsPageContainer>
  );
}

export function ArchivedThreadsPanel() {
  const projects = useProjects();
  const { unarchiveThread } = useThreadActions();
  const environmentIds = useMemo(
    () => [...new Set(projects.map((project) => project.environmentId))],
    [projects],
  );
  const {
    snapshots: archivedSnapshots,
    failures: archiveFailures,
    isLoading: isLoadingArchive,
    refresh: refreshArchivedThreads,
  } = useArchivedThreadSnapshots(environmentIds);
  // Each Mate whose archive could not be read gets its own row, titled like the archive's groups.
  const failedArchives = useMemo(
    () =>
      archiveFailures.map((failure) => ({
        ...failure,
        name: projects
          .filter((project) => project.environmentId === failure.environmentId)
          .map((project) => project.title)
          .join(", "),
      })),
    [archiveFailures, projects],
  );

  const archivedGroups = useMemo(() => {
    const projectsByEnvironmentAndId = new Map(
      archivedSnapshots.flatMap(({ environmentId, snapshot }) =>
        snapshot.projects.map(
          (project) =>
            [
              `${environmentId}:${project.id}`,
              {
                id: project.id,
                environmentId,
                name: project.title,
                cwd: project.workspaceRoot,
                faviconPath: project.faviconPath,
              },
            ] as const,
        ),
      ),
    );
    const threads = archivedSnapshots.flatMap(({ environmentId, snapshot }) =>
      snapshot.threads.map((thread) => ({
        ...thread,
        environmentId,
      })),
    );

    const archivedProjects = Array.from(projectsByEnvironmentAndId.values());
    const groups: Array<{
      readonly project: (typeof archivedProjects)[number];
      readonly threads: Array<(typeof threads)[number]>;
    }> = [];
    for (const project of archivedProjects) {
      const projectThreads: Array<(typeof threads)[number]> = [];
      for (const thread of threads) {
        if (thread.projectId === project.id && thread.environmentId === project.environmentId) {
          projectThreads.push(thread);
        }
      }
      if (projectThreads.length > 0) {
        groups.push({
          project,
          threads: projectThreads.toSorted((left, right) => {
            const leftKey = left.archivedAt ?? left.createdAt;
            const rightKey = right.archivedAt ?? right.createdAt;
            return rightKey.localeCompare(leftKey) || right.id.localeCompare(left.id);
          }),
        });
      }
    }
    return groups;
  }, [archivedSnapshots]);

  const handleArchivedThreadContextMenu = useCallback(
    async (threadRef: ScopedThreadRef, position: { x: number; y: number }) => {
      const api = readLocalApi();
      if (!api) return;
      const clicked = await api.contextMenu.show(
        [{ id: "unarchive", label: "Unarchive" }],
        position,
      );

      if (clicked === "unarchive") {
        const result = await unarchiveThread(threadRef);
        if (result._tag === "Success") {
          refreshArchivedThreads();
        } else if (!isAtomCommandInterrupted(result)) {
          const error = squashAtomCommandFailure(result);
          noticeDoor.add(
            noticeDoor.stacked({
              type: "error",
              title: "Failed to unarchive thread",
              description: failureWords(error, "An error occurred."),
            }),
          );
        }
        return;
      }
    },
    [refreshArchivedThreads, unarchiveThread],
  );
  // Nothing read and some Mate refused: its row below says it, never an empty archive.
  const onlyFailures = archivedSnapshots.length === 0 && failedArchives.length > 0;

  return (
    <SettingsPageContainer>
      <Text className="max-sm:px-3" render={<p />} variant="note">
        Only Mates the app is connected to.
      </Text>
      {archivedGroups.length === 0 && (isLoadingArchive || !onlyFailures) ? (
        <SettingsSection
          id={isLoadingArchive ? undefined : searchableSetting("archive").id}
          title={searchableSetting("archive").title}
        >
          {isLoadingArchive ? (
            <Loading count={2} label="Archived chats" shape="rows" />
          ) : archivedSnapshots.length > 0 || environmentIds.length === 0 ? (
            <EmptyState mark={<ArchiveIcon />} size="row">
              No archived chats. A chat you archive shows up here.
            </EmptyState>
          ) : (
            <EmptyState mark={<ArchiveIcon />} size="row">
              Archived chats show here once a Mate connects.
            </EmptyState>
          )}
        </SettingsSection>
      ) : null}
      {archivedGroups.map(({ project, threads: projectThreads }, index) => (
        <SettingsSection
          key={project.id}
          id={index === 0 ? searchableSetting("archive").id : undefined}
          title={project.name}
          icon={
            <ProjectFavicon
              environmentId={project.environmentId}
              cwd={project.cwd}
              faviconPath={project.faviconPath}
            />
          }
        >
          {projectThreads.map((thread) => (
            <SettingsRow
              key={thread.id}
              onContextMenu={(event) => {
                event.preventDefault();
                void (async () => {
                  const result = await settlePromise(() =>
                    handleArchivedThreadContextMenu(
                      scopeThreadRef(thread.environmentId, thread.id),
                      {
                        x: event.clientX,
                        y: event.clientY,
                      },
                    ),
                  );
                  if (result._tag === "Failure") {
                    const error = squashAtomCommandFailure(result);
                    noticeDoor.add(
                      noticeDoor.stacked({
                        type: "error",
                        title: "Archived thread action failed",
                        description: failureWords(error, "An error occurred."),
                      }),
                    );
                  }
                })();
              }}
              title={
                <Link
                  to="/$environmentId/$threadId"
                  params={buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id))}
                  className="hover:underline"
                >
                  {thread.title}
                </Link>
              }
              description={
                <>
                  Archived{" "}
                  {agoWords(thread.archivedAt ?? thread.createdAt, Date.now(), {
                    style: "compact",
                  })}
                  {" \u00b7 Created "}
                  {agoWords(thread.createdAt, Date.now(), { style: "compact" })}
                </>
              }
              control={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    void (async () => {
                      const result = await unarchiveThread(
                        scopeThreadRef(thread.environmentId, thread.id),
                      );
                      if (result._tag === "Success") {
                        refreshArchivedThreads();
                        return;
                      }
                      if (!isAtomCommandInterrupted(result)) {
                        const error = squashAtomCommandFailure(result);
                        noticeDoor.add(
                          noticeDoor.stacked({
                            type: "error",
                            title: "Failed to unarchive thread",
                            description: failureWords(error, "An error occurred."),
                          }),
                        );
                      }
                    })();
                  }}
                >
                  <ArchiveX />
                  <span>Unarchive</span>
                </Button>
              }
            />
          ))}
        </SettingsSection>
      ))}
      {failedArchives.length > 0 ? (
        <SettingsSection
          id={
            archivedGroups.length === 0 && !isLoadingArchive && onlyFailures
              ? searchableSetting("archive").id
              : undefined
          }
          title="Could not read"
        >
          {failedArchives.map((failure) => (
            <SettingsRow
              key={failure.environmentId}
              title={
                <span className="inline-flex items-center gap-2">
                  <ArchiveIcon className="size-3.5 text-muted-foreground" />
                  {failure.name}
                </span>
              }
              description={failure.message}
            />
          ))}
        </SettingsSection>
      ) : null}
    </SettingsPageContainer>
  );
}
