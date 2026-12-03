import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";

const mod = { modKey: true, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false };
const shiftMod = { ...mod, shiftKey: true };
const terminalFocus = { type: "identifier", name: "terminalFocus" } as const;
const outsideTerminal = { type: "not", node: terminalFocus } as const;
const isDesktop = { type: "identifier", name: "isDesktop" } as const;
const modelPickerOpen = { type: "identifier", name: "modelPickerOpen" } as const;
const usagePageOpen = { type: "identifier", name: "usagePageOpen" } as const;

const keybindings: ResolvedKeybindingsConfig = [
  { command: "navigation.back", shortcut: { ...mod, key: "[" }, whenAst: outsideTerminal },
  { command: "sidebar.toggle", shortcut: { ...mod, key: "b" } },
  { command: "chat.new", shortcut: { ...mod, key: "n" }, whenAst: outsideTerminal },
  { command: "chat.new", shortcut: { ...shiftMod, key: "o" }, whenAst: outsideTerminal },
  { command: "chat.newLocal", shortcut: { ...shiftMod, key: "n" }, whenAst: outsideTerminal },
  { command: "view.reopenClosed", shortcut: { ...shiftMod, key: "t" } },
  { command: "commandPalette.toggle", shortcut: { ...mod, key: "k" }, whenAst: outsideTerminal },
  { command: "composer.stash", shortcut: { ...mod, key: "s" }, whenAst: outsideTerminal },
  { command: "composer.previousWorktree", shortcut: { ...shiftMod, key: "l" } },
  { command: "editor.openFavorite", shortcut: { ...mod, key: "o" } },
  { command: "thread.jump.1", shortcut: { ...mod, key: "1" }, whenAst: isDesktop },
  {
    command: "modelPicker.jump.1",
    shortcut: { ...mod, key: "1" },
    whenAst: { type: "and", left: modelPickerOpen, right: isDesktop },
  },
  {
    command: "modelPicker.previousProvider",
    shortcut: { ...shiftMod, key: "arrowup" },
    whenAst: modelPickerOpen,
  },
  { command: "terminal.split", shortcut: { ...mod, key: "d" }, whenAst: terminalFocus },
  { command: "diff.toggle", shortcut: { ...mod, key: "d" }, whenAst: outsideTerminal },
  { command: "usage.cost", shortcut: { ...mod, modKey: false, key: "c" }, whenAst: usagePageOpen },
];

export const hostedShortcutsFixture = { keybindings, platform: "MacIntel" };
