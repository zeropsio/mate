import { compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { expect, it } from "vite-plus/test";

import { buildKeybindingRows } from "./KeybindingsSettings.logic";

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
