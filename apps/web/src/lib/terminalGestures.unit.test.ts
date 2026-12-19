import { expect, it } from "vite-plus/test";

import {
  ghosttyMouseButton,
  ghosttyMouseButtonFromButtons,
  isTerminalPasteShortcut,
} from "./terminalGestures";

const key = (
  key: string,
  code: string,
  modifiers: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean },
) => ({
  key,
  code,
  ctrlKey: modifiers.ctrl === true,
  shiftKey: modifiers.shift === true,
  altKey: modifiers.alt === true,
  metaKey: modifiers.meta === true,
});

// witness: apps/web/src/lib/terminalGestures.ts | if ((buttons & 8) !== 0) return 8; → if ((buttons & 8) !== 0) return 4;
it("WL-SIDEBUTTONS: A mouse's Back and Forward buttons reach a terminal program as buttons 8 and 9, never as the wheel's 4 and 5; breaks: pressing Back in vim scrolls it up", () => {
  // [browser button, buttons mask while it is held, X11 button]
  const table: ReadonlyArray<readonly [number, number, number]> = [
    [0, 1, 1],
    [1, 4, 3],
    [2, 2, 2],
    [3, 8, 8],
    [4, 16, 9],
  ];
  for (const [button, buttons, x11] of table) {
    expect([ghosttyMouseButton(button), ghosttyMouseButtonFromButtons(buttons)]).toEqual([
      x11,
      x11,
    ]);
  }
});

// witness: apps/web/src/lib/terminalGestures.ts | if (isWindowsPlatform(platform)) return event.ctrlKey && !event.altKey && !event.metaKey; → if (isWindowsPlatform(platform)) return event.ctrlKey && event.shiftKey && !event.altKey && !event.metaKey;
it("WL-PASTEKEY: Ctrl+V pastes in a terminal on Windows and reaches the shell as ^V on Linux, Cmd+V pastes on macOS, and a paste chord with another modifier reaches the program; breaks: Ctrl+V on Windows types ^V into the shell", () => {
  // [platform, key, pastes]
  const table: ReadonlyArray<readonly [string, ReturnType<typeof key>, boolean]> = [
    ["Win32", key("v", "KeyV", { ctrl: true }), true],
    ["Win32", key("V", "KeyV", { ctrl: true, shift: true }), true],
    ["Win32", key("v", "KeyV", { ctrl: true, alt: true }), false],
    ["Linux x86_64", key("v", "KeyV", { ctrl: true }), false],
    ["Linux x86_64", key("V", "KeyV", { ctrl: true, shift: true }), true],
    ["Linux x86_64", key("V", "KeyV", { ctrl: true, shift: true, alt: true }), false],
    ["Linux x86_64", key("Insert", "Insert", { shift: true }), true],
    ["Linux x86_64", key("Insert", "Insert", { shift: true, alt: true }), false],
    ["MacIntel", key("v", "KeyV", { meta: true }), true],
    ["MacIntel", key("v", "KeyV", { ctrl: true }), false],
  ];
  for (const [platform, event, pastes] of table) {
    expect([platform, event, isTerminalPasteShortcut(event, platform)]).toEqual([
      platform,
      event,
      pastes,
    ]);
  }
});
