/** The keys that open an organization, and what a screen reader hears once one is shown. */
import { useAtomValue } from "@effect/atom-react";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { resolveShortcutCommand } from "~/keybindings";
import { isTerminalFocused } from "~/lib/terminalFocus";
import { isMacPlatform } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useOrganizations, useSwitchOrganization } from "./useOrganizationSwitch";

import { organizationDigit } from "./OrganizationSwitch.logic";

/** What is typed in these would be lost with the page under them. */
const HOLDS_THE_PAGE =
  '[data-slot="dialog-popup"][data-open], [data-slot="alert-dialog-popup"][data-open], [data-slot="sheet-popup"][data-open]';

/** `onSwitch` runs before the organization changes. */
export function useOrganizationKeys(onSwitch: () => void): void {
  const { organizations, current } = useOrganizations();
  const switchTo = useSwitchOrganization();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const usagePageOpen = useLocation({ select: (location) => location.pathname === "/usage" });
  useEffect(() => {
    if (organizations.length < 2) return;
    const mac = isMacPlatform(navigator.platform);
    const onKeyDown = (event: KeyboardEvent) => {
      const digit = organizationDigit(event, mac);
      const asked = digit === null ? undefined : organizations[digit - 1];
      if (asked === undefined || event.defaultPrevented || event.repeat) return;
      if (
        isTerminalFocused() ||
        (event.target instanceof Element && event.target.closest("[data-keybinding-capture]")) ||
        document.querySelector(HOLDS_THE_PAGE) !== null ||
        // A chord the page or the person gave another command stays that command's.
        resolveShortcutCommand(event, keybindings, { context: { usagePageOpen } }) !== null
      )
        return;
      event.preventDefault();
      onSwitch();
      if (asked.membershipId !== current?.membershipId) switchTo(asked.membershipId);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, keybindings, onSwitch, organizations, switchTo, usagePageOpen]);
}

/** Says which organization is shown after a switch, never the one the app opened with. */
export function OrganizationAnnouncer() {
  const { current } = useOrganizations();
  const [first, setFirst] = useState<string | null>(null);
  const [switched, setSwitched] = useState(false);
  if (current !== null && first === null) setFirst(current.membershipId);
  if (current !== null && first !== null && first !== current.membershipId && !switched)
    setSwitched(true);
  return (
    <span className="sr-only" role="status">
      {switched && current !== null ? `${current.name} is open` : ""}
    </span>
  );
}
