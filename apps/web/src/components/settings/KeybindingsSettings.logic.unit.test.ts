import { compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { expect, it } from "vite-plus/test";

import {
  buildKeybindingCommandOptions,
  buildKeybindingRows,
  commandLabel,
  hostedKeybindings,
} from "./KeybindingsSettings.logic";

// witness: apps/web/src/components/settings/KeybindingsSettings.logic.ts | DEFAULT_RESOLVED_KEYBINDINGS.find((entry) => matches(entry) && !isBound(entry)) ?? → DEFAULT_RESOLVED_KEYBINDINGS.find(matches) ??
it("TI-RESET-SHORTCUT: Reset on an edited shortcut of a command with two defaults offers the default it replaced, not the one still bound; breaks: Reset binds the other default a second time and the replaced shortcut is lost", () => {
  const keybindings = compileResolvedKeybindingsConfig(
    DEFAULT_KEYBINDINGS.map((rule) =>
      rule.command === "chat.new" && rule.key === "mod+shift+o" ? { ...rule, key: "mod+j" } : rule,
    ),
  );
  const edited = buildKeybindingRows(keybindings, "", "MacIntel").find(
    (row) => row.command === "chat.new" && row.key === "mod+j",
  );
  expect(edited?.defaultKey).toBe("mod+shift+o");
});

// witness: apps/web/src/components/settings/KeybindingsSettings.logic.ts | if (["terminal.", "editor.", "thread.jump."].some( → if (["editor.", "thread.jump."].some(
it("TI-MATE-SHORTCUTS: Settings lists and offers only the shortcuts a Mate has: no terminal, no editor, no local chat, no local workspace, host or branch, and no conversation list to step through; breaks: the list names a terminal the person never meets in Mate, or ⌘1 a second time for a jump nothing answers", () => {
  const keybindings = compileResolvedKeybindingsConfig(DEFAULT_KEYBINDINGS);
  const gone = (command: string) =>
    command.startsWith("terminal.") ||
    command.startsWith("editor.") ||
    command.startsWith("thread.jump.") ||
    [
      "chat.newLocal",
      "composer.host",
      "composer.workspace",
      "composer.branch",
      "thread.previous",
      "thread.next",
    ].includes(command);
  for (const hosted of [false, true]) {
    const listed = buildKeybindingRows(
      hosted ? hostedKeybindings(keybindings, "MacIntel") : keybindings,
      "",
      "MacIntel",
    ).map((row) => row.command);
    expect(listed.filter(gone)).toEqual([]);
    expect(listed).toContain("commandPalette.toggle");
    expect(listed).toContain("chat.new");
  }
  const offered = buildKeybindingCommandOptions(keybindings);
  expect(offered.filter(gone)).toEqual([]);
  // Each says what it does in a name of its own, never its command's spelling.
  const names = offered.map(commandLabel);
  expect(new Set(names).size).toBe(names.length);
  expect(names.filter((name) => /toggle|queued|picker|: Jump/iu.test(name))).toEqual([]);
});
