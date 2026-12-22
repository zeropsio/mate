import {
  STATIC_KEYBINDING_COMMANDS,
  type KeybindingCommand,
  type KeybindingShortcut,
  type KeybindingWhenNode,
  type ResolvedKeybindingRule,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";

import { formatShortcutLabel, hostedKeybindingAvailable } from "../../keybindings";
import { isMacPlatform } from "../../lib/utils";
import { METRIC_OPTIONS, WINDOW_OPTIONS } from "../usage/usageShortcuts";

type KeybindingSource = "Default" | "Custom" | "Project";

export interface KeybindingRow {
  readonly id: string;
  readonly command: KeybindingCommand;
  readonly key: string;
  /** The key's parts for its keycaps, the key last. */
  readonly keyParts: ReadonlyArray<string>;
  /** The shortcut as the app writes it on this platform ("Ctrl+K", "⌘K"). */
  readonly label: string;
  readonly when: string;
  readonly source: KeybindingSource;
  readonly defaultKey: string | null;
  readonly defaultWhen: string;
  readonly binding: ResolvedKeybindingRule;
  readonly conflicts: ReadonlyArray<string>;
}

export type KeybindingCommandOption = KeybindingCommand;

/** A shortcut's parts as the keybindings file writes them, the key last: a "+" key is one part. */
function shortcutToKeybindingParts(shortcut: KeybindingShortcut): ReadonlyArray<string> {
  const parts: string[] = [];
  if (shortcut.modKey) parts.push("mod");
  if (shortcut.metaKey) parts.push("meta");
  if (shortcut.ctrlKey) parts.push("ctrl");
  if (shortcut.altKey) parts.push("alt");
  if (shortcut.shiftKey) parts.push("shift");
  parts.push(shortcut.key === " " ? "space" : shortcut.key === "escape" ? "esc" : shortcut.key);
  return parts;
}

function shortcutToKeybindingInput(
  shortcut: Parameters<typeof shortcutToKeybindingParts>[0],
): string {
  return shortcutToKeybindingParts(shortcut).join("+");
}

export function whenAstToExpression(node: KeybindingWhenNode | undefined): string {
  if (!node) return "";
  switch (node.type) {
    case "identifier":
      return node.name;
    case "not":
      return `!${wrapWhenExpression(node.node)}`;
    case "and":
      return `${wrapWhenExpression(node.left)} && ${wrapWhenExpression(node.right)}`;
    case "or":
      return `${wrapWhenExpression(node.left)} || ${wrapWhenExpression(node.right)}`;
  }
}

function wrapWhenExpression(node: KeybindingWhenNode): string {
  if (node.type === "identifier" || node.type === "not") return whenAstToExpression(node);
  return `(${whenAstToExpression(node)})`;
}

function sourceForBinding(binding: ResolvedKeybindingRule): KeybindingSource {
  if (String(binding.command).startsWith("script.")) {
    return "Project";
  }

  const bindingKey = shortcutToKeybindingInput(binding.shortcut);
  const bindingWhen = whenAstToExpression(binding.whenAst);
  const isDefault = DEFAULT_RESOLVED_KEYBINDINGS.some(
    (entry) =>
      entry.command === binding.command &&
      shortcutToKeybindingInput(entry.shortcut) === bindingKey &&
      whenAstToExpression(entry.whenAst) === bindingWhen,
  );

  return isDefault ? "Default" : "Custom";
}

function defaultBindingForBinding(
  binding: ResolvedKeybindingRule,
  keybindings: ReadonlyArray<typeof binding>,
): ResolvedKeybindingRule | undefined {
  const bindingKey = shortcutToKeybindingInput(binding.shortcut);
  const bindingWhen = whenAstToExpression(binding.whenAst);
  const isBound = (entry: typeof binding) =>
    keybindings.some(
      (other) =>
        other.command === entry.command &&
        shortcutToKeybindingInput(other.shortcut) === shortcutToKeybindingInput(entry.shortcut) &&
        [whenAstToExpression(entry.whenAst), "false"].includes(whenAstToExpression(other.whenAst)),
    );
  // An edited row does not record which default it replaced; a default the command still has,
  // or one switched off, cannot be it.
  const findDefault = (matches: (entry: typeof binding) => boolean) =>
    DEFAULT_RESOLVED_KEYBINDINGS.find((entry) => matches(entry) && !isBound(entry)) ??
    DEFAULT_RESOLVED_KEYBINDINGS.find(matches);

  return (
    DEFAULT_RESOLVED_KEYBINDINGS.find(
      (entry) =>
        entry.command === binding.command &&
        shortcutToKeybindingInput(entry.shortcut) === bindingKey &&
        whenAstToExpression(entry.whenAst) === bindingWhen,
    ) ??
    findDefault(
      (entry) =>
        entry.command === binding.command && whenAstToExpression(entry.whenAst) === bindingWhen,
    ) ??
    findDefault((entry) => entry.command === binding.command)
  );
}

function keybindingRowId(command: KeybindingCommand, key: string, when: string): string {
  return `${command}\u0000${key}\u0000${when}`;
}

function conflictsWithWhen(leftWhen: string, rightWhen: string): boolean {
  // A "false" condition is never active; an empty one and "true" always are.
  if (leftWhen === "false" || rightWhen === "false") return false;
  const always = (when: string) => when.length === 0 || when === "true";
  return always(leftWhen) || always(rightWhen) || leftWhen === rightWhen;
}

export function keybindingConflictLabels(
  rows: ReadonlyArray<KeybindingRow>,
  input: { readonly rowId: string; readonly key: string; readonly when: string },
): ReadonlyArray<string> {
  if (input.key.trim().length === 0) return [];
  const conflicts: Array<string> = [];
  for (const candidate of rows) {
    if (
      candidate.id !== input.rowId &&
      candidate.key === input.key &&
      conflictsWithWhen(candidate.when, input.when)
    ) {
      conflicts.push(commandLabel(candidate.command));
    }
  }
  return [...new Set(conflicts)].toSorted();
}

/**
 * What a Mate has: no terminal or editor of the person's own, no local chat, and no local
 * workspace, host or branch in its composer, and no list of conversations its number and bracket
 * keys would step through: nothing in the app answers those. Settings lists and offers only the
 * rest.
 */
export function mateHasCommand(command: KeybindingCommand): boolean {
  const name = String(command);
  if (["terminal.", "editor.", "thread.jump."].some((family) => name.startsWith(family)))
    return false;
  return !NOT_IN_MATE.has(name);
}

const NOT_IN_MATE: ReadonlySet<string> = new Set([
  "chat.newLocal",
  "composer.host",
  "composer.workspace",
  "composer.branch",
  "thread.previous",
  "thread.next",
]);

/** What each shortcut does, in the words of the thing it moves. */
const COMMAND_NAMES: Readonly<Record<string, string>> = {
  "appearance.cycle": "Switch between light, dark and the system's look",
  "chat.new": "Start a new conversation",
  "commandPalette.toggle": "Open search",
  "composer.effort": "Choose how hard the Mate thinks",
  "composer.mode": "Choose what the Mate may do without asking",
  "composer.stash": "Set the message you are writing aside",
  "diff.toggle": "Show or hide the changed files",
  "filePicker.toggle": "Find a file in the Mate's code",
  "modelPicker.nextProvider": "In the open model list: next coding agent",
  "modelPicker.previousProvider": "In the open model list: previous coding agent",
  "modelPicker.toggle": "Choose the model",
  "navigation.back": "Go back",
  "navigation.forward": "Go forward",
  "projectSearch.toggle": "Search inside the Mate's code",
  "rightPanel.toggle": "Show or hide the side panel",
  "rightPanel.toggleMaximized": "Make the side panel fill the page",
  "sidebar.toggle": "Show or hide the menu",
  "thread.steerQueuedMessage": "Send the waiting message now",
  "thread.stop": "Stop the Mate",
  "thread.undo": "Undo what you just did",
  "usage.open": "Open Usage",
};

/** The keys a keycap writes other than as its letter. */
const KEY_CAPS: Readonly<Record<string, string>> = {
  arrowdown: "↓",
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  backspace: "Backspace",
  delete: "Delete",
  end: "End",
  enter: "Enter",
  esc: "Esc",
  home: "Home",
  pagedown: "Page Down",
  pageup: "Page Up",
  space: "Space",
  tab: "Tab",
};

/** A key as its keycap writes it: an arrow, a named key, or its letter. */
export function keyCap(key: string): string {
  return KEY_CAPS[key] ?? key.toUpperCase();
}

export function hostedKeybindings(keybindings: ResolvedKeybindingsConfig, platform: string) {
  return keybindings.filter((binding) => hostedKeybindingAvailable(binding, platform));
}

export function buildKeybindingRows(
  keybindings: ResolvedKeybindingsConfig,
  query: string,
  platform: string,
): ReadonlyArray<KeybindingRow> {
  const normalizedQuery = query.trim().toLowerCase();
  // Only a Mate's commands are listed (`mateHasCommand`).
  const rows = keybindings.flatMap((binding, index) => {
    if (!mateHasCommand(binding.command)) return [];
    const defaultBinding = defaultBindingForBinding(binding, keybindings);
    const keyParts = shortcutToKeybindingParts(binding.shortcut);
    const key = keyParts.join("+");
    const when = whenAstToExpression(binding.whenAst);
    return [
      {
        id: `${keybindingRowId(binding.command, key, when)}\u0000${index}`,
        command: binding.command,
        key,
        keyParts,
        label: formatShortcutLabel(binding.shortcut, platform),
        when,
        source: sourceForBinding(binding),
        defaultKey: defaultBinding ? shortcutToKeybindingInput(defaultBinding.shortcut) : null,
        defaultWhen: whenAstToExpression(defaultBinding?.whenAst),
        binding,
        conflicts: [],
      } satisfies KeybindingRow,
    ];
  });

  const rowsWithConflicts = rows.map((row) => {
    const conflicts = keybindingConflictLabels(rows, {
      rowId: row.id,
      key: row.key,
      when: row.when,
    });
    return conflicts.length > 0
      ? Object.assign({}, row, { conflicts: [...new Set(conflicts)].toSorted() })
      : row;
  });

  rowsWithConflicts.sort((left, right) => {
    const commandCompare = commandLabel(left.command).localeCompare(
      commandLabel(right.command),
      undefined,
      { numeric: true },
    );
    if (commandCompare !== 0) return commandCompare;
    return left.key.localeCompare(right.key);
  });

  if (normalizedQuery.length === 0) {
    return rowsWithConflicts;
  }

  return rowsWithConflicts.filter((row) => {
    return (
      row.command.toLowerCase().includes(normalizedQuery) ||
      commandLabel(row.command).toLowerCase().includes(normalizedQuery) ||
      row.key.toLowerCase().includes(normalizedQuery) ||
      // The row also says the platform's label ("Ctrl+K", "⌘K"), not only the stored "mod+k".
      row.label.toLowerCase().includes(normalizedQuery) ||
      row.when.toLowerCase().includes(normalizedQuery) ||
      row.source.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function buildKeybindingCommandOptions(
  keybindings: ResolvedKeybindingsConfig,
): ReadonlyArray<KeybindingCommandOption> {
  const commands = new Set<KeybindingCommand>(STATIC_KEYBINDING_COMMANDS);
  for (const binding of keybindings) {
    commands.add(binding.command);
  }
  return [...commands]
    .filter(mateHasCommand)
    .toSorted((left, right) => commandLabel(left).localeCompare(commandLabel(right)));
}

export function commandLabel(command: KeybindingCommand): string {
  const usageMetric = METRIC_OPTIONS.find((option) => option.command === command);
  if (usageMetric) return `On the Usage page: ${usageMetric.label}`;
  const usagePeriod = WINDOW_OPTIONS.find((option) => option.command === command);
  if (usagePeriod) return `On the Usage page: ${usagePeriod.label}`;
  const raw = String(command);
  const name = COMMAND_NAMES[raw];
  if (name !== undefined) return name;
  if (raw.startsWith("modelPicker.jump."))
    return `In the open model list: choose model ${raw.slice("modelPicker.jump.".length)}`;
  if (raw.startsWith("script.") && raw.endsWith(".run")) {
    return `Run script: ${titleCaseCommandSegment(raw.slice("script.".length, -".run".length))}`;
  }
  return raw.split(".").map(titleCaseCommandSegment).join(": ");
}

function titleCaseCommandSegment(segment: string): string {
  const words: Array<string> = [];
  for (const part of segment.replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[-_\s]+/)) {
    if (part.length > 0) {
      words.push(part.slice(0, 1).toUpperCase() + part.slice(1));
    }
  }
  return words.join(" ");
}

function normalizeShortcutKeyToken(key: string): string | null {
  const normalized = key.toLowerCase();
  if (
    normalized === "meta" ||
    normalized === "control" ||
    normalized === "ctrl" ||
    normalized === "shift" ||
    normalized === "alt" ||
    normalized === "option"
  ) {
    return null;
  }
  if (normalized === " ") return "space";
  if (normalized === "escape") return "esc";
  if (normalized === "arrowup") return "arrowup";
  if (normalized === "arrowdown") return "arrowdown";
  if (normalized === "arrowleft") return "arrowleft";
  if (normalized === "arrowright") return "arrowright";
  if (normalized.length === 1) return normalized;
  if (/^f\d{1,2}$/.test(normalized)) return normalized;
  if (normalized === "enter" || normalized === "tab" || normalized === "backspace") {
    return normalized;
  }
  if (normalized === "delete" || normalized === "home" || normalized === "end") {
    return normalized;
  }
  if (normalized === "pageup" || normalized === "pagedown") return normalized;
  return null;
}

/** Turns a keydown into a binding such as `mod+shift+k` or `tab`. Null for modifier-only presses. */
export function keybindingFromKeyboardEvent(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
  platform: string,
): string | null {
  const keyToken = normalizeShortcutKeyToken(event.key);
  if (!keyToken) return null;

  const parts: string[] = [];
  if (isMacPlatform(platform)) {
    if (event.metaKey) parts.push("mod");
    if (event.ctrlKey) parts.push("ctrl");
  } else {
    if (event.ctrlKey) parts.push("mod");
    if (event.metaKey) parts.push("meta");
  }
  if (event.altKey) parts.push("alt");
  if (event.shiftKey) parts.push("shift");
  parts.push(keyToken);
  return parts.join("+");
}
