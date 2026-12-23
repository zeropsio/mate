import {
  STATIC_KEYBINDING_COMMANDS,
  type KeybindingCommand,
  type KeybindingShortcut,
  type KeybindingWhenNode,
  type ResolvedKeybindingRule,
  type ResolvedKeybindingsConfig,
} from "@t3tools/contracts";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";

import {
  browserKeepsKeybinding,
  formatShortcutLabel,
  hostedKeybindingAvailable,
} from "../../keybindings";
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
  /** Its place in the configuration: of two that match, the later one runs. */
  readonly order: number;
  /** The browser keeps it for its own windows and tabs: the page never receives it. */
  readonly kept: boolean;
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

/** The other commands that hold the same keys, and which of them wins: `null` where this one does. */
export interface KeybindingConflict {
  readonly labels: ReadonlyArray<string>;
  readonly winner: string | null;
}

/** What else answers these keys; `null` where nothing does. */
export function keybindingConflictLabels(
  rows: ReadonlyArray<KeybindingRow>,
  input: {
    readonly command: string;
    readonly key: string;
    readonly when: string;
    /** The saved row's place; a draft has none, since saving it puts it last. */
    readonly order: number | undefined;
  },
): KeybindingConflict | null {
  if (input.key.trim().length === 0) return null;
  const others = rows
    .filter(
      (row) =>
        row.command !== input.command &&
        row.key === input.key &&
        conflictsWithWhen(row.when, input.when),
    )
    .toSorted((left, right) => left.order - right.order);
  const last = others.at(-1);
  if (last === undefined) return null;
  const wins = input.order === undefined || input.order > last.order;
  return {
    labels: [...new Set(others.map((row) => commandLabel(row.command)))].toSorted(),
    winner: wins ? null : commandLabel(last.command),
  };
}

/**
 * What a Mate has: no terminal or editor of the person's own, no local chat, and no local
 * workspace, host or branch in its composer: nothing in the app answers those. Settings lists and
 * offers only the rest.
 */
export function mateHasCommand(command: KeybindingCommand): boolean {
  const name = String(command);
  if (["terminal.", "editor."].some((family) => name.startsWith(family))) return false;
  return !NOT_IN_MATE.has(name);
}

const NOT_IN_MATE: ReadonlySet<string> = new Set([
  "chat.newLocal",
  "composer.host",
  "composer.workspace",
  "composer.branch",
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
  "rightPanel.design": "Open the Mate's designs",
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

/**
 * The shortcuts Settings lists: in the hosted app those it offers and those the browser keeps for
 * itself, named so; elsewhere every one the primary's server holds. `query` narrows them.
 */
export function shortcutRows(
  keybindings: ResolvedKeybindingsConfig,
  query: string,
  platform: string,
  hosted: boolean,
): ReadonlyArray<KeybindingRow> {
  return buildKeybindingRows(
    hosted
      ? keybindings.filter(
          (binding) =>
            hostedKeybindingAvailable(binding, platform) ||
            browserKeepsKeybinding(binding, platform),
        )
      : keybindings,
    query,
    platform,
  );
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
        order: index,
        kept: browserKeepsKeybinding(binding, platform),
      } satisfies KeybindingRow,
    ];
  });

  rows.sort((left, right) => {
    const commandCompare = commandLabel(left.command).localeCompare(
      commandLabel(right.command),
      undefined,
      { numeric: true },
    );
    if (commandCompare !== 0) return commandCompare;
    return left.key.localeCompare(right.key);
  });

  if (normalizedQuery.length === 0) {
    return rows;
  }

  return rows.filter((row) => {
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

/** A shortcut on Shortcuts: one command's key, or a run of like ones (model 1 to 9) as one row. */
export type ShortcutEntry =
  | { readonly kind: "one"; readonly name: string; readonly row: KeybindingRow }
  | {
      readonly kind: "series";
      readonly name: string;
      readonly members: ReadonlyArray<{ readonly name: string; readonly row: KeybindingRow }>;
    };

export interface ShortcutGroup {
  readonly title: string;
  readonly entries: ReadonlyArray<ShortcutEntry>;
}

/** A run of like commands: its one name, and each member's own. */
interface ShortcutSeries {
  readonly prefix: string;
  readonly name: string;
  readonly member: (command: string) => string;
}

/**
 * Where each shortcut works, in order, and its name there: a name its group's title completes
 * ("Open the list" under Choosing a model). A run of like commands is named once.
 */
const SHORTCUT_GROUPS: ReadonlyArray<{
  readonly title: string;
  readonly items: ReadonlyArray<readonly [command: string, name: string] | ShortcutSeries>;
}> = [
  {
    title: "Everywhere",
    items: [
      ["commandPalette.toggle", "Search"],
      ["sidebar.toggle", "Show or hide the menu"],
      ["chat.new", "Start a new conversation"],
      ["navigation.back", "Go back"],
      ["navigation.forward", "Go forward"],
      ["usage.open", "Open Usage"],
      ["appearance.cycle", "Light, dark or as your system"],
    ],
  },
  {
    title: "In a conversation",
    items: [
      ["thread.steerQueuedMessage", "Send the waiting message now"],
      ["composer.stash", "Set your message aside"],
      ["thread.undo", "Undo what you just did"],
      ["thread.stop", "Stop the Mate"],
      ["rightPanel.toggle", "Show or hide the side panel"],
      ["rightPanel.toggleMaximized", "Make the side panel fill the page"],
      ["rightPanel.design", "Open the Mate's designs"],
      ["diff.toggle", "Show or hide the changed files"],
      ["filePicker.toggle", "Find a file"],
      ["projectSearch.toggle", "Search inside the code"],
    ],
  },
  {
    title: "Choosing a model",
    items: [
      ["modelPicker.toggle", "Open the list"],
      ["composer.effort", "How hard it thinks"],
      ["composer.mode", "What it may do without asking"],
      {
        prefix: "modelPicker.jump.",
        name: "Pick a model in the list",
        member: (command) => `Model ${command.slice("modelPicker.jump.".length)}`,
      },
      ["modelPicker.nextProvider", "Next coding agent"],
      ["modelPicker.previousProvider", "Previous coding agent"],
    ],
  },
  {
    title: "On Usage",
    items: [
      ...METRIC_OPTIONS.map(({ command, label }) => [command, label] as const),
      {
        prefix: "usage.period.",
        name: "Its period",
        member: (command) =>
          WINDOW_OPTIONS.find((option) => option.command === command)?.label ?? command,
      },
    ],
  },
];

/** The order a run's members keep: model 1 to 9, a day to a quarter. */
const SERIES_ORDER: ReadonlyArray<string> = [
  ...Array.from({ length: 9 }, (_, index) => `modelPicker.jump.${String(index + 1)}`),
  ...WINDOW_OPTIONS.map(({ command }) => command),
];

/**
 * The shortcuts by where they work, each group in its own order; a command no group names (a
 * project's script) stands under Other by its full name. A group with nothing left is left out.
 */
export function shortcutGroups(rows: ReadonlyArray<KeybindingRow>): ReadonlyArray<ShortcutGroup> {
  const placed = new Set<KeybindingRow>();
  const groups = SHORTCUT_GROUPS.map(({ title, items }): ShortcutGroup => {
    const entries: ShortcutEntry[] = [];
    for (const item of items) {
      if (!("prefix" in item)) {
        const [command, name] = item;
        for (const row of rows)
          if (row.command === command) {
            entries.push({ kind: "one", name, row });
            placed.add(row);
          }
        continue;
      }
      const { prefix, name, member } = item;
      const members = rows
        .filter((row) => String(row.command).startsWith(prefix))
        .toSorted(
          (left, right) =>
            SERIES_ORDER.indexOf(String(left.command)) -
            SERIES_ORDER.indexOf(String(right.command)),
        )
        .map((row) => ({ name: member(String(row.command)), row }));
      for (const { row } of members) placed.add(row);
      if (members.length > 0) entries.push({ kind: "series", name, members });
    }
    return { title, entries };
  });
  const other = rows
    .filter((row) => !placed.has(row))
    .map((row): ShortcutEntry => ({ kind: "one", name: commandLabel(row.command), row }));
  return [...groups, { title: "Other", entries: other }].filter(
    ({ entries }) => entries.length > 0,
  );
}
