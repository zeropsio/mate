import type { SettingsPage } from "~/components/settings/settingsRooms";

/** An owner's pages of the organization. */
export const ORGANIZATION_PAGES: ReadonlyArray<SettingsPage> = [
  { to: "/settings/team", label: "Team", adminsChange: true },
  { to: "/git", label: "Code" },
  { to: "/usage", label: "Usage" },
  { to: "/settings/billing", label: "Billing" },
  { to: "/settings/activity", label: "Activity" },
  { to: "/settings/automation", label: "Automation", adminsChange: true },
  { to: "/settings/voice", label: "Voice and pictures" },
  { to: "/settings/mates", label: "How Mates work", adminsChange: true },
];

export const YOUR_PAGES: ReadonlyArray<SettingsPage> = [
  { to: "/settings/general", label: "General" },
  { to: "/settings/appearance", label: "Appearance" },
  { to: "/settings/notifications", label: "Notifications" },
  { to: "/settings/browsers", label: "Browsers" },
  { to: "/settings/providers", label: "Coding agents" },
  { to: "/settings/your-voice", label: "Voice and pictures" },
  { to: "/settings/keybindings", label: "Shortcuts", keys: true },
  { to: "/settings/archived", label: "Archive" },
];
