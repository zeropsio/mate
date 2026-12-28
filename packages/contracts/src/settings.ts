import * as Effect from "effect/Effect";
import * as Duration from "effect/Duration";
import * as Schema from "effect/Schema";
import * as SchemaTransformation from "effect/SchemaTransformation";
import {
  ForwardCompatibleArray,
  ForwardCompatibleRecord,
  ProjectId,
  TrimmedNonEmptyString,
  TrimmedString,
} from "./baseSchemas.ts";
import { UsageLimitSourceId } from "./usageLimitSourceId.ts";
import { VoiceSound } from "./voice.ts";
import { CustomModelSetting } from "./model.ts";
import { ModelSelection, ProjectScript } from "./orchestration.ts";
import {
  ProviderInstanceConfig,
  ProviderDriverKind,
  ProviderInstanceEnvironmentVariableName,
  ProviderInstanceId,
} from "./providerInstance.ts";

// ── Client Settings (local-only) ───────────────────────────────

export const TimestampFormat = Schema.Literals(["locale", "12-hour", "24-hour"]);
export type TimestampFormat = typeof TimestampFormat.Type;
const DEFAULT_TIMESTAMP_FORMAT: TimestampFormat = "locale";

export const SidebarProjectSortOrder = Schema.Literals(["updated_at", "created_at", "manual"]);
export type SidebarProjectSortOrder = typeof SidebarProjectSortOrder.Type;
export const DEFAULT_SIDEBAR_PROJECT_SORT_ORDER: SidebarProjectSortOrder = "updated_at";

export const SidebarThreadSortOrder = Schema.Literals(["updated_at", "created_at"]);
export type SidebarThreadSortOrder = typeof SidebarThreadSortOrder.Type;
// Not exported: only the wire field below decodes to it.
const DEFAULT_SIDEBAR_THREAD_SORT_ORDER: SidebarThreadSortOrder = "updated_at";

export const SidebarProjectGroupingMode = Schema.Literals([
  "repository",
  "repository_path",
  "separate",
]);
export type SidebarProjectGroupingMode = typeof SidebarProjectGroupingMode.Type;
export const DEFAULT_SIDEBAR_PROJECT_GROUPING_MODE: SidebarProjectGroupingMode = "repository";
export const MIN_GLASS_OPACITY = 40;
export const MAX_GLASS_OPACITY = 100;
export const GlassOpacity = Schema.Int.check(
  Schema.isBetween({
    minimum: MIN_GLASS_OPACITY,
    maximum: MAX_GLASS_OPACITY,
  }),
);
export type GlassOpacity = typeof GlassOpacity.Type;
const DEFAULT_GLASS_OPACITY: GlassOpacity = 80;

export const MIN_APPEARANCE_CONTRAST = 50;
export const MAX_APPEARANCE_CONTRAST = 200;
export const AppearanceContrast = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_APPEARANCE_CONTRAST, maximum: MAX_APPEARANCE_CONTRAST }),
);
export type AppearanceContrast = typeof AppearanceContrast.Type;
const DEFAULT_APPEARANCE_CONTRAST: AppearanceContrast = 100;
/**
 * Font size preferences, in CSS pixels. The ranges are deliberately narrow:
 * the interface size scales every rem-based dimension in the app, so the
 * bounds keep layouts intact rather than offering unusable extremes.
 */
export const MIN_INTERFACE_FONT_SIZE = 12;
export const MAX_INTERFACE_FONT_SIZE = 20;
export const InterfaceFontSize = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_INTERFACE_FONT_SIZE, maximum: MAX_INTERFACE_FONT_SIZE }),
);
export type InterfaceFontSize = typeof InterfaceFontSize.Type;

export const MIN_PROMPT_FONT_SIZE = 12;
export const MAX_PROMPT_FONT_SIZE = 20;
export const PromptFontSize = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_PROMPT_FONT_SIZE, maximum: MAX_PROMPT_FONT_SIZE }),
);
export type PromptFontSize = typeof PromptFontSize.Type;
export const DEFAULT_PROMPT_FONT_SIZE: PromptFontSize = 14;

export const MIN_CODE_FONT_SIZE = 10;
export const MAX_CODE_FONT_SIZE = 18;
export const CodeFontSize = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_CODE_FONT_SIZE, maximum: MAX_CODE_FONT_SIZE }),
);
export type CodeFontSize = typeof CodeFontSize.Type;
export const DEFAULT_CODE_FONT_SIZE: CodeFontSize = 13;

export const MIN_TERMINAL_FONT_SIZE = 8;
export const MAX_TERMINAL_FONT_SIZE = 20;
export const TerminalFontSize = Schema.Int.check(
  Schema.isBetween({ minimum: MIN_TERMINAL_FONT_SIZE, maximum: MAX_TERMINAL_FONT_SIZE }),
);
export type TerminalFontSize = typeof TerminalFontSize.Type;
const DEFAULT_TERMINAL_FONT_SIZE: TerminalFontSize = 12;

/**
 * A user-chosen font family (a single name or a comma-separated list). Empty
 * means "use the app default"; clients compose their own fallback stacks.
 */
export const FontFamilyPreference = Schema.String.check(Schema.isMaxLength(200));
export type FontFamilyPreference = typeof FontFamilyPreference.Type;

export const NotificationMode = Schema.Literals([
  "off",
  "notifications",
  "sound",
  "notifications-and-sound",
]);
export type NotificationMode = typeof NotificationMode.Type;

export const DiffColorScheme = Schema.Literals(["red-green", "blue-orange"]);

/** Use the field default when a saved client preference is absent or unreadable. */
export function clientPreference<Value, Encoded>(
  schema: Schema.Codec<Value, Encoded>,
  fallback: NoInfer<Value>,
) {
  return schema.pipe(
    Schema.catchDecoding(() => Effect.succeedSome(fallback)),
    Schema.withDecodingDefaultType(Effect.succeed(fallback)),
  );
}

export const ClientSettingsSchema = Schema.Struct({
  notificationMode: clientPreference(NotificationMode, "off"),
  inAppNotificationsEnabled: clientPreference(Schema.Boolean, false),
  sendShortcut: clientPreference(
    Schema.Literals(["enter", "mod-enter-multiline", "mod-enter"]),
    "enter",
  ),
  diffColorScheme: clientPreference(DiffColorScheme, "red-green"),
  appearanceContrast: clientPreference(AppearanceContrast, DEFAULT_APPEARANCE_CONTRAST),
  dismissedProviderUpdateNotificationKeys: clientPreference(
    ForwardCompatibleArray(TrimmedNonEmptyString),
    [],
  ),
  diffIgnoreWhitespace: clientPreference(Schema.Boolean, true),
  glassOpacity: clientPreference(GlassOpacity, DEFAULT_GLASS_OPACITY),
  /** The person's own size; `null`, the size the client's stylesheet gives the device. */
  fontSizeInterface: clientPreference(Schema.NullOr(InterfaceFontSize), null),
  fontSizePrompt: clientPreference(PromptFontSize, DEFAULT_PROMPT_FONT_SIZE),
  fontSizeCode: clientPreference(CodeFontSize, DEFAULT_CODE_FONT_SIZE),
  fontSizeTerminal: clientPreference(TerminalFontSize, DEFAULT_TERMINAL_FONT_SIZE),
  fontFamilyCode: clientPreference(FontFamilyPreference, ""),
  fontFamilyComposer: clientPreference(FontFamilyPreference, ""),
  fontFamilySans: clientPreference(FontFamilyPreference, ""),
  fontFamilyTerminal: clientPreference(FontFamilyPreference, ""),
  // Grayscale `-webkit-font-smoothing: antialiased` (thinner strokes);
  // disabling restores the platform's heavier default. No effect off macOS.
  fontSmoothing: clientPreference(Schema.Boolean, true),
  // Keep the storage field name. Model favorites identify a provider instance;
  // the default instance IDs use the same slugs as the original driver kinds.
  favorites: clientPreference(
    ForwardCompatibleArray(
      Schema.Struct({ provider: ProviderInstanceId, model: TrimmedNonEmptyString }),
    ),
    [],
  ),
  providerModelPreferences: clientPreference(
    ForwardCompatibleRecord(
      Schema.Struct({
        hiddenModels: clientPreference(ForwardCompatibleArray(Schema.String), []),
        modelOrder: clientPreference(ForwardCompatibleArray(Schema.String), []),
      }),
      ProviderInstanceId,
    ),
    {},
  ),
  // Labs: Adobe Express, off until a person turns it on in Settings.
  adobeExpressPanel: clientPreference(Schema.Boolean, false),
  followUps: clientPreference(Schema.Literals(["queue", "steer"]), "steer"),
  showSkillsInSlashMenu: clientPreference(Schema.Boolean, true),
  sidebarProjectGroupingOverrides: clientPreference(
    ForwardCompatibleRecord(SidebarProjectGroupingMode, TrimmedNonEmptyString),
    {},
  ),
  sidebarProjectSortOrder: clientPreference(
    SidebarProjectSortOrder,
    DEFAULT_SIDEBAR_PROJECT_SORT_ORDER,
  ),
  sidebarThreadSortOrder: clientPreference(
    SidebarThreadSortOrder,
    DEFAULT_SIDEBAR_THREAD_SORT_ORDER,
  ),
  timestampFormat: clientPreference(TimestampFormat, DEFAULT_TIMESTAMP_FORMAT),
  wordWrap: clientPreference(Schema.Boolean, true),
});
export type ClientSettings = typeof ClientSettingsSchema.Type;

export const DEFAULT_CLIENT_SETTINGS: ClientSettings = Schema.decodeSync(ClientSettingsSchema)({});

// ── Server Settings (server-authoritative) ────────────────────

const UsageModelTokenPrice = Schema.Number.check(
  Schema.isFinite(),
  Schema.isGreaterThanOrEqualTo(0),
);

/** USD per million tokens. Omitted cache rates use the input rate. */
export const UsageModelPriceOverride = Schema.Struct({
  inputCostPerMillionTokens: UsageModelTokenPrice,
  outputCostPerMillionTokens: UsageModelTokenPrice,
  cacheReadCostPerMillionTokens: Schema.optionalKey(UsageModelTokenPrice),
  cacheWriteCostPerMillionTokens: Schema.optionalKey(UsageModelTokenPrice),
});
export type UsageModelPriceOverride = typeof UsageModelPriceOverride.Type;

const makeBinaryPathSetting = (fallback: string) =>
  TrimmedString.pipe(
    Schema.decodeTo(
      Schema.String,
      SchemaTransformation.transformEffect({
        decode: (value) => Effect.succeed(value || fallback),
        encode: (value) => Effect.succeed(value),
      }),
    ),
    Schema.withDecodingDefault(Effect.succeed(fallback)),
  );

export type ProviderSettingsFormControl = "text" | "password" | "textarea" | "switch";

export interface ProviderSettingsFormAnnotation {
  readonly control?: ProviderSettingsFormControl | undefined;
  readonly placeholder?: string | undefined;
  readonly hidden?: boolean | undefined;
  readonly clearWhenEmpty?: "omit" | "persist" | undefined;
}

export interface ProviderSettingsFormSchemaAnnotation {
  readonly order?: readonly string[] | undefined;
}

declare module "effect/Schema" {
  namespace Annotations {
    interface Annotations {
      readonly providerSettingsForm?: ProviderSettingsFormAnnotation | undefined;
      readonly providerSettingsFormSchema?: ProviderSettingsFormSchemaAnnotation | undefined;
      /**
       * A settings field whose value is a credential, set with `annotateKey`.
       * The server masks every marked field in the settings copy it sends to
       * clients, whatever their role.
       */
      readonly secret?: boolean | undefined;
    }
  }
}

export type ProviderSettingsOrder<Fields extends Schema.Struct.Fields> = readonly Extract<
  keyof Fields,
  string
>[];

function makeProviderSettingsSchema<const Fields extends Schema.Struct.Fields>(
  fields: Fields,
  options?: {
    readonly order?: ProviderSettingsOrder<Fields> | undefined;
  },
): Schema.Struct<Fields> {
  return Schema.Struct(fields).pipe(
    Schema.annotate({
      providerSettingsFormSchema:
        options?.order === undefined ? undefined : { order: options.order },
    }),
  );
}

export const CodexSettings = makeProviderSettingsSchema(
  {
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    binaryPath: makeBinaryPathSetting("codex").pipe(
      Schema.annotateKey({
        title: "Binary path",
        description: "Path to the Codex program this coding agent runs.",
        providerSettingsForm: { placeholder: "codex", clearWhenEmpty: "omit" },
      }),
    ),
    homePath: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "CODEX_HOME path",
        description: "Custom Codex home and config directory.",
        providerSettingsForm: {
          placeholder: "~/.codex",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    shadowHomePath: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Shadow home path",
        description:
          "Account-specific Codex home. Keeps auth.json separate while sharing state from CODEX_HOME.",
        providerSettingsForm: {
          placeholder: "~/.codex-t3/personal",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    launchArgs: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Launch arguments",
        description: "Additional CLI arguments passed to codex app-server on session start.",
      }),
    ),
    customModels: Schema.Array(CustomModelSetting).pipe(
      Schema.withDecodingDefault(Effect.succeed([])),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
  },
  {
    order: ["binaryPath", "homePath", "shadowHomePath", "launchArgs"],
  },
);
export type CodexSettings = typeof CodexSettings.Type;

// Empty, or an integer from 100,000 to 1,000,000. An
// out-of-range value fails where the settings are decoded.
const CLAUDE_AUTO_COMPACT_WINDOW_PATTERN = /^(?:|[1-9]\d{5}|1000000)$/;

/**
 * The window a Claude conversation compacts at when none is configured.
 * A 200,000-token window compacted long Opus conversations at about 167,000
 * tokens. The larger default keeps more of the conversation available.
 */
export const CLAUDE_DEFAULT_AUTO_COMPACT_WINDOW = 400_000;

export const ClaudeSettings = makeProviderSettingsSchema(
  {
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    binaryPath: makeBinaryPathSetting("claude").pipe(
      Schema.annotateKey({
        title: "Binary path",
        description: "Path to the Claude program this coding agent runs.",
        providerSettingsForm: { placeholder: "claude", clearWhenEmpty: "omit" },
      }),
    ),
    homePath: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "CLAUDE_CONFIG_DIR path",
        description:
          "Custom Claude home and config directory. Keeps .claude.json and .claude separate.",
        providerSettingsForm: { placeholder: "~/.claude", clearWhenEmpty: "omit" },
      }),
    ),
    customModels: Schema.Array(CustomModelSetting).pipe(
      Schema.withDecodingDefault(Effect.succeed([])),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    launchArgs: Schema.String.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Launch arguments",
        description: "Additional CLI arguments passed on session start.",
        providerSettingsForm: {
          placeholder: "e.g. --chrome",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    autoCompactWindow: TrimmedString.check(
      Schema.isPattern(CLAUDE_AUTO_COMPACT_WINDOW_PATTERN),
    ).pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Auto-compact after",
        description:
          "Compact after 100,000 to 1,000,000 tokens, never above the context window chosen for the conversation. Leave empty for a 400,000-token window.",
        providerSettingsForm: {
          placeholder: "e.g. 300000",
          clearWhenEmpty: "omit",
        },
      }),
    ),
  },
  {
    order: ["binaryPath", "homePath", "autoCompactWindow", "launchArgs"],
  },
);
export type ClaudeSettings = typeof ClaudeSettings.Type;

export const GrokSettings = makeProviderSettingsSchema(
  {
    // On by default like Claude, Codex, Antigravity and OpenCode: every Mate's container has its CLI.
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    binaryPath: makeBinaryPathSetting("grok").pipe(
      Schema.annotateKey({
        title: "Binary path",
        description: "Path to the Grok Build CLI binary.",
        providerSettingsForm: { placeholder: "grok", clearWhenEmpty: "omit" },
      }),
    ),
    customModels: Schema.Array(CustomModelSetting).pipe(
      Schema.withDecodingDefault(Effect.succeed([])),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
  },
  {
    order: ["binaryPath"],
  },
);
export type GrokSettings = typeof GrokSettings.Type;

export const AntigravitySettings = makeProviderSettingsSchema(
  {
    // On by default like Claude, Codex, Grok Build and OpenCode: every Mate's container has `agy`.
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    binaryPath: makeBinaryPathSetting("agy").pipe(
      Schema.annotateKey({
        title: "Binary path",
        description: "Path to the agy CLI binary.",
        providerSettingsForm: { placeholder: "agy", clearWhenEmpty: "omit" },
      }),
    ),
  },
  { order: ["binaryPath"] },
);
export type AntigravitySettings = typeof AntigravitySettings.Type;

export const OpenCodeSettings = makeProviderSettingsSchema(
  {
    // On by default like Claude, Codex, Antigravity and Grok Build: every Mate's container has its CLI.
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    binaryPath: makeBinaryPathSetting("opencode").pipe(
      Schema.annotateKey({
        title: "Binary path",
        description: "Path to the OpenCode binary.",
        providerSettingsForm: {
          placeholder: "opencode",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    serverUrl: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Server URL",
        description: "Leave blank to let Zerops Mate spawn the server when needed.",
        providerSettingsForm: {
          placeholder: "http://127.0.0.1:4096",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    serverPassword: TrimmedString.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      Schema.annotateKey({
        title: "Server password",
        description: "Stored in plain text on disk.",
        secret: true,
        providerSettingsForm: {
          control: "password",
          placeholder: "Optional",
          clearWhenEmpty: "omit",
        },
      }),
    ),
    customModels: Schema.Array(CustomModelSetting).pipe(
      Schema.withDecodingDefault(Effect.succeed([])),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
  },
  {
    order: ["binaryPath", "serverUrl", "serverPassword"],
  },
);
export type OpenCodeSettings = typeof OpenCodeSettings.Type;

/**
 * A read-only quota source outside this environment's provider CLIs. The
 * only kind today is a CLIProxyAPI hub, whose management API reports the
 * windows of every pooled account. The key travels in settings for now, like
 * provider environment secrets; it is masked before reaching a client.
 */
export const UsageLimitSourceConfig = Schema.Struct({
  kind: Schema.Literal("cliproxy"),
  label: Schema.optional(TrimmedNonEmptyString),
  url: TrimmedNonEmptyString,
  managementKey: TrimmedString.pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
    Schema.annotateKey({ secret: true }),
  ),
  enabled: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
});
export type UsageLimitSourceConfig = typeof UsageLimitSourceConfig.Type;

export const ObservabilitySettings = Schema.Struct({
  otlpTracesUrl: TrimmedString.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  otlpMetricsUrl: TrimmedString.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
  otlpLogsUrl: TrimmedString.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
});
export type ObservabilitySettings = typeof ObservabilitySettings.Type;

export const MATE_PERSONA_NAME_MAX_LENGTH = 40;
export const MATE_PERSONA_DESCRIPTION_MAX_LENGTH = 120;
/** Codex receives the persona split across `additionalContext` entries under its 4,000-byte cap. */
export const MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH = 3000;

export const MatePersonaName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(MATE_PERSONA_NAME_MAX_LENGTH),
);
export const MatePersonaInstructions = TrimmedNonEmptyString.check(
  Schema.isMaxLength(MATE_PERSONA_INSTRUCTIONS_MAX_LENGTH),
);

/** The template a persona was copied from, while its text is still that revision's. */
export const MatePersonaTemplateRef = Schema.Struct({
  source: Schema.Literals(["premade", "org"]),
  id: TrimmedNonEmptyString,
  revision: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
});
export type MatePersonaTemplateRef = typeof MatePersonaTemplateRef.Type;

const MatePersonaText = Schema.Struct({
  name: MatePersonaName,
  instructions: MatePersonaInstructions,
});
const WrittenMatePersona = Schema.NullOr(MatePersonaText);

/** How a Mate works and talks in every chat: text its coding agents follow. */
export const MatePersona = Schema.Struct({
  ...MatePersonaText.fields,
  template: Schema.optionalKey(MatePersonaTemplateRef),
});
export type MatePersona = typeof MatePersona.Type;

export const DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL = Duration.seconds(30);

export const BackgroundActivityProfile = Schema.Literals([
  "balanced",
  "performance",
  "battery-saver",
]);
export type BackgroundActivityProfile = typeof BackgroundActivityProfile.Type;
export const DEFAULT_BACKGROUND_ACTIVITY_PROFILE: BackgroundActivityProfile = "balanced";

export const BackgroundActivityProfileSelection = Schema.Literals([
  "balanced",
  "performance",
  "battery-saver",
  "custom",
]);
export type BackgroundActivityProfileSelection = typeof BackgroundActivityProfileSelection.Type;

export const BackgroundActivityOverrides = Schema.Struct({
  automaticGitFetchInterval: Schema.optionalKey(Schema.DurationFromMillis),
  idleClientTtl: Schema.optionalKey(Schema.DurationFromMillis),
  pauseWhenClientLowPower: Schema.optionalKey(Schema.Boolean),
  pauseWhenOnBattery: Schema.optionalKey(Schema.Boolean),
});
export type BackgroundActivityOverrides = typeof BackgroundActivityOverrides.Type;

export const BackgroundActivitySettings = Schema.Struct({
  schemaVersion: Schema.Literal(1).pipe(Schema.withDecodingDefault(Effect.succeed(1 as const))),
  profile: BackgroundActivityProfileSelection.pipe(
    Schema.withDecodingDefault(Effect.succeed(DEFAULT_BACKGROUND_ACTIVITY_PROFILE)),
  ),
  baseProfile: Schema.optionalKey(BackgroundActivityProfile),
  overrides: BackgroundActivityOverrides.pipe(Schema.withDecodingDefault(Effect.succeed({}))),
}).pipe(Schema.withDecodingDefault(Effect.succeed({})));
export type BackgroundActivitySettings = typeof BackgroundActivitySettings.Type;

/**
 * How assistant text reaches clients while a turn runs.
 * - `turn`: hold the whole message until the turn finishes or pauses.
 * - `paragraph`: deliver each finished paragraph or closed code block.
 * - `token`: forward every provider delta. Legacy, kept for compatibility.
 */
export const ResponseStreamingMode = Schema.Literals(["turn", "paragraph", "token"]);
export type ResponseStreamingMode = typeof ResponseStreamingMode.Type;

export const ServerSettings = Schema.Struct({
  // How assistant text reaches clients during a turn. Deliberately a fresh
  // key (was `enableLegacyTokenStreaming`, before that
  // `enableAssistantStreaming`): decoding drops the old key, so everyone,
  // including prior token-streaming opt-ins, resets to the paragraph default.
  responseStreamingMode: ResponseStreamingMode.pipe(
    Schema.withDecodingDefault(Effect.succeed("paragraph" as const)),
  ),
  enableProviderUpdateChecks: Schema.Boolean.pipe(Schema.withDecodingDefault(Effect.succeed(true))),
  defaultProjectScripts: Schema.Array(ProjectScript).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  projectScriptOverrides: Schema.Record(ProjectId, Schema.NullOr(Schema.Array(ProjectScript))).pipe(
    Schema.withDecodingDefault(Effect.succeed({})),
  ),
  defaultModelSelection: Schema.NullOr(ModelSelection).pipe(
    Schema.withDecodingDefault(Effect.succeed(null)),
  ),
  backgroundActivity: BackgroundActivitySettings,
  // Legacy flat fields retained for old settings files and old clients. New
  // consumers should resolve `backgroundActivity` instead.
  automaticGitFetchInterval: Schema.DurationFromMillis.pipe(
    Schema.withDecodingDefault(
      Effect.succeed(Duration.toMillis(DEFAULT_AUTOMATIC_GIT_FETCH_INTERVAL)),
    ),
  ),
  backgroundActivityProfile: BackgroundActivityProfile.pipe(
    Schema.withDecodingDefault(Effect.succeed(DEFAULT_BACKGROUND_ACTIVITY_PROFILE)),
  ),
  /** The Mate's persona; its chats outside a crew follow it from their next message. */
  persona: Schema.NullOr(MatePersona).pipe(Schema.withDecodingDefault(Effect.succeed(null))),
  /**
   * The Mate's own written persona, kept apart from the persona in use so a switch never loses it.
   * `null`: nothing written. Absent: a Mate older than this field, which has no such slot.
   */
  writtenPersona: Schema.optionalKey(WrittenMatePersona),
  /** The voice the Mate speaks with on a call; absent while nobody picked one (`DEFAULT_VOICE_SOUND`). */
  voiceSound: Schema.optionalKey(VoiceSound),

  // Every coding agent's settings, one entry per instance, keyed by `ProviderInstanceId`. A
  // driver's default instance is absent until someone changes it (`defaultProviderInstanceConfig`).
  // The driver-specific config blob is `Schema.Unknown` at this layer so envelopes with unknown
  // drivers (forks, downgrades, in-flight PR branches) round-trip without loss.
  // See providerInstance.ts for the forward/backward compatibility invariant.
  providerInstances: Schema.Record(ProviderInstanceId, ProviderInstanceConfig).pipe(
    Schema.withDecodingDefault(Effect.succeed({})),
  ),
  observability: ObservabilitySettings.pipe(Schema.withDecodingDefault(Effect.succeed({}))),
  // Keyed by a user-chosen id so a source keeps its rows across edits. Entries
  // this build cannot decode round-trip untouched, as provider instances do.
  usageLimitSources: Schema.Record(UsageLimitSourceId, UsageLimitSourceConfig).pipe(
    Schema.withDecodingDefault(Effect.succeed({})),
  ),
  /** Exact model IDs, applied to past and future usage on this environment. */
  usagePriceOverrides: Schema.Record(TrimmedNonEmptyString, UsageModelPriceOverride).pipe(
    Schema.withDecodingDefault(Effect.succeed({})),
  ),
  /**
   * Exact model ID to the model its usage counts as, such as a preview slug to
   * its released name. The mapped model is priced and reported as its target.
   */
  usageModelAliases: Schema.Record(TrimmedNonEmptyString, TrimmedNonEmptyString).pipe(
    Schema.withDecodingDefault(Effect.succeed({})),
  ),
});
export type ServerSettings = typeof ServerSettings.Type;

export const DEFAULT_SERVER_SETTINGS: ServerSettings = Schema.decodeSync(ServerSettings)({
  writtenPersona: null,
});

/**
 * Read the legacy `enabled` flag embedded in a provider instance config
 * blob. The envelope-level `ProviderInstanceConfig.enabled` is the single
 * flag going forward; this reader exists for old settings files and
 * config blobs that still carry the flag in-config.
 */
export const providerInstanceConfigEnabledFlag = (config: unknown): boolean | undefined => {
  if (config === null || typeof config !== "object" || Array.isArray(config)) {
    return undefined;
  }
  const enabled = (config as { readonly enabled?: unknown }).enabled;
  return typeof enabled === "boolean" ? enabled : undefined;
};

/**
 * Each built-in driver's config schema by driver kind: what an instance's `config` holds. A driver
 * not listed here is one this build does not know.
 */
export const PROVIDER_DRIVER_SETTINGS = {
  codex: CodexSettings,
  claudeAgent: ClaudeSettings,
  grok: GrokSettings,
  opencode: OpenCodeSettings,
  antigravity: AntigravitySettings,
} as const;

export const providerDriverSettingsSchema = (
  driver: string,
): (typeof PROVIDER_DRIVER_SETTINGS)[keyof typeof PROVIDER_DRIVER_SETTINGS] | undefined =>
  Object.hasOwn(PROVIDER_DRIVER_SETTINGS, driver)
    ? PROVIDER_DRIVER_SETTINGS[driver as keyof typeof PROVIDER_DRIVER_SETTINGS]
    : undefined;

/**
 * Enabled state of a built-in driver when neither the envelope nor the config blob carries a flag:
 * its settings schema's decoding default. Unknown (fork) drivers default to enabled.
 */
const DEFAULT_DRIVER_ENABLED = new Map<string, boolean>(
  Object.entries(PROVIDER_DRIVER_SETTINGS).map(([driver, schema]) => [
    driver,
    Schema.decodeUnknownSync(schema as Schema.Codec<{ readonly enabled: boolean }, unknown>)({})
      .enabled,
  ]),
);

/**
 * Resolve whether a configured provider instance is enabled. An explicit
 * false on either the envelope or the in-config flag wins (most
 * restrictive), so a user's disable is never silently undone by the other
 * flag. Otherwise: envelope, then config, then the driver's default.
 */
export const resolveProviderInstanceEnabled = (
  instance: Pick<ProviderInstanceConfig, "driver" | "enabled" | "config">,
): boolean => {
  const configEnabled = providerInstanceConfigEnabledFlag(instance.config);
  if (instance.enabled === false || configEnabled === false) {
    return false;
  }
  return instance.enabled ?? configEnabled ?? DEFAULT_DRIVER_ENABLED.get(instance.driver) ?? true;
};

/** A driver's default instance while nobody has changed it: its schema's defaults, no stored entry. */
export const defaultProviderInstanceConfig = (
  driver: ProviderDriverKind,
): ProviderInstanceConfig => ({
  driver,
  enabled: resolveProviderInstanceEnabled({ driver }),
  config: {},
});

export const ServerSettingsOperation = Schema.Literals([
  "normalize",
  "check-exists",
  "read-file",
  "read-secret",
  "remove-secret",
  "remove-stale-secret",
  "write-secret",
  "write-file",
  "watch-file",
  "prepare-directory",
]);
export type ServerSettingsOperation = typeof ServerSettingsOperation.Type;

export class ServerSettingsError extends Schema.TaggedError<ServerSettingsError>()(
  "ServerSettingsError",
  {
    settingsPath: Schema.String,
    operation: ServerSettingsOperation,
    providerInstanceId: Schema.optional(Schema.String),
    environmentVariable: Schema.optional(Schema.String),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    const provider =
      this.providerInstanceId === undefined ? "" : ` for provider ${this.providerInstanceId}`;
    const variable =
      this.environmentVariable === undefined
        ? ""
        : ` and environment variable ${this.environmentVariable}`;
    return `Server settings ${this.operation} failed${provider}${variable} at ${this.settingsPath}.`;
  }
}

// ── Unified type ─────────────────────────────────────────────────────

export type UnifiedSettings = ServerSettings & ClientSettings;
export const DEFAULT_UNIFIED_SETTINGS: UnifiedSettings = {
  ...DEFAULT_SERVER_SETTINGS,
  ...DEFAULT_CLIENT_SETTINGS,
};

// ── Server Settings Patch (replace with a Schema.deepPartial if available) ──────────────────────────────────────────

export const ServerSettingsPatch = Schema.Struct({
  // Server settings
  responseStreamingMode: Schema.optionalKey(ResponseStreamingMode),
  enableProviderUpdateChecks: Schema.optionalKey(Schema.Boolean),
  defaultProjectScripts: Schema.optionalKey(Schema.Array(ProjectScript)),
  defaultModelSelection: Schema.optionalKey(Schema.NullOr(ModelSelection)),
  backgroundActivity: Schema.optionalKey(
    Schema.Struct({
      schemaVersion: Schema.optionalKey(Schema.Literal(1)),
      profile: Schema.optionalKey(BackgroundActivityProfileSelection),
      baseProfile: Schema.optionalKey(BackgroundActivityProfile),
      overrides: Schema.optionalKey(BackgroundActivityOverrides),
    }),
  ),
  automaticGitFetchInterval: Schema.optionalKey(Schema.DurationFromMillis),
  backgroundActivityProfile: Schema.optionalKey(BackgroundActivityProfile),
  /** Replaces the whole persona; `null` removes it. */
  persona: Schema.optionalKey(Schema.NullOr(MatePersona)),
  voiceSound: Schema.optionalKey(VoiceSound),
  observability: Schema.optionalKey(
    Schema.Struct({
      otlpTracesUrl: Schema.optionalKey(TrimmedString),
      otlpMetricsUrl: Schema.optionalKey(TrimmedString),
      otlpLogsUrl: Schema.optionalKey(TrimmedString),
    }),
  ),
  /** Each entry adds or replaces one source; `null` removes it. */
  usageLimitSources: Schema.optionalKey(
    Schema.Record(UsageLimitSourceId, Schema.NullOr(UsageLimitSourceConfig)),
  ),
  /** Each entry replaces one model's rates; `null` restores automatic pricing. */
  usagePriceOverrides: Schema.optionalKey(
    Schema.Record(TrimmedNonEmptyString, Schema.NullOr(UsageModelPriceOverride)),
  ),
  /** Each entry replaces one model's mapping; `null` removes it. */
  usageModelAliases: Schema.optionalKey(
    Schema.Record(TrimmedNonEmptyString, Schema.NullOr(TrimmedNonEmptyString)),
  ),
});
export type ServerSettingsPatch = typeof ServerSettingsPatch.Type;

/** Writes or clears the written persona, and with `persona` puts a persona in use in the same write. */
export const ServerPersonaPatch = Schema.Struct({
  writtenPersona: WrittenMatePersona,
  persona: ServerSettingsPatch.fields.persona,
});
export type ServerSettingsUpdate = ServerSettingsPatch & Pick<ServerSettings, "writtenPersona">;

const removed = Schema.Literal(true);

/** The person saw this name's stored secret, and typed over it or removed it. */
const replacesSecret = Schema.optionalKey(Schema.Literal(true));

/** What a person changes on one coding agent. A field, variable, key or model not named stays. */
export const ProviderInstanceChange = Schema.Struct({
  displayName: Schema.optionalKey(Schema.NullOr(TrimmedNonEmptyString)),
  accentColor: Schema.optionalKey(Schema.NullOr(TrimmedNonEmptyString)),
  enabled: Schema.optionalKey(Schema.Boolean),
  environment: Schema.optionalKey(
    Schema.Array(
      Schema.Union([
        Schema.Struct({
          name: ProviderInstanceEnvironmentVariableName,
          remove: removed,
          replaces: replacesSecret,
        }),
        Schema.Struct({
          name: ProviderInstanceEnvironmentVariableName,
          value: Schema.String,
          sensitive: Schema.Boolean,
          replaces: replacesSecret,
        }),
      ]),
    ),
  ),
  /**
   * Stored secrets the person saw hidden and left alone: each stays its name's only variable. With
   * it, a value or a removal of any other stored secret is refused unless it `replaces` it. It
   * stands beside `environment` because a Mate that does not know it must ignore it.
   */
  environmentKept: Schema.optionalKey(Schema.Array(ProviderInstanceEnvironmentVariableName)),
  /** Keys of the driver's own settings; `null` returns one to its default. */
  config: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  /** Models a person added; `null` removes one. */
  customModels: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({ slug: TrimmedNonEmptyString, model: Schema.NullOr(CustomModelSetting) }),
    ),
  ),
});
export type ProviderInstanceChange = typeof ProviderInstanceChange.Type;

/**
 * One coding agent added, changed or removed. It names the driver the person saw, so an agent of
 * another driver that took the ID meanwhile is neither changed nor removed.
 */
export const ProviderInstanceEdit = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("add"),
    instanceId: ProviderInstanceId,
    instance: ProviderInstanceConfig,
  }),
  Schema.Struct({
    kind: Schema.Literal("change"),
    instanceId: ProviderInstanceId,
    driver: ProviderDriverKind,
    change: ProviderInstanceChange,
  }),
  Schema.Struct({
    kind: Schema.Literal("remove"),
    instanceId: ProviderInstanceId,
    driver: ProviderDriverKind,
  }),
]);
export type ProviderInstanceEdit = typeof ProviderInstanceEdit.Type;

/** One action of a project added, changed or removed. */
export const ProjectScriptEdit = Schema.Struct({
  projectId: ProjectId,
  /** The project's own actions, which the edit starts from while the settings hold none for it. */
  projectScripts: Schema.Array(ProjectScript),
  edit: Schema.Union([
    Schema.Struct({ kind: Schema.Literals(["add", "change"]), script: ProjectScript }),
    Schema.Struct({ kind: Schema.Literal("remove"), scriptId: ProjectScript.fields.id }),
  ]),
});
export type ProjectScriptEdit = typeof ProjectScriptEdit.Type;

/** One write of the settings, applied to what they hold at that moment. */
export type ServerSettingsWrite =
  | { readonly patch: ServerSettingsUpdate }
  | { readonly providerInstance: ProviderInstanceEdit }
  | { readonly projectScript: ProjectScriptEdit };

/** An edit that no longer fits what the settings hold. Nothing was written. */
export class ServerSettingsEditRefused extends Schema.TaggedError<ServerSettingsEditRefused>()(
  "ServerSettingsEditRefused",
  { detail: Schema.String },
) {
  override get message(): string {
    return this.detail;
  }
}

export const ClientSettingsPatch = Schema.Struct({
  notificationMode: Schema.optionalKey(NotificationMode),
  inAppNotificationsEnabled: Schema.optionalKey(Schema.Boolean),
  sendShortcut: Schema.optionalKey(Schema.Literals(["enter", "mod-enter-multiline", "mod-enter"])),
  appearanceContrast: Schema.optionalKey(AppearanceContrast),
  diffColorScheme: Schema.optionalKey(DiffColorScheme),
  diffIgnoreWhitespace: Schema.optionalKey(Schema.Boolean),
  glassOpacity: Schema.optionalKey(GlassOpacity),
  fontSizeInterface: Schema.optionalKey(Schema.NullOr(InterfaceFontSize)),
  fontSizePrompt: Schema.optionalKey(PromptFontSize),
  fontSizeCode: Schema.optionalKey(CodeFontSize),
  fontSizeTerminal: Schema.optionalKey(TerminalFontSize),
  fontFamilyCode: Schema.optionalKey(FontFamilyPreference),
  fontFamilyComposer: Schema.optionalKey(FontFamilyPreference),
  fontFamilySans: Schema.optionalKey(FontFamilyPreference),
  fontFamilyTerminal: Schema.optionalKey(FontFamilyPreference),
  fontSmoothing: Schema.optionalKey(Schema.Boolean),
  favorites: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        provider: ProviderInstanceId,
        model: TrimmedNonEmptyString,
      }),
    ),
  ),
  providerModelPreferences: Schema.optionalKey(
    Schema.Record(
      ProviderInstanceId,
      Schema.Struct({
        hiddenModels: Schema.Array(Schema.String).pipe(
          Schema.withDecodingDefault(Effect.succeed([])),
        ),
        modelOrder: Schema.Array(Schema.String).pipe(
          Schema.withDecodingDefault(Effect.succeed([])),
        ),
      }),
    ),
  ),
  adobeExpressPanel: Schema.optionalKey(Schema.Boolean),
  followUps: Schema.optionalKey(Schema.Literals(["queue", "steer"])),
  showSkillsInSlashMenu: Schema.optionalKey(Schema.Boolean),
  sidebarProjectGroupingOverrides: Schema.optionalKey(
    Schema.Record(TrimmedNonEmptyString, SidebarProjectGroupingMode),
  ),
  sidebarProjectSortOrder: Schema.optionalKey(SidebarProjectSortOrder),
  sidebarThreadSortOrder: Schema.optionalKey(SidebarThreadSortOrder),
  timestampFormat: Schema.optionalKey(TimestampFormat),
  wordWrap: Schema.optionalKey(Schema.Boolean),
});
export type ClientSettingsPatch = typeof ClientSettingsPatch.Type;
