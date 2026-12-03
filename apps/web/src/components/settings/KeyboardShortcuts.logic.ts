import type { KeybindingCommand, ResolvedKeybindingsConfig } from "@t3tools/contracts";

import { formatShortcutLabel, hostedKeybindingAvailable } from "../../keybindings";
import { METRIC_OPTIONS, WINDOW_OPTIONS } from "../usage/usageShortcuts";
import { commandLabel } from "./KeybindingsSettings.logic";

const ACTION_TITLES: Partial<Record<KeybindingCommand, string>> = {
  "appearance.cycle": "Cycle through appearance modes",
  "chat.new": "Start a new chat",
  "commandPalette.toggle": "Open the command palette",
  "composer.effort": "Choose reasoning effort",
  "composer.mode": "Choose the agent's mode",
  "composer.stash": "Stash a prompt",
  "diff.toggle": "Show or hide changes",
  "filePicker.toggle": "Find a file",
  "modelPicker.toggle": "Choose a model",
  "modelPicker.nextProvider": "Go to the next provider",
  "modelPicker.previousProvider": "Go to the previous provider",
  "navigation.back": "Go back",
  "navigation.forward": "Go forward",
  "projectSearch.toggle": "Search project files",
  "rightPanel.toggle": "Show or hide the right panel",
  "sidebar.toggle": "Show or hide the menu",
  "terminal.split": "Split the terminal",
  "terminal.splitVertical": "Split the terminal vertically",
  "terminal.toggle": "Show or hide the terminal",
  "thread.next": "Go to the next chat",
  "thread.previous": "Go to the previous chat",
  "thread.steerQueuedMessage": "Steer with the queued message",
  "thread.undo": "Undo the last chat action",
  "usage.open": "Open Usage",
};

function shortcutTitle(command: KeybindingCommand): string {
  const metric = METRIC_OPTIONS.find((option) => option.command === command);
  if (metric) return `Show usage by ${metric.label.toLowerCase()}`;
  const period = WINDOW_OPTIONS.find((option) => option.command === command);
  if (period) return `Show usage for the past ${period.days === 1 ? "day" : `${period.days} days`}`;
  return ACTION_TITLES[command] ?? commandLabel(command);
}

export function hostedShortcutRows(
  keybindings: ResolvedKeybindingsConfig,
  platform: string,
  query: string,
) {
  const byCommand = new Map<KeybindingCommand, Set<string>>();
  for (const binding of keybindings) {
    if (!hostedKeybindingAvailable(binding, platform)) continue;
    let keys = byCommand.get(binding.command);
    if (!keys) {
      keys = new Set();
      byCommand.set(binding.command, keys);
    }
    keys.add(formatShortcutLabel(binding.shortcut, platform));
  }

  const term = query.trim().toLowerCase();
  return Array.from(byCommand, ([command, keys]) => ({
    command,
    title: shortcutTitle(command),
    keys: [...keys],
  }))
    .filter(({ title, keys }) => [title, ...keys].some((text) => text.toLowerCase().includes(term)))
    .sort((left, right) => left.title.localeCompare(right.title));
}
