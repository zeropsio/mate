import type { AutomatedModel } from "@t3tools/shared/openCodeKeyProviders";
import { foldForSearch, wordStarts } from "~/lib/wordStart";

export type SettingsPath =
  | "/settings/general"
  | "/settings/notifications"
  | "/settings/browsers"
  | "/settings/appearance"
  | "/settings/keybindings"
  | "/settings/providers"
  | "/settings/automation"
  | "/settings/voice"
  | "/settings/your-voice"
  | "/settings/connected-apps"
  | "/settings/team"
  | "/settings/billing"
  | "/settings/activity"
  | "/settings/mates"
  | "/settings/archived";

export interface SettingsSearchItem {
  readonly id: string;
  readonly title: string;
  readonly to: SettingsPath;
  readonly targetId?: string;
  /** Descriptions, option labels, and aliases people may remember instead of the title. */
  readonly searchTerms?: ReadonlyArray<string>;
}

/** Each section's name, once: its page's bar, the capsule's panel and ⌘K all say it so. */
export const SETTINGS_SECTION_LABELS: Readonly<Record<SettingsPath, string>> = {
  "/settings/general": "General",
  "/settings/appearance": "Appearance",
  "/settings/notifications": "Notifications",
  "/settings/browsers": "Browsers",
  "/settings/providers": "Coding agents",
  "/settings/keybindings": "Shortcuts",
  "/settings/archived": "Archive",
  "/settings/team": "Team",
  "/settings/billing": "Billing",
  "/settings/activity": "Activity",
  "/settings/automation": "Automation",
  "/settings/voice": "Voice and pictures",
  "/settings/your-voice": "Voice and pictures",
  "/settings/connected-apps": "Connected apps",
  "/settings/mates": "How Mates work",
};

/**
 * The team, its billing, its activity, how its Mates work and whose key a call runs on are an
 * organization's: offered only signed in with one.
 */
const ORGANIZATION_PAGES: ReadonlySet<SettingsPath> = new Set([
  "/settings/team",
  "/settings/billing",
  "/settings/activity",
  "/settings/mates",
  "/settings/voice",
  "/settings/your-voice",
  "/settings/connected-apps",
]);

/** Billing, activity and voice for everyone are its owners' and admins' alone: nobody else is offered them. */
const ADMIN_PAGES: ReadonlySet<SettingsPath> = new Set([
  "/settings/billing",
  "/settings/activity",
  "/settings/voice",
]);

/** Who looks at the settings, as the pages they are offered depend on it. */
export interface SettingsViewer {
  readonly withOrganization: boolean;
  readonly administers: boolean;
  /** HQ says the person's connected apps: an HQ that does not offers no page for them. */
  readonly connectsApps?: boolean | undefined;
  readonly notifyHere?: boolean;
}

/** Whether a settings page is offered to this viewer: in an organization, and as its admin. */
export function settingsPageOffered(to: SettingsPath, viewer: SettingsViewer): boolean {
  if (ORGANIZATION_PAGES.has(to) && !viewer.withOrganization) return false;
  if (to === "/settings/connected-apps" && viewer.connectsApps !== true) return false;
  return !ADMIN_PAGES.has(to) || viewer.administers;
}

const automationRowId = Symbol();

function automationRow<Id extends string, Surface extends string>(item: {
  readonly id: Id;
  readonly title: string;
  readonly surface: Surface;
  readonly searchTerms: readonly string[];
  readonly rowTitle?: string;
}) {
  return {
    ...item,
    [automationRowId]: item.id,
    to: "/settings/automation",
    rowTitle: item.rowTitle ?? item.title,
  } as const;
}

/**
 * Automation's settings, each with the row Jump lands on: a member's row and an Admin's take the
 * same one, so a setting Jump offers always has its row. `rowTitle`: its name on the page, where
 * the page's group already says part of the title.
 */
export const AUTOMATION_ROWS = {
  key: automationRow({
    id: "automation-model-key",
    title: "Key",
    surface: "settings-org-ai-key",
    searchTerms: [
      "runs on model key automated mates nebius token factory api key opencode organization",
    ],
  }),
  github: automationRow({
    id: "automation-github",
    title: "GitHub",
    surface: "settings-github",
    searchTerms: ["connect github app bot issues installation automated mates"],
  }),
  slack: automationRow({
    id: "automation-slack",
    title: "Slack",
    surface: "settings-slack",
    searchTerms: ["connections automated mates tasks channel workspace"],
  }),
  discord: automationRow({
    id: "automation-discord",
    title: "Discord",
    surface: "settings-discord",
    searchTerms: ["connections automated mates tasks channel server"],
  }),
  model: automationRow({
    id: "automation-model",
    title: "Model",
    surface: "settings-automated-model",
    searchTerms: ["runs on automated mates model nebius glm deepseek qwen price cheap"],
  }),
  limits: automationRow({
    id: "automation-limits",
    title: "One task stops after",
    surface: "settings-task-limits",
    searchTerms: ["may spend limits per task automated mates minutes cost"],
  }),
  budget: automationRow({
    id: "automation-budget",
    title: "A month's budget",
    rowTitle: "A month",
    surface: "settings-monthly-budget",
    searchTerms: ["may spend monthly budget automated mates spent spend money"],
  }),
} as const;

export type AutomationRow = (typeof AUTOMATION_ROWS)[keyof typeof AUTOMATION_ROWS];

export function automationModelRow(model: AutomatedModel | undefined): AutomationRow {
  const row = AUTOMATION_ROWS.model;
  return { ...row, rowTitle: model?.name ?? row.rowTitle };
}

/**
 * Every searchable setting, in result order. This catalog is the single source of truth for anchor
 * ids and visible titles: panels render both via `searchableSetting` or `AUTOMATION_ROWS`, so a
 * retitle happens here once instead of separately in the panel and the index.
 */
const SETTINGS_SEARCH_ITEMS = [
  {
    id: "color-scheme",
    title: "Light or dark",
    to: "/settings/appearance",
    searchTerms: ["color scheme dark light system mode theme appearance look"],
  },
  {
    // Prefixed because the slider control already owns the `appearance-contrast` id.
    id: "setting-appearance-contrast",
    title: "Contrast",
    to: "/settings/appearance",
  },
  {
    // Prefixed because the slider control already owns the `glass-opacity` id.
    id: "setting-glass-opacity",
    title: "Glass",
    to: "/settings/appearance",
    searchTerms: ["glass opacity transparent notices tabs"],
  },
  {
    id: "diff-color-scheme",
    title: "Added and removed lines",
    to: "/settings/appearance",
    searchTerms: [
      "diff colors red green blue orange additions deletions changes counts palette colorblind",
    ],
  },
  {
    id: "interface-font",
    title: "Words",
    to: "/settings/appearance",
    searchTerms: ["interface font size typography"],
  },
  {
    id: "code-font",
    title: "Code and terminal",
    to: "/settings/appearance",
    searchTerms: ["code font monospace mono size typography"],
  },
  {
    id: "word-wrap",
    title: "Wrap long lines",
    to: "/settings/appearance",
    searchTerms: ["word wrap code tables diffs files"],
  },
  {
    id: "prompt-font",
    title: "Writing box",
    to: "/settings/appearance",
    searchTerms: ["prompt font composer size typography"],
  },
  {
    id: "terminal-font",
    title: "Terminal",
    to: "/settings/appearance",
    searchTerms: ["terminal font monospace size typography"],
  },
  {
    id: "font-smoothing",
    title: "Lighter letters",
    to: "/settings/appearance",
    searchTerms: ["font smoothing antialiasing thin mac"],
  },
  {
    id: "browsers",
    title: SETTINGS_SECTION_LABELS["/settings/browsers"],
    to: "/settings/browsers",
    searchTerms: ["security confirm code sign out"],
  },
  {
    id: "notify-me-here",
    title: "Tell me when a Mate needs me",
    to: "/settings/notifications",
    searchTerms: [
      "notify me when I'm needed notification alert push phone iphone browser desktop question approval release",
    ],
  },
  {
    id: "mates-that-notify",
    title: "Mates you hear from",
    to: "/settings/notifications",
    searchTerms: ["mates that notify you notification mute silence quiet bell"],
  },
  {
    id: "other-chats",
    title: "While Mate is open",
    to: "/settings/notifications",
    searchTerms: [
      "when another chat needs you or finishes notification sound note toast popup in-app completion",
    ],
  },
  {
    id: "send-shortcut",
    title: "Send with",
    to: "/settings/general",
    searchTerms: ["send shortcut enter return command ctrl multiline prompt new line composer"],
  },
  {
    id: "follow-up-behavior",
    title: "A message while it works",
    to: "/settings/general",
    searchTerms: ["follow-up behavior queue steer waits turn running send composer"],
  },
  {
    id: "skills-in-slash-menu",
    title: "Skills in the / menu",
    to: "/settings/general",
    searchTerms: ["show skills slash command menu"],
  },
  {
    id: "response-streaming",
    title: "Answers appear",
    to: "/settings/general",
    searchTerms: ["response streaming output token word paragraph finished wait turn"],
  },
  {
    id: "time-format",
    title: "Time",
    to: "/settings/general",
    searchTerms: ["time format clock 12 24 hour"],
  },
  {
    id: "hide-whitespace-changes",
    title: "Hide whitespace in changes",
    to: "/settings/general",
    searchTerms: ["diff whitespace changes"],
  },
  {
    id: "background-activity",
    title: "Check in the background",
    to: "/settings/general",
    searchTerms: ["background activity battery power less balanced more git fetch interval"],
  },
  {
    id: "provider-update-checks",
    title: "Look for newer coding agents",
    to: "/settings/general",
    searchTerms: ["agent update checks provider version"],
  },
  {
    id: "menu-order",
    title: "Mates by",
    to: "/settings/general",
    searchTerms: ["menu order sort projects last activity name created your order custom"],
  },
  {
    id: "labs-adobe-express",
    title: "Adobe Express",
    to: "/settings/general",
    searchTerms: ["labs experimental design pictures images side panel firefly"],
  },
  {
    id: "diagnostics",
    title: "Diagnostics",
    to: "/settings/general",
    searchTerms: ["processes cpu memory resource history traces logs slow performance debug"],
  },
  {
    id: "keybindings",
    title: "Shortcuts",
    to: "/settings/keybindings",
    searchTerms: ["keybindings keyboard keys hotkeys record reset"],
  },
  {
    id: "providers",
    title: "Coding agents",
    to: "/settings/providers",
    searchTerms: [
      "agents cli codex claude cursor grok opencode antigravity google sign in sign out install subscription instances authentication api key models configuration binary path config directory endpoint arguments environment variables display name accent color custom favorite hidden auto compact",
    ],
  },
  {
    id: "usage-providers",
    title: "Usage providers",
    to: "/settings/providers",
    searchTerms: [
      "usage sources CLIProxyAPI CLI proxy hub quota subscription limits management key add remove",
    ],
  },
  {
    id: "zerops-account",
    title: "Zerops account",
    to: "/settings/mates",
    searchTerms: ["sign in sign out log in log out login logout"],
  },
  {
    id: "zerops-auto-update",
    title: "Keep Mates up to date",
    to: "/settings/mates",
    searchTerms: ["update mates automatically version upkeep"],
  },
  {
    id: "zerops-follow-accept",
    title: "After Accept",
    to: "/settings/mates",
    searchTerms: ["follow main build once rebuild accepted change preview"],
  },
  {
    id: "zerops-follow-merge",
    title: "After Merge",
    to: "/settings/mates",
    searchTerms: ["every push only manually update stage app merged code deploy merge"],
  },
  {
    id: "zerops-tier-tags",
    title: "Tag new stages and productions on Platform",
    to: "/settings/mates",
    searchTerms: ["tier tags stage production prod zerops project tag"],
  },
  {
    id: "zerops-organizations",
    title: "Zerops organizations",
    to: "/settings/mates",
  },
  {
    id: "zerops-hq",
    title: "Mate's servers",
    to: "/settings/mates",
  },
  {
    id: "team",
    title: "Team",
    to: "/settings/team",
    searchTerms: ["invite people members users colleagues roles"],
  },
  {
    id: "voice-everyone",
    title: "Voice and pictures for everyone",
    to: "/settings/voice",
    searchTerms: ["openai openrouter key organization call talk microphone picture image video"],
  },
  {
    id: "your-voice",
    title: "Voice and pictures",
    to: "/settings/your-voice",
    searchTerms: [
      "openai openrouter key language you speak call talk microphone picture image video",
    ],
  },
  {
    id: "connected-apps",
    title: "Connected apps",
    to: "/settings/connected-apps",
    searchTerms: ["mcp chatgpt claude grok codex connector assistant outside app"],
  },
  {
    id: "billing",
    title: "Billing",
    to: "/settings/billing",
    searchTerms: ["credit top up payment invoice cost money price"],
  },
  ...Object.values(AUTOMATION_ROWS),
  {
    id: "persona-templates",
    title: "Personas to start from",
    to: "/settings/mates",
    searchTerms: ["persona templates new persona organization"],
  },
  {
    id: "activity",
    title: "Activity",
    to: "/settings/activity",
    searchTerms: ["audit log history who did what organization"],
  },
  {
    id: "archive",
    title: "Archived chats",
    to: "/settings/archived",
  },
] as const satisfies ReadonlyArray<SettingsSearchItem>;

type SettingsSearchItemId = (typeof SETTINGS_SEARCH_ITEMS)[number]["id"];

const SEARCH_ITEMS_BY_ID = Object.fromEntries(
  SETTINGS_SEARCH_ITEMS.map((item) => [item.id, item]),
) as Readonly<Record<SettingsSearchItemId, SettingsSearchItem>>;

export function matchesDeviceSetting(query: string): boolean {
  return searchSettings(query, [SEARCH_ITEMS_BY_ID["notify-me-here"]]).length > 0;
}

/**
 * `id` and `title` props for the element a search item anchors to. Panels
 * spread (or pick from) this instead of restating the strings, so the catalog
 * and the rendered settings cannot drift apart.
 */
export function searchableSetting(id: Exclude<SettingsSearchItemId, AutomationRow["id"]>): {
  readonly id: string;
  readonly title: string;
} {
  const { id: anchorId, title } = SEARCH_ITEMS_BY_ID[id];
  return { id: anchorId, title };
}

function normalizeSearchText(value: string): string {
  return foldForSearch(value).replace(/\s+/g, " ").trim();
}

/** Shorter than this, a query would find most settings by some word's start. */
const TERMS_FROM = 3;

/**
 * The settings for what was typed: those with it at the start of a word of the title, then those people may remember by
 * another word (`searchTerms`), each typed word starting one of its words.
 */
export function searchSettings(
  query: string,
  items: ReadonlyArray<SettingsSearchItem> = SETTINGS_SEARCH_ITEMS,
): ReadonlyArray<SettingsSearchItem> {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) return [];

  const titled = items.filter((item) =>
    wordStarts(normalizeSearchText(item.title), normalizedQuery),
  );
  if (normalizedQuery.length < TERMS_FROM) return titled;
  const typed = normalizedQuery.split(" ");
  const remembered = items.filter((item) => {
    if (titled.includes(item)) return false;
    const words = normalizeSearchText([item.title, ...(item.searchTerms ?? [])].join(" ")).split(
      " ",
    );
    return typed.every((part) => words.some((word) => word.startsWith(part)));
  });
  return [...titled, ...remembered];
}
