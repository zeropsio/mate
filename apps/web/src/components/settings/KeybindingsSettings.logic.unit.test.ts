import { compileResolvedKeybindingsConfig, DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { expect, it } from "vite-plus/test";

import {
  buildKeybindingCommandOptions,
  buildKeybindingRows,
  commandLabel,
  keybindingConflictLabels,
  hostedKeybindings,
  shortcutGroups,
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

// witness: apps/web/src/components/settings/KeybindingsSettings.logic.ts | if (["terminal.", "editor."].some( → if (["editor."].some(
it("TI-MATE-SHORTCUTS: Settings lists and offers only the shortcuts a Mate has: no terminal, no editor, no local chat and no local workspace, host or branch; breaks: the list names a terminal the person never meets in Mate", () => {
  const keybindings = compileResolvedKeybindingsConfig(DEFAULT_KEYBINDINGS);
  const gone = (command: string) =>
    command.startsWith("terminal.") ||
    command.startsWith("editor.") ||
    ["chat.newLocal", "composer.host", "composer.workspace", "composer.branch"].includes(command);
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

// witness: apps/web/src/components/settings/KeybindingsSettings.logic.ts | input.order > last.order; → input.order < last.order;
it("TI-SAMEKEYS: Where two commands hold the same keys each row says which other one does and which of them runs, the later in the configuration, and an unsaved edit always wins; breaks: a person presses the keys and cannot know which command answers", () => {
  const rows = buildKeybindingRows(
    compileResolvedKeybindingsConfig([
      { command: "commandPalette.toggle", key: "mod+k" },
      { command: "chat.new", key: "mod+k" },
    ]),
    "",
    "MacIntel",
  );
  const said = (command: string, edited = false) => {
    const row = rows.find((candidate) => candidate.command === command)!;
    return keybindingConflictLabels(rows, { ...row, order: edited ? undefined : row.order });
  };
  expect(said("chat.new")).toEqual({ labels: ["Open search"], winner: null });
  expect(said("commandPalette.toggle")).toEqual({
    labels: ["Start a new conversation"],
    winner: "Start a new conversation",
  });
  expect(said("commandPalette.toggle", true)).toEqual({
    labels: ["Start a new conversation"],
    winner: null,
  });
});

// witness: apps/web/src/components/settings/KeybindingsSettings.logic.ts | if (members.length > 0) entries.push({ kind: "series", name, members }); → for (const member of members) entries.push({ kind: "one", ...member });
it("TI-SHORTCUT-GROUPS: Shortcuts stand under where they work, choosing model 1 to 9 as one row of its nine in order, and a project's script under Other; breaks: nine near-identical rows bury the list, or a script's shortcut is not listed at all", () => {
  const keybindings = compileResolvedKeybindingsConfig([
    ...DEFAULT_KEYBINDINGS,
    { key: "mod+shift+y", command: "script.deploy.run" },
  ]);
  const groups = shortcutGroups(buildKeybindingRows(keybindings, "", "MacIntel"));
  const model = groups.find(({ title }) => title === "Choosing a model");
  const series = model?.entries.find((entry) => entry.kind === "series");
  expect(series?.kind === "series" ? series.members.map(({ name }) => name) : []).toEqual(
    Array.from({ length: 9 }, (_, index) => `Model ${String(index + 1)}`),
  );
  expect(groups.at(-1)?.title).toBe("Other");
  expect(groups.at(-1)?.entries.map(({ name }) => name)).toEqual(["Run script: Deploy"]);
});
