import type { KeybindingCommand, ResolvedKeybindingRule } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import type { KeybindingRow } from "~/components/settings/KeybindingsSettings.logic";
import type { ShortcutsView } from "~/components/settings/KeybindingsSettings";

type Props = ComponentProps<typeof ShortcutsView>;

const MAC: Readonly<Record<string, string>> = { mod: "⌘", alt: "⌥", shift: "⇧" };

/** Each row's place in the keybindings file: the one written last runs. */
let placed = 0;

/** A shortcut as the settings list holds it: `parts` as the keybindings file writes them. */
const row = (
  command: KeybindingCommand,
  parts: ReadonlyArray<string>,
  extra: Partial<Pick<KeybindingRow, "source" | "defaultKey" | "when" | "kept">> = {},
): KeybindingRow => {
  const key = parts.join("+");
  const binding: ResolvedKeybindingRule = {
    command,
    shortcut: {
      key: parts.at(-1)!,
      metaKey: false,
      ctrlKey: false,
      shiftKey: parts.includes("shift"),
      altKey: parts.includes("alt"),
      modKey: parts.includes("mod"),
    },
  };
  return {
    id: `${command}\u0000${key}`,
    command,
    key,
    keyParts: parts,
    label: parts.map((part) => MAC[part] ?? part.toUpperCase()).join(""),
    when: "",
    source: "Default",
    defaultKey: key,
    defaultWhen: "",
    binding,
    order: placed++,
    kept: false,
    ...extra,
  };
};

/** The browser keeps it for a new window. */
const NEW_CONVERSATION = row("chat.new", ["mod", "n"], { kept: true });

export const ROWS: ReadonlyArray<KeybindingRow> = [
  row("commandPalette.toggle", ["mod", "k"]),
  row("sidebar.toggle", ["mod", "b"]),
  NEW_CONVERSATION,
  row("chat.new", ["mod", "shift", "o"]),
  row("navigation.back", ["mod", "["]),
  row("navigation.forward", ["mod", "]"]),
  row("usage.open", ["mod", "u"]),
  row("appearance.cycle", ["mod", "alt", "shift", "a"]),
  row("thread.steerQueuedMessage", ["mod", "shift", "enter"]),
  row("composer.stash", ["mod", "s"]),
  row("thread.undo", ["mod", "z"]),
  row("rightPanel.toggle", ["mod", "alt", "b"]),
  row("diff.toggle", ["mod", "d"]),
  row("filePicker.toggle", ["mod", "p"]),
  row("projectSearch.toggle", ["mod", "shift", "f"]),
  row("modelPicker.toggle", ["mod", "shift", "m"]),
  row("composer.effort", ["mod", "shift", "e"]),
  row("composer.mode", ["mod", "shift", "a"]),
  ...Array.from({ length: 9 }, (_, index) =>
    row(`modelPicker.jump.${String(index + 1)}` as KeybindingCommand, ["mod", String(index + 1)]),
  ),
  row("modelPicker.nextProvider", ["mod", "shift", "arrowdown"]),
  row("modelPicker.previousProvider", ["mod", "shift", "arrowup"]),
  row("usage.cost", ["c"]),
  row("usage.tokens", ["t"]),
  row("usage.voice", ["v"]),
  row("usage.made", ["i"]),
  row("usage.limits", ["l"]),
  row("usage.period.day", ["mod", "shift", "1"]),
  row("usage.period.week", ["mod", "shift", "2"]),
  row("usage.period.month", ["mod", "shift", "3"]),
  row("usage.period.quarter", ["mod", "shift", "4"]),
];

/** What Find keeps of them for "model". */
export const FOUND = ROWS.filter(({ command }) => command.startsWith("modelPicker"));

/** A key the person chose, which the same key of the menu's toggle clashes with. */
export const EDITED: ReadonlyArray<KeybindingRow> = ROWS.map((entry) =>
  entry.command === "diff.toggle"
    ? { ...row("diff.toggle", ["mod", "b"]), source: "Custom", defaultKey: "mod+d" }
    : entry,
);

/** A project's own script, which no group names. */
export const WITH_SCRIPT: ReadonlyArray<KeybindingRow> = [
  ...ROWS,
  row("script.deploy-stage.run" as KeybindingCommand, ["mod", "shift", "y"], {
    source: "Project",
  }),
];

export const NO_ACTIONS: Props["actions"] = null;

export const ACTIONS: NonNullable<Props["actions"]> = {
  saving: null,
  refusal: null,
  save: () => {},
  reset: () => {},
  remove: () => {},
};

export const REFUSED: NonNullable<Props["actions"]> = {
  ...ACTIONS,
  refusal: {
    command: "diff.toggle",
    words: "The keybinding was not saved: the file is read-only.",
  },
};

export const COMMANDS: Props["commandOptions"] = ROWS.map(({ command }) => command);

/** In the desktop app the browser keeps nothing. */
export const DESKTOP_ROWS = ROWS.map((entry) => ({ ...entry, kept: false }));
