import { expect, it } from "vite-plus/test";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { resolveShortcutCommand } from "./keybindings";

const bindings = [
  {
    command: "usage.limits",
    shortcut: {
      key: "l",
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      modKey: false,
    },
  },
] as ResolvedKeybindingsConfig;
const typed = (altGraph: boolean) => ({
  key: "l",
  code: "KeyL",
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  getModifierState: () => altGraph,
});

// witness: apps/web/src/keybindings.ts | ((!event.ctrlKey && !event.altKey) || !/^[a-z0-9]$/i.test(event.key)) → !/^[a-z0-9]$/i.test(event.key)
it("RP-ALTGR-BARE: A letter typed with AltGr off macOS never fires a bare-key shortcut, which the plain letter still fires; breaks: typing with AltGr on the usage page switches its view", () => {
  expect(resolveShortcutCommand(typed(true), bindings, { platform: "Linux x86_64" })).toBeNull();
  expect(resolveShortcutCommand(typed(false), bindings, { platform: "Linux x86_64" })).toBe(
    "usage.limits",
  );
});
