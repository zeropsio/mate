import type { ComponentType } from "react";
import {
  ArchiveIcon,
  AudioLinesIcon,
  BellIcon,
  PanelsTopLeftIcon,
  BotIcon,
  CableIcon,
  ActivityIcon,
  ChartNoAxesColumnIcon,
  GitPullRequestIcon,
  KeyboardIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  SmileIcon,
  UsersIcon,
  WalletIcon,
  WorkflowIcon,
} from "lucide-react";

import type { SettingsPagePath } from "./settingsRooms";

/** Each page's glyph: its row in the capsule's panel, and where ⌘K finds it. */
export const SETTINGS_PAGE_ICONS: Readonly<
  Record<SettingsPagePath, ComponentType<{ className?: string }>>
> = {
  "/settings/general": SlidersHorizontalIcon,
  "/settings/notifications": BellIcon,
  "/settings/browsers": PanelsTopLeftIcon,
  "/settings/appearance": PaletteIcon,
  "/settings/keybindings": KeyboardIcon,
  "/settings/providers": BotIcon,
  "/settings/automation": WorkflowIcon,
  "/settings/voice": AudioLinesIcon,
  "/settings/your-voice": AudioLinesIcon,
  "/settings/connected-apps": CableIcon,
  "/settings/team": UsersIcon,
  "/git": GitPullRequestIcon,
  "/usage": ChartNoAxesColumnIcon,
  "/settings/billing": WalletIcon,
  "/settings/activity": ActivityIcon,
  "/settings/mates": SmileIcon,
  "/settings/archived": ArchiveIcon,
};
