import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { productNameActivity } from "../../design/activity.fixtures.ts";
import { formatShortcutLabel } from "../../keybindings";
import { activityLines } from "./activitySettings.logic.ts";
import { hostedKeybindings } from "./KeybindingsSettings.logic";
import { taskLimitWrite } from "./taskSourcesSettings.logic.ts";
import { invitationChange } from "./teamMember.logic.ts";

// witness: apps/web/src/components/settings/teamMember.logic.ts | names: input.names, → names: undefined,
it("TI1: An invitation carries the typed names, membership and project grants to HQ, so HQ can invite an address without an existing account", () => {
  const names = { firstName: "Ada", lastName: "Lovelace" };
  const membership = {
    roleCode: "NO_ACCESS",
    canCreateProjects: false,
    canViewFinances: false,
    canEditFinances: false,
  } as const;
  const grants = [{ projectId: "project-1", roleCode: "READ_ONLY" }] as const;

  expect(invitationChange({ email: "ada@example.test", names, membership, grants })).toEqual({
    kind: "invite",
    email: "ada@example.test",
    names,
    membership,
    grants,
  });
  expect(invitationChange({ email: "ada@example.test", names, membership, grants: [] })).toEqual({
    kind: "invite",
    email: "ada@example.test",
    names,
    membership,
  });
});

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | [field]: amount, → [field]: held[field],
it("TI2: A changed task limit is sent without Save", () => {
  const held = { minutes: 60, costUsd: 5, monthlyBudgetUsd: 50 };

  expect(taskLimitWrite(held, "minutes", "75")).toEqual({
    kind: "task-limits",
    limits: { minutes: 75, costUsd: 5 },
  });
  expect(taskLimitWrite(held, "costUsd", "")).toEqual({
    kind: "task-limits",
    limits: { minutes: 60, costUsd: null },
  });
  expect(taskLimitWrite(held, "monthlyBudgetUsd", "65")).toEqual({
    kind: "task-limits",
    limits: { minutes: 60, costUsd: 5, monthlyBudgetUsd: 65 },
  });
  expect(taskLimitWrite(held, "minutes", "060")).toBeNull();
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | if (seen.has(key)) continue; → if (seen.has(entry.id)) continue;
it("TI3: Activity uses HQ's Mate names, identifies projects no longer listed, and keeps one routine Git credential issuance per Mate and day across pages", () => {
  const { initial, props } = productNameActivity;
  const pages = activityLines(props.pages, props.names);
  const lines = pages.flatMap(({ lines }) => lines);
  const beforeHq = activityLines(initial.pages, initial.names).flatMap(({ lines }) => lines);

  const cases = [
    {
      behavior: "The latest issuance names the Mate from HQ even while Zerops uses a prefix",
      actual: lines.find(({ key }) => key === "latest-refresh")?.who,
      expected: "Wren",
    },
    {
      behavior: "The revoked credential refers to a project HQ no longer lists",
      actual: lines.find(({ key }) => key === "revocation")?.subject,
      expected: { kind: "removed" },
    },
    {
      behavior: "The same reference stays unknown until HQ's placement answer arrives",
      actual: beforeHq.find(({ key }) => key === "revocation")?.subject,
      expected: { kind: "unknown", target: "Mate" },
    },
    {
      behavior: "An older issuance on the same day folds into the latest one even across pages",
      actual: pages.map(({ lines }) => lines.map(({ key }) => key)),
      expected: [
        ["latest-refresh", "revocation", "mira-refresh"],
        ["failed-refresh", "yesterday-refresh"],
      ],
    },
  ];
  for (const { behavior, actual, expected } of cases) expect(actual, behavior).toEqual(expected);
});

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

// witness: apps/web/src/keybindings.ts | if (!isElectron && browserKeepsShortcut(binding.shortcut, platform)) return false; → if (!isElectron && browserKeepsShortcut(binding.shortcut, platform)) return true;
it("TI4: the shortcut list omits commands the hosted web does not bind", () => {
  const rows = hostedKeybindings(keybindings, "MacIntel");
  expect(
    new Map(
      rows.map(({ command, shortcut }) => [command, formatShortcutLabel(shortcut, "MacIntel")]),
    ),
  ).toEqual(
    new Map([
      ["navigation.back", "⌘["],
      ["sidebar.toggle", "⌘B"],
      ["chat.new", "⇧⌘O"],
      ["commandPalette.toggle", "⌘K"],
      ["composer.stash", "⌘S"],
      ["modelPicker.previousProvider", "⇧⌘Up"],
      ["terminal.split", "⌘D"],
      ["diff.toggle", "⌘D"],
      ["usage.cost", "C"],
    ]),
  );
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | const minutes = Math.round((Date.parse(endedAt) - Date.parse(at)) / 60_000); → const minutes = Math.round((Date.parse(endedAt) - Date.parse(at)) / 1000);
it("TI-DIAGNOSTIC: An operator's diagnostic session is one line naming the Mate, how long it went on from its first command to the end of its last, and what it read, while a restart between sessions stays its own line; breaks: an hour of reads shows as 60 h, or as a line per command", () => {
  const at = "2026-12-19T08:00:00.000Z";
  const entry = (id: string, action: string, label: string, endedAt?: string) => ({
    id,
    at,
    action,
    outcome: "ok" as const,
    actor: { kind: "operator" as const },
    appId: null,
    repo: null,
    number: null,
    subjectId: "mate-wren",
    subjectLabel: label,
    sha: null,
    ...(endedAt === undefined ? {} : { endedAt }),
  });
  const entries = [
    entry("short", "diagnostic_session", "journal", "2026-12-19T08:00:20.000Z"),
    entry("restart", "mate_command_run", "restart"),
    entry("long", "diagnostic_session", "conversations,files,state", "2026-12-19T09:27:00.000Z"),
  ];
  const [page] = activityLines(
    [{ before: null, read: { state: "known", stale: false, page: { entries, next: null } } }],
    { ...productNameActivity.props.names, mate: (id) => (id === "mate-wren" ? "Wren" : undefined) },
  );
  expect(
    page?.lines.map(({ who, what, subject }) => ({ who, what, subject: subject ?? null })),
  ).toEqual([
    {
      who: "A Zerops operator",
      what: "held a diagnostic session on Wren",
      subject: { kind: "named", name: "under a minute, read the service log" },
    },
    { who: "A Zerops operator", what: "restarted Wren", subject: null },
    {
      who: "A Zerops operator",
      what: "held a diagnostic session on Wren",
      subject: {
        kind: "named",
        name: "1 h 27 min, read conversations, files and the Mate's state",
      },
    },
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts |       return "switched the default branch Mate's main follows"; →       return entry.action.replaceAll("_", " ");
it("TI-MAIN-SWITCH: GitHub's switch of a repository's default branch is told once in Activity, by GitHub, naming the repository and its old and new branch; breaks: the switch reads as HQ's raw action name", () => {
  const [line] = activityLines(
    [
      {
        before: null,
        read: {
          state: "known",
          stale: false,
          page: {
            next: null,
            entries: [
              {
                id: "switch",
                at: "2026-12-21T02:00:00.000Z",
                action: "main_branch_switched",
                outcome: "ok",
                actor: { kind: "github" },
                appId: "app",
                repo: "app",
                number: null,
                subjectId: null,
                subjectLabel: "main → trunk",
                sha: null,
              },
            ],
          },
        },
      },
    ],
    { person: () => undefined, mate: () => undefined, project: () => undefined, listedByHq: null },
  ).flatMap(({ lines }) => lines);
  expect([line?.who, line?.what, line?.subject]).toEqual([
    "GitHub",
    "switched the default branch Mate's main follows",
    { kind: "named", name: "app: main → trunk" },
  ]);
});
