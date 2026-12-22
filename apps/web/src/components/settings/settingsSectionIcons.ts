import type { ComponentType } from "react";
import {
  ArchiveIcon,
  BellIcon,
  BotIcon,
  ActivityIcon,
  KeyboardIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  SmileIcon,
  UsersIcon,
  WalletIcon,
  WorkflowIcon,
} from "lucide-react";

import type { SettingsPath } from "./settingsSearch";

/** Each settings section's glyph: its row in the settings nav, and where ⌘K finds it. */
export const SETTINGS_SECTION_ICONS: Readonly<
  Record<SettingsPath, ComponentType<{ className?: string }>>
> = {
  "/settings/general": SlidersHorizontalIcon,
  "/settings/notifications": BellIcon,
  "/settings/appearance": PaletteIcon,
  "/settings/keybindings": KeyboardIcon,
  "/settings/providers": BotIcon,
  "/settings/automation": WorkflowIcon,
  "/settings/team": UsersIcon,
  "/settings/billing": WalletIcon,
  "/settings/activity": ActivityIcon,
  "/settings/mates": SmileIcon,
  "/settings/archived": ArchiveIcon,
};
