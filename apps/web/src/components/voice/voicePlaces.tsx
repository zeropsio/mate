/** Voice's two pages, one name in both rooms, and the links that lead to them. Neither has a route yet. */
import { Link } from "@tanstack/react-router";
import { AudioLinesIcon } from "lucide-react";

import type { SettingsPagePath } from "~/components/settings/settingsRooms";

export const ORGANIZATION_VOICE = "/settings/voice" as SettingsPagePath;
export const YOUR_VOICE = "/settings/your-voice" as SettingsPagePath;

export const organizationVoiceLink = <Link to={ORGANIZATION_VOICE} />;
export const voiceUsageLink = <Link to="/usage" />;

export const VoicePageIcon = AudioLinesIcon;
