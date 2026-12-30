/**
 * The pages behind the menu's capsule, by whose they are: the organization's and the person's own.
 * The one list the capsule's panel, each page's bar and ⌘K's page names read.
 */
import { SETTINGS_SECTION_LABELS, settingsPageOffered, type SettingsPath } from "./settingsSearch";

export type SettingsRoomId = "organization" | "you";
export type SettingsPagePath = SettingsPath | "/usage" | "/git";

export interface SettingsPage {
  readonly to: SettingsPagePath;
  readonly label: string;
  /** Only an organization's owner or admin changes it: anyone else reads it. */
  readonly adminsChange?: true;
  /** A page opened from this one, with an address beside it and no name in the bar. */
  readonly holds?: string;
  /** What it lists needs a keyboard: a phone names it only while it is open. */
  readonly keys?: true;
}

/** On a page's name in a list of pages, where the page is of no use to a phone. */
export const NO_KEYS_HERE = "max-sm:pointer-coarse:hidden";

export const SETTINGS_ROOMS: Readonly<Record<SettingsRoomId, ReadonlyArray<SettingsPage>>> = {
  organization: [
    { to: "/settings/team", label: SETTINGS_SECTION_LABELS["/settings/team"], adminsChange: true },
    { to: "/git", label: "Code" },
    { to: "/usage", label: "Usage" },
    { to: "/settings/billing", label: SETTINGS_SECTION_LABELS["/settings/billing"] },
    { to: "/settings/activity", label: SETTINGS_SECTION_LABELS["/settings/activity"] },
    {
      to: "/settings/automation",
      label: SETTINGS_SECTION_LABELS["/settings/automation"],
      adminsChange: true,
    },
    { to: "/settings/voice", label: SETTINGS_SECTION_LABELS["/settings/voice"] },
    {
      to: "/settings/mates",
      label: SETTINGS_SECTION_LABELS["/settings/mates"],
      adminsChange: true,
    },
  ],
  you: [
    {
      to: "/settings/general",
      label: SETTINGS_SECTION_LABELS["/settings/general"],
      holds: "/settings/diagnostics",
    },
    { to: "/settings/appearance", label: SETTINGS_SECTION_LABELS["/settings/appearance"] },
    { to: "/settings/notifications", label: SETTINGS_SECTION_LABELS["/settings/notifications"] },
    { to: "/settings/browsers", label: SETTINGS_SECTION_LABELS["/settings/browsers"] },
    { to: "/settings/providers", label: SETTINGS_SECTION_LABELS["/settings/providers"] },
    { to: "/settings/your-voice", label: SETTINGS_SECTION_LABELS["/settings/your-voice"] },
    {
      to: "/settings/connected-apps",
      label: SETTINGS_SECTION_LABELS["/settings/connected-apps"],
    },
    {
      to: "/settings/keybindings",
      label: SETTINGS_SECTION_LABELS["/settings/keybindings"],
      keys: true,
    },
    { to: "/settings/archived", label: SETTINGS_SECTION_LABELS["/settings/archived"] },
  ],
};

type SettingsViewer = Parameters<typeof settingsPageOffered>[1];

/** A room's pages as this viewer is offered them. */
export function settingsRoomPages(
  room: SettingsRoomId,
  viewer: SettingsViewer,
): ReadonlyArray<SettingsPage> {
  return SETTINGS_ROOMS[room].filter(
    ({ to }) => to === "/usage" || to === "/git" || settingsPageOffered(to, viewer),
  );
}

/** The room and page an address is in: a page under one (a member, an invitation) is that page's. */
export function settingsPlaceOf(
  pathname: string,
): { readonly room: SettingsRoomId; readonly page: SettingsPage } | null {
  for (const room of ["organization", "you"] as const)
    for (const page of SETTINGS_ROOMS[room])
      if (
        pathname === page.to ||
        pathname.startsWith(`${page.to}/`) ||
        (page.holds !== undefined && pathname.startsWith(page.holds))
      )
        return { room, page };
  return null;
}
