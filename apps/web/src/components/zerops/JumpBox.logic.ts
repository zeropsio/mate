/**
 * The jump box's reading of the left menu: what a query finds, in which
 * groups, and what writing to a Mate from here does.
 *
 * The menu publishes what it holds (`sidebarJump.ts`) — its Mates, projects
 * and stops, in its own order and its own scope — so the box finds
 * what the menu shows and nothing the menu hides; the open changes of those projects, Drafts among
 * them, come from HQ's own list of them (`jumpChangesOf`). A Mate is found by its name, its
 * project's, and what the menu already says of it (the task it is on and its last words): found so,
 * its row quotes the words that say why (`mateFoundLine`), under everything found by name.
 *
 * Beyond the menu, the box finds the app's own pages by name (`JumpPage`): the overview, Git,
 * Usage, each settings section and each setting in one, from the settings' own search
 * (`jumpPages.ts`).
 *
 * Before anything is typed it lists what a person goes back to: five Mates, the last opened first
 * (`jumpFirstMates`), never the one whose conversation is open, and the few things that have no
 * button where the person is (`JumpAction`). The rest is found by typing, from the start of a word.
 *
 * Writing to a Mate has one way in: "Write to another Mate", which types the `@` a person may type
 * too. It lists the Mates by name, the free ones first, and once one is picked, what is typed goes
 * to that Mate. A Mate the viewer may not write to (D6) is not offered. When the
 * Mate reads it and what Enter does are `jumpWritePlan`'s — one line a person
 * reads before sending, and the action that line promises: picking a Mate never sends.
 *
 * Pure: no React, no clock, no store.
 */
import type { MateMarkState, MateShapeId, MateTintId } from "@t3tools/shared/brand";
import type { ThreadStatusKind } from "@t3tools/shared/threadStatus";

import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";

import { foldForSearch, wordStartRanges, wordStarts } from "~/lib/wordStart";

import type { SettingsPagePath } from "../settings/settingsRooms";

import type { MateFaceAsk, MateFaceView } from "./mateFaceLine.logic";
import type { MateDecision } from "~/zerops/mateDecision.logic";
import type { ChipDot } from "./SidebarProductionChip.logic";

/** Where a Mate's conversation stands, for writing to it. */
export interface JumpConversation {
  readonly threadId: string;
  /** The one resolver's kind for it (R5). */
  readonly kind: ThreadStatusKind;
}

/** A Mate as its row in the menu shows it. */
export interface JumpMate {
  /** Its Zerops project: the row's key in the menu. */
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  /** The shape its person picked, else its tint's own (`MATE_SHAPE_OF_TINT`). */
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  readonly free: boolean;
  /** Its project's name; nothing for a Mate no project groups. */
  readonly projectName: string | undefined;
  /** The row's second line: the step it is on, or the task. */
  readonly subject: string | undefined;
  /** Its last words, as the row quotes them. */
  readonly snippet: string | undefined;
  readonly environmentId: string | undefined;
  /** Its container is connected, so what it is doing is known. */
  readonly connected: boolean;
  /** Its conversation, where it is connected and has one. */
  readonly conversation: JumpConversation | undefined;
  readonly owner: { readonly called: string; readonly isViewer: boolean } | undefined;
  /** When the usage limit pausing it resets; absent while it is not paused. */
  readonly pausedUntil: string | undefined;
  readonly usageLimited?: boolean | undefined;
  /**
   * What its face was asked of its owner (`useMateFaceViews`) but what it does: the box asks again
   * with what it does now. Absent, its face stands as drawn.
   */
  readonly faceAsk?: Omit<MateFaceAsk, "activity"> | undefined;
}

export interface JumpProject {
  readonly groupId: string;
  readonly name: string;
  /** How many of its Mates the menu shows. */
  readonly mates: number;
}

export interface JumpChange {
  /** `#number`. */
  readonly key: string;
  readonly groupId: string;
  readonly number: number;
  readonly projectName: string | undefined;
  /** Its title and number: found by either. */
  readonly label: string;
  /** Its own title, where its work goes by another: found by it too, and its row then quotes it. */
  readonly ownTitle: string | undefined;
  /** Its Mate's name; none once that Mate is gone. */
  readonly whose: string | undefined;
}

export interface JumpStop {
  /** The stop's own Zerops project. */
  readonly projectId: string;
  readonly groupId: string;
  /** Its title under its project (`environmentTitle`): `Production`, `Stage`, `Client demo`. */
  readonly title: string;
  /** The project it belongs to: found by it too. */
  readonly projectName: string;
  /** What it runs; empty where nothing does, or while `unread`. */
  readonly line: string;
  /** Nobody read it yet: the box reads it once it lists it (`jumpReads`). */
  readonly unread: boolean;
  /** The dot its chip's menu wears for it: production's, or the stage's own. */
  readonly dot: ChipDot;
  /** Where it stands, in words: the dot's accessible name. */
  readonly word: string;
}

/** A page of the app's own, found by its name: the overview, a settings section, one setting. */
export interface JumpPage {
  /** Unique among pages: `overview`, `section:/settings/team`, `setting:word-wrap`. */
  readonly key: string;
  readonly title: string;
  /** Where it lives, its row's second line: `Settings`, `Settings · Appearance`. */
  readonly where: string | undefined;
  /** The page it opens, whose glyph it wears. */
  readonly to: SettingsPagePath | "/zerops";
  /** The setting its page scrolls to and marks, as the settings' own search does. */
  readonly hash: string | undefined;
}

/** Another organization of the person's: opening it switches the app to it. */
export interface JumpOrganization {
  readonly membershipId: string;
  readonly name: string;
  readonly picture: string | null;
  /** The key that opens it from anywhere (`organizationKey`). */
  readonly shortcut: string | null;
}

/** Everything the menu holds, in its own order. */
export interface SidebarMenuIndex {
  readonly mates: ReadonlyArray<JumpMate>;
  readonly projects: ReadonlyArray<JumpProject>;
  readonly stops: ReadonlyArray<JumpStop>;
}

/** What the box finds: the menu, and the open changes of its projects. */
export interface SidebarJumpIndex extends SidebarMenuIndex {
  readonly changes: ReadonlyArray<JumpChange>;
}

export const EMPTY_JUMP_INDEX: SidebarJumpIndex = {
  mates: [],
  projects: [],
  changes: [],
  stops: [],
};

/**
 * The open changes and Drafts of the menu's projects, the newest first under each: every one of a
 * Mate the menu shows, whoever it waits on, and those whose Mate is gone. A Mate the menu's scope
 * hides keeps its changes hidden with it.
 */
export function jumpChangesOf(
  menu: SidebarMenuIndex,
  byApp: Readonly<
    Record<
      string,
      ReadonlyArray<{
        readonly number: number;
        readonly title: string;
        readonly ownTitle?: string | undefined;
        readonly mateProjectId?: string | null;
        readonly mateGone?: boolean;
      }>
    >
  >,
): ReadonlyArray<JumpChange> {
  const mates = new Map(menu.mates.map((mate) => [mate.projectId, mate.name]));
  return menu.projects.flatMap(({ groupId, name }) =>
    (byApp[groupId] ?? [])
      .filter(
        ({ mateProjectId, mateGone }) =>
          mateProjectId == null || mateGone === true || mates.has(mateProjectId),
      )
      .toSorted((a, b) => b.number - a.number)
      .map((change) => {
        const key = `#${String(change.number)}`;
        const title = change.title.trim();
        return {
          key,
          groupId,
          number: change.number,
          projectName: name,
          label: title === "" ? key : `${title} ${key}`,
          ownTitle: change.ownTitle,
          whose: change.mateProjectId == null ? undefined : mates.get(change.mateProjectId),
        };
      }),
  );
}

/** What the menu's row of a Mate says of its conversation (`agentActivity.ts`). */
export type JumpActivity = Pick<
  ZeropsAgentActivity,
  | "threadId"
  | "kind"
  | "face"
  | "subject"
  | "snippet"
  | "pausedUntil"
  | "usageLimited"
  | "remembered"
>;

/**
 * A Mate as the box lists it, from what its row knows: the face its row wears (`useMateFaceViews`),
 * and what it is on only while a word of now says it — HQ's live word, or its connected
 * container's — the row's own rule, so the two never say two things. Its conversation is offered
 * to write to only through its connected container.
 */
export function jumpMateOf(input: {
  readonly projectId: string;
  readonly name: string;
  readonly tint: MateTintId;
  readonly shape: MateShapeId;
  readonly face: MateMarkState;
  readonly free: boolean;
  readonly projectName: string | undefined;
  readonly environmentId: string | undefined;
  readonly owner: JumpMate["owner"];
  readonly connected: boolean;
  readonly activity: JumpActivity | undefined;
  readonly faceAsk?: JumpMate["faceAsk"];
}): JumpMate {
  const live = input.activity?.remembered === true ? undefined : input.activity;
  return {
    projectId: input.projectId,
    name: input.name,
    tint: input.tint,
    shape: input.shape,
    face: input.face,
    free: input.free,
    projectName: input.projectName,
    subject: live?.subject,
    snippet: live?.snippet,
    environmentId: input.environmentId,
    connected: input.connected,
    conversation:
      live === undefined || !input.connected
        ? undefined
        : { threadId: live.threadId, kind: live.kind },
    owner: input.owner,
    pausedUntil: live?.pausedUntil,
    usageLimited: live?.usageLimited,
    ...(input.faceAsk === undefined ? {} : { faceAsk: input.faceAsk }),
  };
}

/** An index of Mates alone, for a box that only asks which one. */
export const jumpIndexOfMates = (
  mates: ReadonlyArray<Parameters<typeof jumpMateOf>[0]>,
): SidebarJumpIndex => ({ ...EMPTY_JUMP_INDEX, mates: mates.map(jumpMateOf) });

/**
 * The index with every Mate's conversation read afresh. The menu publishes
 * what it drew; a phone's menu is put away while the box is open, and what a
 * Mate is doing moves on without it.
 */
export function withLiveMates(
  index: SidebarMenuIndex,
  activityOf: (mate: JumpMate) => ZeropsAgentActivity | undefined,
  faceOf: (ask: MateFaceAsk) => MateFaceView,
): SidebarMenuIndex {
  return {
    ...index,
    mates: index.mates.map((mate) => {
      const activity = activityOf(mate);
      const reading = mate.faceAsk && faceOf({ ...mate.faceAsk, activity });
      return jumpMateOf({
        ...mate,
        activity,
        face: reading?.view.face ?? mate.face,
        free: reading?.free ?? mate.free,
      });
    }),
  };
}

type JumpQuery =
  | { readonly mode: "find"; readonly text: string }
  | { readonly mode: "write"; readonly name: string };

/** `@` writes to a Mate; anything else finds. */
export function readJumpQuery(value: string): JumpQuery {
  if (value.startsWith("@")) return { mode: "write", name: value.slice(1).trim() };
  return { mode: "find", text: value.trim() };
}

export type JumpItem =
  | { readonly kind: "mate"; readonly value: string; readonly mate: JumpMate }
  /** Picks the Mate to write to. */
  | { readonly kind: "write"; readonly value: string; readonly mate: JumpMate }
  /** Starts writing: to the only other Mate, or to whichever is picked after `@`. */
  | {
      readonly kind: "write-to";
      readonly value: string;
      readonly title: string;
      readonly mate: JumpMate | undefined;
    }
  | { readonly kind: "project"; readonly value: string; readonly project: JumpProject }
  | {
      readonly kind: "organization";
      readonly value: string;
      readonly organization: JumpOrganization;
    }
  | { readonly kind: "change"; readonly value: string; readonly change: JumpChange }
  | { readonly kind: "stop"; readonly value: string; readonly stop: JumpStop }
  | { readonly kind: "page"; readonly value: string; readonly page: JumpPage }
  /** A design of the open conversation's Mate, a screen or a component of one: opens it there. */
  | { readonly kind: "design"; readonly value: string; readonly design: JumpDesign }
  /** Starting a project: the projects' last item, as it is the menu's last row (D11). */
  | { readonly kind: "new-project"; readonly value: "new-project" }
  | { readonly kind: "action"; readonly value: string; readonly action: JumpAction };

/** A design, screen or component the box finds in the open conversation's Mate's designs. */
export interface JumpDesign {
  readonly key: string;
  readonly kind: "design" | "screen" | "component";
  /** The design's folder: `app/design/checkout`. */
  readonly design: string;
  readonly designName: string;
  /** Its file in the design; null for the whole design. */
  readonly file: string | null;
  readonly name: string;
}

export interface JumpGroup {
  readonly id: string;
  readonly label: string;
  /** The words to mark in each item: what was typed. */
  readonly match: string;
  readonly items: ReadonlyArray<JumpItem>;
}

/** How many of each a group lists: one kind of thing never pushes the rest out of sight. */
const JUMP_LIMITS = {
  /** Before anything is typed: with the actions under them, the box never scrolls. */
  firstMates: 5,
  mates: 5,
  projects: 4,
  organizations: 5,
  changes: 4,
  stops: 4,
  pages: 5,
  designs: 4,
} as const;

/** The ones whose name starts with the query first, the menu's order kept otherwise. */
function startsFirst<T>(items: ReadonlyArray<T>, nameOf: (item: T) => string, query: string) {
  const q = foldForSearch(query);
  return [
    ...items.filter((item) => foldForSearch(nameOf(item)).startsWith(q)),
    ...items.filter((item) => !foldForSearch(nameOf(item)).startsWith(q)),
  ];
}

/** Free to start on something now: not at work, not paused, not waiting on anybody. */
function isFreeMate(mate: Pick<JumpMate, "free">): boolean {
  return mate.free === true;
}

const group = (
  id: string,
  label: string,
  match: string,
  items: ReadonlyArray<JumpItem>,
): ReadonlyArray<JumpGroup> => (items.length === 0 ? [] : [{ id, label, match, items }]);

const mateItem = (mate: JumpMate): JumpItem => ({
  kind: "mate",
  value: `mate:${mate.projectId}`,
  mate,
});
const writeItem = (mate: JumpMate): JumpItem => ({
  kind: "write",
  value: `write:${mate.projectId}`,
  mate,
});
const projectItem = (project: JumpProject): JumpItem => ({
  kind: "project",
  value: `project:${project.groupId}`,
  project,
});

/** Where the person is and what they may do from there. */
export interface JumpFrom {
  /** The Mates the viewer may not write to (D6): writing never offers them. */
  readonly readOnly: ReadonlySet<string>;
  /** The viewer's role creates projects (`roleOffers`). */
  readonly newProject: boolean;
  /** The app's own pages for what was typed (`findJumpPages`). */
  readonly findPages: (text: string) => ReadonlyArray<JumpPage>;
  /** The open conversation's Mate's designs, screens and components for what was typed. */
  readonly findDesigns?: (text: string) => ReadonlyArray<JumpDesign>;
  /** The person's other organizations: only typing finds one. */
  readonly organizations: ReadonlyArray<JumpOrganization>;
  readonly actions: ReadonlyArray<JumpAction>;
  /** The Mate whose conversation is open, by project: nobody goes to where they are. */
  readonly here: string | undefined;
  /** The empty box's Mates in the order it opened with, so nothing that arrives moves a row. */
  readonly first: ReadonlyArray<string>;
}

export const JUMP_FROM_NOWHERE: JumpFrom = {
  readOnly: new Set(),
  newProject: false,
  findPages: () => [],
  organizations: [],
  actions: [],
  here: undefined,
  first: [],
};

/**
 * The Mates by project, the last opened on this device first (`opened`, by project); the never
 * opened after them in the menu's order. The box takes it once as it opens.
 */
export function jumpFirstMates(
  mates: ReadonlyArray<JumpMate>,
  opened: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const at = (mate: JumpMate) => {
    const place = opened.indexOf(mate.projectId);
    return place === -1 ? opened.length : place;
  };
  return mates.toSorted((a, b) => at(a) - at(b)).map((mate) => mate.projectId);
}

/** What a place is found by: its name with its project's, as its row says it, and what it runs. */
function stopFoundBy(stop: JumpStop, text: string): boolean {
  return (
    wordStarts(`${stop.projectName} · ${stop.title}`, text) ||
    wordStarts(`${stop.projectName} ${stop.title} ${stop.line}`, text)
  );
}

/**
 * The projects whose places the box reads: those it lists a place of; every one's once the words
 * could be a version (three characters with a digit), which only what a place runs answers.
 */
export function jumpReads(
  index: SidebarMenuIndex,
  value: string,
  items: ReadonlyArray<JumpItem>,
): ReadonlyArray<string> {
  const query = readJumpQuery(value);
  if (query.mode === "find" && query.text.length >= 3 && /\d/.test(query.text))
    return [...new Set(index.stops.map(({ groupId }) => groupId))];
  return items.flatMap((item) => (item.kind === "stop" ? [item.stop.groupId] : []));
}

/** What the box does, rather than finds. */
export type JumpActionId =
  | "find-file"
  | "search-code"
  | "tools"
  | "persona"
  | "design"
  | "connect-app";

export interface JumpAction {
  readonly id: JumpActionId;
  readonly title: string;
  /** The keybinding whose keys its row shows, where it has one. */
  readonly shortcutCommand:
    | "filePicker.toggle"
    | "projectSearch.toggle"
    | "rightPanel.design"
    | undefined;
  /** Listed before anything is typed; without it only its words find it. */
  readonly listed: boolean;
  /** What it is found by besides its title. */
  readonly words: ReadonlyArray<string>;
}

/** The Mate whose conversation is open, and what of it the viewer's reach draws. */
export interface JumpActionsMate {
  readonly name: string;
  readonly files: boolean;
  readonly tools: boolean;
  /** Its persona panel draws; absent for the Chief. */
  readonly persona: boolean;
  /** Its designs: the Design tab draws for them. */
  readonly design: boolean;
}

/**
 * What the box offers to do in the open conversation, as far as the viewer's reach draws it. The
 * code's finders have no button there, so the empty box lists them; the tools and the persona have
 * theirs, so only typing finds them.
 */
export function jumpActions(mate: JumpActionsMate | undefined): ReadonlyArray<JumpAction> {
  if (mate === undefined) return [];
  return [
    ...(mate.files
      ? [
          {
            id: "find-file" as const,
            title: `Find a file in ${mate.name}'s code`,
            shortcutCommand: "filePicker.toggle" as const,
            listed: true,
            words: ["go to file", "open file", "quick open"],
          },
          {
            id: "search-code" as const,
            title: `Search ${mate.name}'s code`,
            shortcutCommand: "projectSearch.toggle" as const,
            listed: true,
            words: ["search the code", "search code", "find in files", "grep", "text search"],
          },
        ]
      : []),
    ...(mate.tools
      ? [
          {
            id: "tools" as const,
            title: `${mate.name}'s tools`,
            shortcutCommand: undefined,
            listed: false,
            words: ["tools", "mcp", "servers", "integrations"],
          },
        ]
      : []),
    ...(mate.persona
      ? [
          {
            id: "persona" as const,
            title: `${mate.name}'s persona`,
            shortcutCommand: undefined,
            listed: false,
            words: ["persona", "personality", "voice", "style", "how it talks"],
          },
        ]
      : []),
    ...(mate.design
      ? [
          {
            id: "design" as const,
            title: `${mate.name}'s designs`,
            shortcutCommand: "rightPanel.design" as const,
            listed: false,
            words: ["design", "canvas", "screens", "mockup", "draw", "figma", "prototype"],
          },
        ]
      : []),
  ];
}

/** "Use Mate in another app", wherever the person is, once HQ says their connected apps. */
export const CONNECT_APP_ACTION: JumpAction = {
  id: "connect-app",
  title: "Use Mate in another app",
  shortcutCommand: undefined,
  listed: false,
  words: ["mcp", "chatgpt", "claude", "grok", "connector"],
};

const actionItem = (action: JumpAction): JumpItem => ({
  kind: "action",
  value: `action:${action.id}`,
  action,
});

/** What the new-project item is found by, and says. */
export const NEW_PROJECT_LABEL = "New project";
const NEW_PROJECT_ITEM: JumpItem = { kind: "new-project", value: "new-project" };

/** What writing to a Mate is found by. */
const WRITE_WORDS = [
  "write to another mate",
  "write to a mate",
  "message a mate",
  "ask a mate",
  "tell a mate",
  "send a message",
];

/**
 * The action that starts writing to a Mate the person is not with: the only one by its name, one of
 * several picked after `@`. Nothing where there is none.
 */
function writeToAnother(
  others: ReadonlyArray<JumpMate>,
  here: string | undefined,
): ReadonlyArray<JumpItem> {
  const [only] = others;
  if (only === undefined) return [];
  if (others.length === 1)
    return [{ kind: "write-to", value: "write-to", title: `Write to ${only.name}`, mate: only }];
  const title = here === undefined ? "Write to a Mate" : "Write to another Mate";
  return [{ kind: "write-to", value: "write-to", title, mate: undefined }];
}

/** Its name or its project's says why it was found. */
const mateNamed = (mate: Pick<JumpMate, "name" | "projectName">, text: string) =>
  wordStarts(`${mate.projectName ?? ""} ${mate.name}`, text);

/** These Mates by the start of their name or their project's, the ones free now first. */
function whichMateGroups(mates: ReadonlyArray<JumpMate>, name: string): ReadonlyArray<JumpGroup> {
  const named = startsFirst(
    mates.filter((mate) => mateNamed(mate, name)),
    (mate) => mate.name,
    name,
  );
  return [
    ...group("free", "Free now", name, named.filter(isFreeMate).map(writeItem)),
    ...group("busy", "Busy", name, named.filter((mate) => !isFreeMate(mate)).map(writeItem)),
  ];
}

/**
 * The Mates files shared to the app can go to. One whose conversation is not read yet is among them:
 * it opens, and the files wait for it there.
 */
export function jumpSharingGroups(
  index: SidebarJumpIndex,
  value: string,
  readOnly: ReadonlySet<string>,
): ReadonlyArray<JumpGroup> {
  return whichMateGroups(
    index.mates.filter((mate) => !readOnly.has(mate.projectId)),
    value.trim(),
  );
}

/** How far before the words that matched a quote begins, at a word's start. */
const QUOTE_LEAD = 24;

/** The words from just before what matched, so the match is in sight on a row that cuts its end. */
function quoteAt(words: string, text: string): string {
  const line = words.replace(/\s+/gu, " ").trim();
  const at = wordStartRanges(line, text)[0]?.start ?? -1;
  if (at <= QUOTE_LEAD) return line;
  const from = line.indexOf(" ", at - QUOTE_LEAD);
  return `…${line.slice(from === -1 || from >= at ? at : from + 1)}`;
}

/**
 * A Mate's second line for what was typed: its project and what it is on; found only by what it is
 * on or last said, those words from just before the match, so the row says why it is there.
 */
export function mateFoundLine(
  mate: Pick<JumpMate, "name" | "projectName" | "subject" | "snippet">,
  text: string,
): string {
  if (text !== "" && !mateNamed(mate, text)) {
    const why = [mate.subject, mate.snippet].find(
      (words) => words !== undefined && wordStarts(words, text),
    );
    if (why !== undefined) return quoteAt(why, text);
  }
  return [mate.projectName, mate.subject].filter((part) => part !== undefined).join(" · ");
}

/** A change's second line: its own title where only that was found, else whose it is and where. */
export function changeFoundLine(
  change: Pick<JumpChange, "label" | "ownTitle" | "whose" | "projectName">,
  text: string,
): string {
  if (
    text !== "" &&
    change.ownTitle !== undefined &&
    !wordStarts(change.label, text) &&
    wordStarts(change.ownTitle, text)
  )
    return quoteAt(change.ownTitle, text);
  return [change.whose, change.projectName].filter((part) => part !== undefined).join(" · ");
}

/**
 * What the box lists for what was typed, group by group: what matches by name, what can be done
 * here, the app's pages, and last the Mates that only mention it.
 */
export function jumpGroups(
  index: SidebarJumpIndex,
  value: string,
  from: JumpFrom,
): ReadonlyArray<JumpGroup> {
  const { here, actions } = from;
  const newProjectItems = from.newProject ? [NEW_PROJECT_ITEM] : [];
  // Written to through its conversation, so one not read yet is not offered.
  const writable = index.mates.filter(
    (mate) => !from.readOnly.has(mate.projectId) && mate.conversation !== undefined,
  );
  const others = writable.filter((mate) => mate.projectId !== here);
  const query = readJumpQuery(value);
  if (query.mode === "write") {
    return whichMateGroups(query.name === "" ? others : writable, query.name);
  }
  const text = query.text;
  const writeTo = writeToAnother(others, here);
  if (text.length === 0) {
    const place = (mate: JumpMate) => {
      const at = from.first.indexOf(mate.projectId);
      return at === -1 ? from.first.length : at;
    };
    const mates = index.mates
      .filter((mate) => mate.projectId !== here)
      .toSorted((a, b) => place(a) - place(b))
      .slice(0, JUMP_LIMITS.firstMates);
    return [
      ...group("mates", "Mates", "", mates.map(mateItem)),
      ...group("actions", "Actions", "", [
        ...writeTo,
        ...actions.filter((action) => action.listed).map(actionItem),
      ]),
    ];
  }
  const named = startsFirst(
    index.mates.filter((mate) => mateNamed(mate, text)),
    (mate) => mate.name,
    text,
  ).slice(0, JUMP_LIMITS.mates);
  const mentions = index.mates
    .filter(
      (mate) =>
        !mateNamed(mate, text) &&
        [mate.subject, mate.snippet].some(
          (words) => words !== undefined && wordStarts(words, text),
        ),
    )
    .slice(0, JUMP_LIMITS.mates);
  const projects = index.projects
    .filter((project) => wordStarts(project.name, text))
    .slice(0, JUMP_LIMITS.projects);
  const organizations = startsFirst(
    from.organizations.filter(({ name }) => wordStarts(name, text)),
    ({ name }) => name,
    text,
  ).slice(0, JUMP_LIMITS.organizations);
  // The number typed whole is that change, however many newer ones start with it.
  const numbered = (change: JumpChange) => change.key === text || String(change.number) === text;
  const foundChanges = index.changes.filter(
    (change) =>
      wordStarts(change.label, text) ||
      (change.ownTitle !== undefined && wordStarts(change.ownTitle, text)),
  );
  const changes = [
    ...foundChanges.filter(numbered),
    ...foundChanges.filter((change) => !numbered(change)),
  ].slice(0, JUMP_LIMITS.changes);
  const stops = index.stops.filter((stop) => stopFoundBy(stop, text)).slice(0, JUMP_LIMITS.stops);
  const pages = startsFirst(from.findPages(text), (page) => page.title, text).slice(
    0,
    JUMP_LIMITS.pages,
  );
  const designs = (from.findDesigns?.(text) ?? []).slice(0, JUMP_LIMITS.designs);
  return [
    ...group("mates", "Mates", text, named.map(mateItem)),
    ...group("projects", "Projects", text, [
      ...projects.map(projectItem),
      ...(wordStarts(NEW_PROJECT_LABEL, text) ? newProjectItems : []),
    ]),
    ...group(
      "organizations",
      "Organizations",
      text,
      organizations.map((organization) => ({
        kind: "organization" as const,
        value: `organization:${organization.membershipId}`,
        organization,
      })),
    ),
    ...group(
      "changes",
      "Changes",
      text,
      changes.map((change) => ({
        kind: "change" as const,
        value: `change:${change.groupId}:${change.key}`,
        change,
      })),
    ),
    ...group(
      "designs",
      "Designs",
      text,
      designs.map((design) => ({
        kind: "design" as const,
        value: `design:${design.key}`,
        design,
      })),
    ),
    ...group(
      "stops",
      "Places",
      text,
      stops.map((stop) => ({ kind: "stop" as const, value: `stop:${stop.projectId}`, stop })),
    ),
    ...group("actions", "Actions", text, [
      ...(WRITE_WORDS.some((words) => wordStarts(words, text)) ? writeTo : []),
      ...actions
        .filter(
          (action) =>
            wordStarts(action.title, text) || action.words.some((w) => wordStarts(w, text)),
        )
        .map(actionItem),
    ]),
    ...group(
      "pages",
      "Pages and settings",
      text,
      pages.map((page) => ({ kind: "page" as const, value: `page:${page.key}`, page })),
    ),
    ...group("mentions", "Mates that mention it", text, mentions.map(mateItem)),
  ];
}

interface HighlightPart {
  readonly text: string;
  readonly match: boolean;
  /** Where the part starts in the text: its key among the others. */
  readonly start: number;
}

/** The text cut where a word starts with the query, every time one does. */
export function highlightParts(text: string, query: string): ReadonlyArray<HighlightPart> {
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const { start, end } of wordStartRanges(text, query.trim())) {
    if (start > cursor)
      parts.push({ text: text.slice(cursor, start), match: false, start: cursor });
    parts.push({ text: text.slice(start, end), match: true, start });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false, start: cursor });
  return parts;
}

/**
 * What Enter does with the words once a Mate is picked:
 * - `send` — a turn in its conversation, which a run already on reads at its
 *   next step;
 * - `answer` — the words answer the one question it asks;
 * - `open-and-send` — its conversation opens and sends them, the way a first
 *   message to a Mate goes;
 * - `open` — its conversation opens, where what it asks is answered;
 * - `wait` — what it waits on is still being read;
 * - `none` — the viewer may not write to it.
 */
export type JumpWriteAction = "send" | "answer" | "open-and-send" | "open" | "wait" | "none";

interface JumpWritePlan {
  readonly hint: string;
  readonly action: JumpWriteAction;
}

/**
 * Who reads what is written to a Mate, when, and what Enter does with it —
 * one line in one voice: `Nova reads it now`, `Nova is working — it reads
 * this at its next step`, `Nova is waiting for your answer — this answers
 * it`.
 *
 * The box offers no Mate somebody else signed in (D6); one found to be theirs
 * after it was picked says so, and Enter does nothing, as its conversation
 * shows no composer.
 */
export function jumpWritePlan(input: {
  readonly name: string;
  readonly owner: JumpMate["owner"];
  readonly conversation: JumpConversation;
  /** When a usage limit's pause ends, as a sentence says it: "at 2:30 PM", "on Nov 20 1:00 PM". */
  readonly pausedUntilLabel: string | undefined;
  readonly usageLimited?: boolean | undefined;
  /** Whether anybody asked it anything yet; undefined while its conversation is unread. */
  readonly started: boolean | undefined;
  readonly readOnly: boolean;
  /** What it waits on (`mateDecision`). */
  readonly decision: MateDecision | undefined;
}): JumpWritePlan {
  const { name, owner, conversation, decision } = input;
  if (input.readOnly) {
    const colleague = owner !== undefined && !owner.isViewer ? owner.called : undefined;
    return {
      hint:
        colleague === undefined
          ? `Only the person who signed ${name} in writes to it`
          : `${name} is ${colleague}'s Mate — only ${colleague} writes to it`,
      action: "none",
    };
  }
  if (input.started === false) {
    return {
      hint: `${name} reads it now — its conversation opens with it`,
      action: "open-and-send",
    };
  }
  const plan = ((): JumpWritePlan => {
    switch (conversation.kind) {
      case "input":
        if (decision?.kind === "question" && !decision.allowText) {
          return {
            hint: `${name} is waiting for you to pick an answer — Enter opens it`,
            action: "open",
          };
        }
        if (decision?.kind === "questions") {
          return { hint: `${name} is waiting for your answers — Enter opens it`, action: "open" };
        }
        return {
          hint: `${name} is waiting for your answer — this answers it`,
          action: decision?.kind === "question" ? "answer" : "wait",
        };
      case "approval":
        return {
          hint: `${name} is waiting for your approval — it reads this once you decide`,
          action: "send",
        };
      default:
        break;
    }
    if (input.pausedUntilLabel !== undefined || input.usageLimited === true) {
      return {
        hint:
          input.pausedUntilLabel === undefined
            ? `${name} hit a usage limit. Sending tries again.`
            : `${name} hit a usage limit — can continue ${input.pausedUntilLabel}. Sending tries again.`,
        action: "send",
      };
    }
    switch (conversation.kind) {
      case "planReady":
        return { hint: `${name} is waiting on its plan — this answers it`, action: "send" };
      case "working":
      case "connecting":
      case "monitoring":
        return { hint: `${name} is working — it reads this at its next step`, action: "send" };
      default:
        return { hint: `${name} reads it now`, action: "send" };
    }
  })();
  // Its conversation not read yet: what it would do is known, not the notes
  // a turn carries — Enter waits for them.
  return {
    hint: plan.hint,
    action: input.started === undefined && plan.action === "send" ? "wait" : plan.action,
  };
}

/**
 * Whether Enter waits: before the menu named its Mates the list holds the app's own pages only,
 * so its first row is not yet the best match for what was typed. A row the person moved to, or a
 * second Enter on the same words, opens at once.
 */
export const jumpEnterWaits = (at: {
  readonly reading: boolean;
  readonly value: string;
  readonly moved: boolean;
  /** The words an Enter already waits with. */
  readonly held: string | null;
}): boolean => at.reading && !at.moved && at.value.trim().length > 0 && at.held !== at.value;

/** What a key does in the box, where the box answers it rather than its list. */
type JumpKeyAction = "send" | "back-to-list" | "back-to-find" | "choose" | "hold";

export function jumpKey(input: {
  readonly key: string;
  readonly shift: boolean;
  readonly composing: boolean;
  /** The key is still held from the press before. */
  readonly repeat: boolean;
  /** A Mate is picked and the words are for it. */
  readonly targeted: boolean;
  readonly value: string;
}): JumpKeyAction | undefined {
  if (input.composing) return undefined;
  if (input.targeted) {
    // The Enter that picked the Mate, held, never sends its words too.
    if (input.key === "Enter") return input.shift ? undefined : input.repeat ? "hold" : "send";
    if (input.key === "Backspace") return input.value.length === 0 ? "back-to-list" : undefined;
    if (input.key === "Escape") return "back-to-find";
    if (input.key === "Tab") return "hold";
    return undefined;
  }
  if (input.key === "Tab" && !input.shift && input.value.startsWith("@")) return "choose";
  return undefined;
}

/**
 * Whether a key opens the box from the page: `/`, alone, where nothing is
 * being typed into and no menu, dialog or list has the keys.
 */
export function slashOpensJumpBox(input: {
  readonly key: string;
  readonly modified: boolean;
  readonly composing: boolean;
  readonly handled: boolean;
  /** The key went to a field, or to a menu, a dialog or a list. */
  readonly owned: boolean;
}): boolean {
  return input.key === "/" && !input.modified && !input.composing && !input.handled && !input.owned;
}
