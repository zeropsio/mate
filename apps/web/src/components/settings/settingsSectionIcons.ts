import type { ComponentType } from "react";
import {
  BotIcon,
  Building2Icon,
  DramaIcon,
  HistoryIcon,
  KeyboardIcon,
  PaletteIcon,
  Settings2Icon,
  UserRoundIcon,
  UsersIcon,
  WalletIcon,
  WorkflowIcon,
} from "lucide-react";

import type { SettingsPath } from "./settingsSearch";

/** Each settings section's glyph: its row in the settings nav, and where ⌘K finds it. */
export const SETTINGS_SECTION_ICONS: Readonly<
  Record<SettingsPath, ComponentType<{ className?: string }>>
> = {
  "/settings/account": UserRoundIcon,
  "/settings/general": Settings2Icon,
  "/settings/appearance": PaletteIcon,
  "/settings/keybindings": KeyboardIcon,
  "/settings/providers": BotIcon,
  "/settings/hq": Building2Icon,
  "/settings/automation": WorkflowIcon,
  "/settings/team": UsersIcon,
  "/settings/billing": WalletIcon,
  "/settings/activity": HistoryIcon,
  "/settings/personas": DramaIcon,
};
