import type { ResolvedKeybindingsConfig } from "@t3tools/contracts";
import { presetMembership } from "@t3tools/client-runtime/zerops/teamRoles";
import { expect, it } from "vite-plus/test";

import { productNameActivity } from "../../design/activity.fixtures.ts";
import { formatShortcutLabel } from "../../keybindings";
import { activityFeed, type ActivityDays } from "./activitySettings.logic.ts";
import { hostedKeybindings } from "./KeybindingsSettings.logic";
import { taskLimitWrite } from "./taskSourcesSettings.logic.ts";
import {
  advancedChoices,
  hiddenAsAdminLine,
  invitationChange,
  projectAccessIntro,
  roleCards,
} from "./teamMember.logic.ts";

/** Every entry a feed shows, those many Mates' one entry holds among them. */
const feedLines = (feed: ActivityDays) =>
  feed.days.flatMap(({ items }) =>
    items.flatMap((item) => (item.kind === "one" ? [item.line] : item.lines)),
  );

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

// witness: apps/web/src/components/settings/taskSourcesSettings.logic.ts | limits: { [field]: amount } → limits: { minutes: held.minutes, [field]: amount }
it("TI2: A changed task limit is sent without Save, alone; breaks: a colleague's new minutes fall back to what this page held when a budget is saved here", () => {
  const held = { minutes: 60, costUsd: 5, monthlyBudgetUsd: 50 };

  expect(taskLimitWrite(held, "minutes", "75")).toEqual({
    kind: "task-limits",
    limits: { minutes: 75 },
  });
  expect(taskLimitWrite(held, "costUsd", "")).toEqual({
    kind: "task-limits",
    limits: { costUsd: null },
  });
  expect(taskLimitWrite(held, "monthlyBudgetUsd", "65")).toEqual({
    kind: "task-limits",
    limits: { monthlyBudgetUsd: 65 },
  });
  expect(taskLimitWrite(held, "minutes", "060")).toBeNull();
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | names.listedByHq?.(projectId) === false → names.listedByHq?.(projectId) !== true
it("TI3: Activity uses HQ's Mate names, signs what HQ did as nobody's and names a project HQ no longer lists as removed, only once HQ has said its list", () => {
  const { initial, props } = productNameActivity;
  const lines = feedLines(activityFeed(props.pages, props.names));
  const beforeHq = feedLines(activityFeed(initial.pages, initial.names));

  const cases = [
    {
      behavior: "A Mate's act names it from HQ even while Zerops uses a prefix",
      actual: lines.find(({ key }) => key === "wren-opened")?.who,
      expected: "Wren",
    },
    {
      behavior: "What HQ did by itself is nobody's, never signed as a Mate",
      actual: lines
        .filter(({ key }) => key === "key-refused")
        .map(({ face, who, what }) => [face.kind, who, what]),
      expected: [["automatic", "Automatic", "A project's key stopped working"]],
    },
    {
      behavior: "The refused key refers to a project HQ no longer lists",
      actual: lines.find(({ key }) => key === "key-refused")?.subject,
      expected: { kind: "removed" },
    },
    {
      behavior: "The same reference stays unknown until HQ's placement answer arrives",
      actual: beforeHq.find(({ key }) => key === "key-refused")?.subject,
      expected: { kind: "unknown", target: "project" },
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
  { command: "commandPalette.toggle", shortcut: { ...mod, key: "k" }, whenAst: outsideTerminal },
  { command: "composer.stash", shortcut: { ...mod, key: "s" }, whenAst: outsideTerminal },
  { command: "editor.openFavorite", shortcut: { ...mod, key: "o" } },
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
  const entry = (id: string, action: string, label: string, endedAt: string | null = null) => ({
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
    endedAt,
  });
  const entries = [
    entry("short", "diagnostic_session", "journal", "2026-12-19T08:00:20.000Z"),
    entry("restart", "mate_command_run", "restart"),
    entry("long", "diagnostic_session", "conversations,files,state", "2026-12-19T09:27:00.000Z"),
  ];
  const lines = feedLines(
    activityFeed(
      [{ before: null, read: { state: "known", stale: false, page: { entries, next: null } } }],
      {
        ...productNameActivity.props.names,
        mate: (id) => (id === "mate-wren" ? "Wren" : undefined),
      },
    ),
  );
  expect(lines.map(({ who, what, subject }) => ({ who, what, subject: subject ?? null }))).toEqual([
    {
      who: "A Zerops operator",
      what: "held a diagnostic session on Wren",
      subject: { kind: "named", name: "under a minute, to read the service log" },
    },
    { who: "A Zerops operator", what: "restarted Wren", subject: null },
    {
      who: "A Zerops operator",
      what: "held a diagnostic session on Wren",
      subject: {
        kind: "named",
        name: "1 h 27 min, to read conversations, files and the Mate's state",
      },
    },
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts |       return "switched the default branch Mate's main follows"; →       return entry.action.replaceAll("_", " ");
it("TI-MAIN-SWITCH: GitHub's switch of a repository's default branch is told once in Activity, by GitHub, naming the repository and its old and new branch; breaks: the switch reads as HQ's raw action name", () => {
  const [line] = feedLines(
    activityFeed(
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
                  endedAt: null,
                },
              ],
            },
          },
        },
      ],
      {
        person: () => undefined,
        picture: () => undefined,
        mate: () => undefined,
        mateLook: () => undefined,
        project: () => undefined,
        application: () => undefined,
        listedByHq: null,
      },
    ),
  );
  expect([line?.who, line?.what, line?.subject]).toEqual([
    "GitHub",
    "switched the default branch Mate's main follows",
    { kind: "named", name: "app: main → trunk" },
  ]);
});

// witness: apps/web/src/components/settings/activitySettings.logic.ts | const ONE_TIME_MS = 60_000; → const ONE_TIME_MS = 600_000;
it("TI-MANY-MATES: One command an operator runs on many Mates at one time is one Activity entry saying how many Mates, which opens to each Mate's own line, while the same command minutes later stands alone; breaks: a restart of twenty Mates fills the day with twenty rows, or acts minutes apart fold into one", () => {
  const restart = (id: string, mate: string, at: string) => ({
    id,
    at,
    action: "mate_command_run",
    outcome: "ok" as const,
    actor: { kind: "operator" as const },
    appId: null,
    repo: null,
    number: null,
    subjectId: mate,
    subjectLabel: "restart",
    sha: null,
    endedAt: null,
  });
  const entries = [
    restart("later", "mate-d", "2026-12-19T08:05:00.000Z"),
    restart("a", "mate-a", "2026-12-19T08:00:20.000Z"),
    restart("b", "mate-b", "2026-12-19T08:00:10.000Z"),
    restart("c", "mate-c", "2026-12-19T08:00:00.000Z"),
  ];
  const feed = activityFeed(
    [{ before: null, read: { state: "known", stale: false, page: { entries, next: null } } }],
    { ...productNameActivity.props.names, mate: (id) => id.replace("mate-", "Mate ") },
  );
  expect(
    feed.days.flatMap(({ items }) =>
      items.map((item) =>
        item.kind === "one"
          ? { who: item.line.who, what: item.line.what }
          : { who: item.who, what: item.what, each: item.lines.map(({ what }) => what) },
      ),
    ),
  ).toEqual([
    { who: "A Zerops operator", what: "restarted Mate d" },
    {
      who: "A Zerops operator",
      what: "restarted 3 Mates",
      each: ["restarted Mate a", "restarted Mate b", "restarted Mate c"],
    },
  ]);
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | if (hidden.length === 0) return null; → return null;
it("TI-HIDDEN-ADMIN: A person with a hidden project who is about to become an Admin has the project named before the save, and an Admin's page says only another role limits them; breaks: an owner hides a project from an Admin, or promotes someone without knowing that a project stays hidden", () => {
  const projects = [
    { projectId: "stage", label: "Brook · stage" },
    { projectId: "prod", label: "Brook · production" },
  ];
  const line = (from: "BASIC_USER" | "ADMIN", to: "ADMIN" | "READ_ONLY", held: object) =>
    hiddenAsAdminLine({ from, to, held: { ...held }, projects });

  expect(line("BASIC_USER", "ADMIN", { stage: "NO_ACCESS", prod: "READ_ONLY" })).toContain(
    "Brook · stage stays hidden",
  );
  expect(line("BASIC_USER", "ADMIN", { stage: "NO_ACCESS", prod: "NO_ACCESS" })).toContain(
    "2 projects stay hidden",
  );
  expect(line("BASIC_USER", "ADMIN", { prod: "READ_ONLY" })).toBeNull();
  expect(line("BASIC_USER", "READ_ONLY", { stage: "NO_ACCESS" })).toBeNull();
  expect(line("ADMIN", "ADMIN", { stage: "NO_ACCESS" })).toBeNull();

  const intro = (roleCode: "ADMIN" | "BASIC_USER", viewerGives: boolean) =>
    projectAccessIntro({ roleCode, createsProjects: false, viewerGives });
  expect(intro("ADMIN", true)).toContain("make them a Guest or Developer");
  expect(intro("ADMIN", false)).toBe("Their role opens every project.");
  expect(intro("BASIC_USER", true)).toContain("Set a different level");
});

// witness: apps/web/src/components/settings/teamMember.logic.ts | Can manage users below Admin.", → Can manage users below Admin. No access to billing.",
it("TI-ADMINBILLING: An admin given finances is not told they have none; breaks: the role denies what the switch under it gives", () => {
  const membership = {
    roleCode: "ADMIN",
    canCreateProjects: true,
    canViewFinances: true,
    canEditFinances: false,
  } as const;
  const { roles, flags } = advancedChoices("OWNER", membership, true, membership);

  expect(flags.find(({ flag }) => flag === "canViewFinances")?.checked).toBe(true);
  expect(roles.find(({ active }) => active)?.description).toBe(
    "Full control over all projects. Can manage users below Admin.",
  );
});

// witness: packages/client-runtime/src/zerops/teamRoles.ts | ...withRole(by.editorRole, by.current, preset.roleCode), → ...preset,
it("TI-CARDKEEPS: A role card an admin presses keeps the finances only an owner sets, and one an owner presses gives exactly the role's own; breaks: an admin's change of role is refused, or takes finances away unseen", () => {
  const held = {
    roleCode: "NO_ACCESS",
    canCreateProjects: true,
    canViewFinances: true,
    canEditFinances: true,
  } as const;
  const pressed = (editorRole: string, card: string) =>
    roleCards(editorRole, held, true, held).find((one) => one.card === card);

  expect(pressed("ADMIN", "guest")?.membership).toEqual({ ...held, canCreateProjects: false });
  expect(pressed("ADMIN", "developer")).toMatchObject({ membership: held, selected: true });
  expect(advancedChoices("ADMIN", held, true, held).custom).toBeNull();
  expect(pressed("OWNER", "guest")?.membership).toEqual(presetMembership("guest"));
  expect(advancedChoices("OWNER", held, true, held).custom).not.toBeNull();
});
