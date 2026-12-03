import { expect, it } from "vite-plus/test";

import { hostedShortcutsFixture } from "../../design/keyboard-shortcuts.fixtures";
import { hostedShortcutRows } from "./KeyboardShortcuts.logic";

// witness: apps/web/src/keybindings.ts | if (browserKeepsShortcut(binding.shortcut, platform)) return false; → if (browserKeepsShortcut(binding.shortcut, platform)) return true;
it("TI4: the shortcut list omits commands the hosted web does not bind", () => {
  const { keybindings, platform } = hostedShortcutsFixture;
  const rows = hostedShortcutRows(keybindings, platform, "");

  expect(new Map(rows.map(({ command, keys }) => [command, keys]))).toEqual(
    new Map([
      ["navigation.back", ["⌘["]],
      ["sidebar.toggle", ["⌘B"]],
      ["chat.new", ["⇧⌘O"]],
      ["commandPalette.toggle", ["⌘K"]],
      ["composer.stash", ["⌘S"]],
      ["modelPicker.previousProvider", ["⇧⌘Up"]],
      ["terminal.split", ["⌘D"]],
      ["diff.toggle", ["⌘D"]],
      ["usage.cost", ["C"]],
    ]),
  );
});
