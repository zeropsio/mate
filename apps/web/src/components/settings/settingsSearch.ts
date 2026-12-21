import { isElectron } from "~/env";

export type SettingsPath =
  | "/settings/general"
  | "/settings/notifications"
  | "/settings/appearance"
  | "/settings/keybindings"
  | "/settings/providers"
  | "/settings/connections"
  | "/settings/zerops"
  | "/settings/automation"
  | "/settings/team"
  | "/settings/billing"
  | "/settings/activity"
  | "/settings/personas"
  | "/settings/archived";

export interface SettingsSearchItem {
  readonly id: string;
  readonly title: string;
  readonly to: SettingsPath;
  readonly targetId?: string;
  /** Descriptions, option labels, and aliases people may remember instead of the title. */
  readonly searchTerms?: ReadonlyArray<string>;
  // Its row only renders in the desktop app, so a browser result would land on
  // an anchor that isn't there.
  readonly desktopOnly?: boolean;
}

/**
 * Section labels in sidebar order. The sidebar nav and the search-result
 * subtitles both render from this record, so each label exists once.
 */
export const SETTINGS_SECTION_LABELS: Readonly<Record<SettingsPath, string>> = {
  "/settings/general": "General",
  "/settings/notifications": "Notifications",
  "/settings/appearance": "Appearance",
  "/settings/keybindings": "Keybindings",
  "/settings/archived": "Archive",
  "/settings/zerops": "Zerops",
  "/settings/team": "Team",
  "/settings/billing": "Billing & spend",
  "/settings/activity": "Activity",
  "/settings/automation": "Automation",
  "/settings/personas": "Personas",
  "/settings/providers": "Providers",
  "/settings/connections": "Environments",
};

/**
 * The sections grouped by whose settings they are: the person's own, their organization's, and
 * the Mates' agents and code. The nav draws a group's label over its sections, in this order.
 */
export const SETTINGS_NAV_GROUPS: ReadonlyArray<{
  readonly label: string;
  readonly sections: ReadonlyArray<SettingsPath>;
}> = [
  {
    label: "You",
    sections: [
      "/settings/general",
      "/settings/notifications",
      "/settings/appearance",
      "/settings/keybindings",
      "/settings/archived",
    ],
  },
  {
    label: "Organization",
    sections: [
      "/settings/zerops",
      "/settings/team",
      "/settings/billing",
      "/settings/activity",
      "/settings/automation",
      "/settings/personas",
    ],
  },
  {
    label: "Mates and code",
    sections: ["/settings/providers", "/settings/connections"],
  },
];

/**
 * The team, its billing, its activity and the persona templates are an organization's: offered
 * only signed in with one.
 */
const ORGANIZATION_PAGES: ReadonlySet<SettingsPath> = new Set([
  "/settings/team",
  "/settings/billing",
  "/settings/activity",
  "/settings/personas",
]);

/** Billing and activity are its owners' and admins' alone: nobody else is offered them. */
const ADMIN_PAGES: ReadonlySet<SettingsPath> = new Set(["/settings/billing", "/settings/activity"]);

/** Whether a settings page is offered to this viewer: in an organization, and as its admin. */
export function settingsPageOffered(
  to: SettingsPath,
  viewer: { readonly withOrganization: boolean; readonly administers: boolean },
): boolean {
  if (ORGANIZATION_PAGES.has(to) && !viewer.withOrganization) return false;
  return !ADMIN_PAGES.has(to) || viewer.administers;
}

/**
 * Every searchable setting, in result order. This catalog is the single
 * source of truth for anchor ids and visible titles: panels render both via
 * `searchableSetting`, so a retitle (or, later, a translation pass) happens
 * here once instead of separately in the panel and the index.
 */
export const SETTINGS_SEARCH_ITEMS = [
  {
    id: "color-scheme",
    title: "Color scheme",
    to: "/settings/appearance",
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
    title: "Glass opacity",
    to: "/settings/appearance",
  },
  {
    id: "diff-color-scheme",
    title: "Diff colors",
    to: "/settings/appearance",
    searchTerms: ["red green blue orange additions deletions changes counts palette colorblind"],
  },
  {
    id: "interface-font",
    title: "Interface font",
    to: "/settings/appearance",
  },
  {
    id: "prompt-font",
    title: "Prompt font",
    to: "/settings/appearance",
  },
  {
    id: "code-font",
    title: "Code font",
    to: "/settings/appearance",
  },
  {
    id: "terminal-font",
    title: "Terminal font",
    to: "/settings/appearance",
  },
  {
    id: "font-smoothing",
    title: "Font smoothing",
    to: "/settings/appearance",
  },
  {
    id: "word-wrap",
    title: "Word wrap",
    to: "/settings/appearance",
  },
  {
    id: "project-grouping",
    title: "Project grouping",
    to: "/settings/general",
  },
  {
    id: "notify-me-here",
    title: "Notify me when a Mate needs me",
    to: "/settings/notifications",
    searchTerms: ["notification alert push phone iphone browser desktop question approval"],
  },
  {
    id: "mates-that-notify",
    title: "Mates that notify you",
    to: "/settings/notifications",
    searchTerms: ["notification mute silence"],
  },
  {
    id: "other-chats",
    title: "When another chat needs you or finishes",
    to: "/settings/notifications",
    searchTerms: ["notification sound toast popup in-app completion"],
  },
  {
    id: "time-format",
    title: "Time format",
    to: "/settings/general",
  },
  {
    id: "send-shortcut",
    title: "Send shortcut",
    to: "/settings/general",
    searchTerms: ["enter return command ctrl multiline prompt new line composer"],
  },
  {
    id: "response-streaming",
    title: "Response streaming",
    to: "/settings/general",
    searchTerms: ["output token paragraph buffered wait turn legacy"],
  },
  {
    id: "hide-whitespace-changes",
    title: "Hide whitespace changes",
    to: "/settings/general",
  },
  {
    id: "skills-in-slash-menu",
    title: "Show skills in slash menu",
    to: "/settings/general",
  },
  {
    id: "follow-up-behavior",
    title: "Follow-up behavior",
    to: "/settings/general",
    searchTerms: ["queue steer running turn send default behavior composer"],
  },
  {
    id: "provider-update-checks",
    title: "Agent update checks",
    to: "/settings/general",
  },
  {
    id: "archive-confirmation",
    title: "Archive confirmation",
    to: "/settings/general",
  },
  {
    id: "quit-confirmation",
    title: "Hold to quit",
    to: "/settings/general",
    desktopOnly: true,
  },
  {
    id: "diagnostics",
    title: "Diagnostics",
    to: "/settings/general",
  },
  {
    id: "legacy-plan-mode",
    title: "Plan mode (legacy)",
    to: "/settings/general",
  },
  {
    id: "keybindings",
    title: "Keybindings",
    to: "/settings/keybindings",
  },
  {
    id: "providers",
    title: "Providers",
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
    id: "remote-environments",
    title: "Remote environments",
    to: "/settings/connections",
  },
  {
    id: "zerops-account",
    title: "Zerops account",
    to: "/settings/zerops",
  },
  {
    id: "zerops-auto-update",
    title: "Update Mates automatically",
    to: "/settings/zerops",
  },
  {
    id: "zerops-follow-accept",
    title: "After Accept",
    to: "/settings/zerops",
    searchTerms: ["follow main build once rebuild accepted change preview"],
  },
  {
    id: "zerops-follow-merge",
    title: "After Merge",
    to: "/settings/zerops",
    searchTerms: ["every push only manually update stage merged app deploy merge"],
  },
  {
    id: "zerops-tier-tags",
    title: "Tag new stage and production projects",
    to: "/settings/zerops",
    searchTerms: ["tier tags stage production prod zerops project tag"],
  },
  {
    id: "zerops-organizations",
    title: "Zerops organizations",
    to: "/settings/zerops",
  },
  {
    id: "zerops-hq",
    title: "HQ",
    to: "/settings/zerops",
  },
  {
    id: "automation-model-key",
    title: "Model key",
    to: "/settings/automation",
    searchTerms: ["automated mates nebius token factory api key opencode organization"],
  },
  {
    id: "automation-github",
    title: "GitHub",
    to: "/settings/automation",
    searchTerms: ["connect github app bot issues installation automated mates"],
  },
  {
    id: "automation-slack",
    title: "Slack",
    to: "/settings/automation",
    searchTerms: ["automated mates tasks channel workspace"],
  },
  {
    id: "automation-discord",
    title: "Discord",
    to: "/settings/automation",
    searchTerms: ["automated mates tasks channel server"],
  },
  {
    id: "automation-model",
    title: "Model",
    to: "/settings/automation",
    searchTerms: ["automated mates model nebius glm deepseek qwen price cheap"],
  },
  {
    id: "automation-limits",
    title: "Limits per task",
    to: "/settings/automation",
    searchTerms: ["automated mates minutes cost budget"],
  },
  {
    id: "persona-templates",
    title: "Persona templates",
    to: "/settings/personas",
    searchTerms: ["personas organization"],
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

/**
 * `id` and `title` props for the element a search item anchors to. Panels
 * spread (or pick from) this instead of restating the strings, so the catalog
 * and the rendered settings cannot drift apart.
 */
export function searchableSetting(id: SettingsSearchItemId): {
  readonly id: string;
  readonly title: string;
} {
  const { id: anchorId, title } = SEARCH_ITEMS_BY_ID[id];
  return { id: anchorId, title };
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function searchSettings(
  query: string,
  items: ReadonlyArray<SettingsSearchItem> = SETTINGS_SEARCH_ITEMS,
): ReadonlyArray<SettingsSearchItem> {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) return [];

  return items.filter(
    (item) =>
      (isElectron || item.desktopOnly !== true) &&
      normalizeSearchText(item.title).includes(normalizedQuery),
  );
}
