import { createFileRoute } from "@tanstack/react-router";

import { HostedKeyboardShortcutsPanel } from "../components/settings/KeyboardShortcuts";
import { KeybindingsSettingsPanel } from "../components/settings/KeybindingsSettings";
import { isElectron } from "../env";
import { isHostedStaticApp } from "../hostedPairing";

export const Route = createFileRoute("/settings/keybindings")({
  component:
    !isElectron && isHostedStaticApp() ? HostedKeyboardShortcutsPanel : KeybindingsSettingsPanel,
});
