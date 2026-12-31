/**
 * Who of a conversation draws in a design now, before anybody names them: its running turn's own
 * writer and every subagent whose work is open, each on the screen it last touched. Pure, over the
 * conversation's row and its items; one derivation for every reader: a canvas at the Mate
 * (`mateDesignHands`) and the Mate's own server, which tells the design's room (`ToldHand`).
 */
import type { ConversationRow, Item } from "@t3tools/contracts";
import {
  COPIES_FOLDER,
  designNamed,
  DESIGNS_FOLDER,
  PROJECT_HOME,
} from "@t3tools/shared/design/format";

import { extractChangedFiles } from "../work-log/activityNormalization.ts";
import { readPlaceOf, writePlaceOf, type ReadPlace } from "./designReadPlace.ts";
import { subagentName } from "./subagentName.ts";

/**
 * The file of the design a call's path names, or `null` for a path outside it. An absolute path
 * is read against the workspace; a relative one is the workspace's already.
 */
export function designScreenOf(written: string, path: string, root: string | null): string | null {
  const changed = asDesignItself(written);
  let inWorkspace: string;
  if (changed.startsWith("/")) {
    const base = root?.replace(/\/+$/u, "") ?? null;
    if (base === null || !changed.startsWith(`${base}/`)) return null;
    inWorkspace = changed.slice(base.length + 1);
  } else inWorkspace = changed.replace(/^\.\//u, "");
  const folder = `${path.replace(/\/+$/u, "")}/`;
  if (!inWorkspace.startsWith(folder)) return null;
  const screen = inWorkspace.slice(folder.length);
  return screen.length === 0 || screen.split("/").includes("..") ? null : screen;
}

/** The project's designs' home, and a conversation's own copies beside them (`COPIES_FOLDER`). */
const CONVERSATION_COPY = new RegExp(
  `(^|/)${PROJECT_HOME}/\\${COPIES_FOLDER}/[^/]+/${DESIGNS_FOLDER}/`,
  "u",
);

/**
 * A path as the design's own: a conversation's copy of a design (`.drawing/<conversation>/design/
 * <name>`) is where that conversation's agent draws the design itself, taken into it as it writes,
 * never another copy of the code.
 */
const asDesignItself = (path: string): string =>
  path.replace(CONVERSATION_COPY, `$1${PROJECT_HOME}/${DESIGNS_FOLDER}/`);

/**
 * The file of the design a path names in another copy of the code, by the design's own
 * `design/<name>` folder; null when it names none, or names the design's own folder (`designScreenOf`).
 */
export function designScreenInCopy(changed: string, path: string): string | null {
  const own = /(?:^|\/)(design\/[^/]+)\/*$/u.exec(path)?.[1];
  if (own === undefined) return null;
  const at = changed.lastIndexOf(`/${own}/`);
  const start = at === -1 ? (changed.startsWith(`${own}/`) ? 0 : -1) : at + 1;
  if (start === -1) return null;
  const screen = changed.slice(start + own.length + 1);
  return screen.length === 0 || screen.split("/").includes("..") ? null : screen;
}

/** The design's own `design/<name>` folder, as any path to it ends. */
const designFolderOf = (path: string) => /(?:^|\/)(design\/[^/]+)\/*$/u.exec(path)?.[1] ?? null;

/** A design's folder name as words, for matching what a task says: `night-market` → night market. */
const folderWords = (folder: string): string =>
  folder
    .replace(/^design\//u, "")
    .replace(/[\s_-]+/gu, " ")
    .trim()
    .toLowerCase();

/** The designs a call names, in the order its paths and screen addresses stand: `design/<name>`. */
export function designFoldersNamed(words: string): ReadonlyArray<string> {
  const named: Array<{ at: number; folder: string }> = [];
  // A path into it (`design/ember/home.html`), or to it alone where a command stands in it
  // (`cd /var/www/app-designs/design/ember && …`, a quoted folder): a name with no dot there,
  // which a file beside the designs (`design/guide.md`) has.
  for (const match of words.matchAll(
    /(?:^|[/\s"'`=])(design\/(?:[\w.-]+(?=\/)|[\w-]+(?=[\s"'`;&|)]|$)))/gu,
  )) {
    named.push({ at: match.index, folder: match[1]! });
  }
  // A look's address names the design as make_media does, by any of its ways (`designNamed`).
  for (const match of words.matchAll(/[?&]design=([^&\s"'`]+)/gu)) {
    const name = designNamed(decodeURIComponent(match[1]!));
    if (name !== null) named.push({ at: match.index, folder: `${DESIGNS_FOLDER}/${name}` });
  }
  return named.toSorted((a, b) => a.at - b.at).map(({ folder }) => folder);
}

/** How many of a writer's own last calls keep it in a design one of them touched. */
const CALLS_KEPT = 8;

/** A shell that writes a file: a redirect, `tee`, a copy, a move, a removal, an edit in place. */
const SHELL_WRITES =
  /(?:^|[\s;&|(])(?:tee|cp|mv|rm|mkdir|touch|perl\s+-\w*i\w*|sed\s+(?:-\S+\s+)*-i\S*)(?=\s)|(?:^|[^<>\d&=-])>{1,2}\s*[^\s&>=]/u;
/** A script that writes a file: Python's `open(…, 'w')`, `write_text`, Node's `writeFile`, a stream's `.write(`. */
const SCRIPT_WRITES =
  /\bopen\([^)]*['"][wa]b?\+?['"]|\.write_text\(|\bwriteFile(?:Sync)?\(|\.write\(/u;
/** A heredoc's body (to its end, or to where the words were cut): words given to a script, no shell. */
const HEREDOC_BODY = /(<<-?\s*['"]?(\w+)['"]?[^\n]*)\n[\s\S]*?(?:\n\2(?=\n|$)|$)/gu;

/**
 * A call that writes in a design it names: a file change, or a command whose own words show a
 * write (`SHELL_WRITES` outside its heredocs, `SCRIPT_WRITES` in its script). Where the words
 * cannot tell, it reads: what it drew, the design's own record says (`RunSummary.drew`).
 */
const writesDesign = (item: Extract<Item, { kind: "call" }>): boolean => {
  if (item.step === "edit") return true;
  if (item.step !== "command") return false;
  const words = callWords(item);
  return SHELL_WRITES.test(words.replace(HEREDOC_BODY, "$1")) || SCRIPT_WRITES.test(words);
};

/**
 * A subagent's name on this design's canvas: a task that only says "Draw <design> <page>" is
 * named by its page ("Home"), the design being the canvas's own.
 */
export function handNameIn(name: string, path: string): string {
  const folder = designFolderOf(path);
  if (folder === null) return name;
  const design = folderWords(folder)
    .split(" ")
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"))
    .join("[\\s_-]+");
  const page = new RegExp(`^draw\\s+(?:the\\s+)?${design}\\s+(?:page\\s+)?(.+)$`, "iu").exec(
    name.trim(),
  )?.[1];
  return page === undefined ? name : page.charAt(0).toUpperCase() + page.slice(1);
}

const SCREEN_ADDRESS = "/api/mate/design/screen";

/**
 * The design's files a call's own words name, in the order they stand: paths under the design's
 * folder in its command, its patch or its input (a shell write shows no file), and a look at a
 * screen's address. A path in words is no proof of a write; it says where the writer works, which
 * is what a hand shows. A path whose folders before `design/<name>` are not the design's own (an
 * absolute one elsewhere, a crewmate's copy) names the same design in another copy.
 */
export function designScreensNamed(
  words: string,
  path: string,
  root: string | null,
): ReadonlyArray<{ readonly screen: string; readonly look: boolean; readonly own: boolean }> {
  const folder = designFolderOf(path);
  if (folder === null) return [];
  const whole = `${root?.replace(/\/+$/u, "") ?? ""}/${path.replace(/\/+$/u, "")}`;
  const named: Array<{ at: number; screen: string; look: boolean; own: boolean }> = [];
  const escaped = folder.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const paths = new RegExp(`([^\\s"'\`=]*?)${escaped}/([\\w.-]+(?:/[\\w.-]+)?)`, "gu");
  for (const match of words.matchAll(paths)) {
    const screen = match[2]!;
    if (!/\.(?:html?|css|json)$/iu.test(screen) || screen.split("/").includes("..")) continue;
    const before = asDesignItself(`${match[1]!}${folder}`.replace(/^\.\//u, ""));
    const own = before.startsWith("/") ? before === whole : whole.endsWith(`/${before}`);
    named.push({ at: match.index, screen, look: false, own });
  }
  // Bare names after the folder is named whole, as a command standing in it writes them
  // (`cd …/design/ember && cat > home.html`, a script's `D + 'home.html'`): its pages too.
  const into = new RegExp(`([^\\s"'\`=]*?)${escaped}(?=/?(?:[\\s"'\`;&|)]|$))`, "u").exec(words);
  if (into !== null) {
    const before = asDesignItself(`${into[1]!}${folder}`.replace(/^\.\//u, ""));
    const own = before.startsWith("/") ? before === whole : whole.endsWith(`/${before}`);
    const from = into.index + into[0].length;
    for (const match of words.slice(from).matchAll(/(?<![\w./-])([\w-]+\.html?)\b/giu))
      named.push({ at: from + match.index, screen: match[1]!, look: false, own });
  }
  let at = words.indexOf(SCREEN_ADDRESS);
  while (at !== -1) {
    const query = /^\?([^\s"'`]*)/u.exec(words.slice(at + SCREEN_ADDRESS.length))?.[1];
    if (query !== undefined) {
      const params = new URLSearchParams(query);
      const design = params.get("design");
      const screen = params.get("screen");
      if (design !== null && screen !== null && designFolderOf(design) === folder) {
        named.push({ at, screen, look: true, own: true });
      }
    }
    at = words.indexOf(SCREEN_ADDRESS, at + 1);
  }
  return named
    .toSorted((a, b) => a.at - b.at)
    .map(({ screen, look, own }) => ({ screen, look, own }));
}

/** Every string a call says of itself: its input line and its record's strings, a level deep. */
export function callWords(item: Extract<Item, { kind: "call" }>): string {
  const words: string[] = [];
  if (item.input !== undefined) words.push(item.input);
  const walk = (value: unknown, depth: number) => {
    if (typeof value === "string") words.push(value);
    else if (depth < 3 && typeof value === "object" && value !== null) {
      for (const inner of Object.values(value)) walk(inner, depth + 1);
    }
  };
  walk(item.shows, 0);
  return words.join("\n");
}

/**
 * The runs of a conversation at work now: its running turn, and every run a subagent whose work is
 * open serves (a turn that ended left it at work in the background, the next turn may run beside it).
 */
export function runsAtWork(
  activeRunId: string | null,
  all: ReadonlyArray<Item>,
): ReadonlySet<string> {
  const runs = new Set<string>();
  if (activeRunId !== null) runs.add(activeRunId);
  for (const item of all) {
    if (item.kind !== "work" || item.workKind !== "helper" || item.runId === null) continue;
    if (item.status === "running" || item.status === "waiting") runs.add(item.runId);
  }
  return runs;
}

/** A conversation as its writers are read from it: its row, and the items its reader holds. */
export interface DesignWritersInput {
  readonly row: Pick<ConversationRow, "activeRunId" | "state">;
  readonly items: ReadonlyArray<Item>;
  /** The design's folder, relative to the Mate's workspace. */
  readonly path: string;
  /** The Mate's workspace: what an absolute path in a call is read against. */
  readonly root: string | null;
  /**
   * The Mate says a call of this conversation writes in the design now (`DesignSummary.writing`),
   * from its first letters, before the call itself names anything: its turn's writer is here.
   */
  readonly writesNow?: boolean;
  /**
   * The design took something from this conversation's running turn (`RunSummary.drew`, the
   * design's own record, never a command's words): its turn's writer's face stands in it, with its
   * Stop, until the run ends; no pointer by it.
   */
  readonly drewHere?: boolean;
  /**
   * The design's pages as it stands (`home.html`): a page a call names by its bare name, its shell
   * standing in the design's folder, where its turn touched this design and no other. Absent: a
   * page counts only where the design's folder is named with it.
   */
  readonly pages?: ReadonlySet<string>;
}

/** One writer of a conversation at work in the design, not named yet. */
export interface DesignWriter {
  /** "" for its running turn's own writer, else its subagent's work. */
  readonly writer: string;
  /**
   * A subagent: its place among the conversation's subagents (the tint it wears) and what it was
   * started for, as its words (`subagentName`); null for the turn's own writer.
   */
  readonly helper: { readonly index: number; readonly words: string | null } | null;
  readonly screen: string | null;
  readonly looking: boolean;
  /**
   * Where on its screen its last call reads, as the call says, or where its write lands while that
   * write runs (`writePlaceOf`); null after a write or none.
   */
  readonly reading: ReadPlace | null;
  /** It writes the design in another copy of the code. */
  readonly copy: boolean;
  /** A call of it that writes the design runs now (`writesDesign`), not a read or a look. */
  readonly writing: boolean;
  /**
   * Its last touch of the design was a write: when that call ended, null while it runs. Absent:
   * its last touch was a read, a look or none. Whose a text the Mate took is (`writerOfText`).
   */
  readonly wroteAt?: number | null;
  /** The kind of the call it runs now; absent while none runs. */
  readonly step?: string;
  /** The turn's own writer, while subagents draw for it. */
  readonly waiting: boolean;
  /** A subagent its agent can stop alone: its work's item. */
  readonly alone: string | null;
  /** Its last touch of the design, by its call's place in the conversation; 0 for none yet. */
  readonly moved: number;
}

const NO_WRITERS: ReadonlyArray<DesignWriter> = [];

/** Where a write lands, by its words, only while it runs: once it ends, its walk says where it went. */
const placeWhileWrites = (item: Extract<Item, { kind: "call" }>): ReadPlace | null =>
  item.state === "running" && writesDesign(item) ? writePlaceOf(item) : null;
const NONE: ReadonlySet<string> = new Set();

/**
 * The conversation's writers in the design while its running turn works there: its own writer and
 * every subagent whose work is open, whichever run started it (a turn that ended left it at work in
 * the background, the next turn may run beside it). A writer is in while one of its own last
 * `CALLS_KEPT` calls touched the design (read or wrote it), on the page of its last touch; the
 * turn's own writer also while the design took something from its run (`drewHere`), its face
 * alone; any writer whose writing call the Mate says writes here now. Nothing of an earlier turn,
 * no message's `Design:` line and no task's words put one in; a subagent before its first call is
 * in through its Mate alone.
 */
export function designWriters({
  row,
  items: all,
  path,
  root,
  writesNow = false,
  drewHere = false,
  pages,
}: DesignWritersInput): ReadonlyArray<DesignWriter> {
  const live = row.activeRunId !== null;
  const folder = designFolderOf(path);
  const runs = runsAtWork(row.activeRunId, all);
  if (runs.size === 0) return NO_WRITERS;
  const items = all.filter((item) => item.runId !== null && runs.has(item.runId));
  // A subagent is named by what it was started for, and wears a tint by its place.
  const subagents = new Map<string, { readonly index: number; readonly words: string | null }>();
  const subagentOf = (helperId: string, title: string | null = null) => {
    const known = subagents.get(helperId);
    if (known !== undefined) return known;
    const made = { index: subagents.size, words: title === null ? null : subagentName(title) };
    subagents.set(helperId, made);
    return made;
  };
  // A subagent that ended is no hand any more, though its turn runs on.
  const ended = new Set<string>();
  // The ones their agent can stop alone, by the item that says so.
  const alone = new Map<string, string>();
  for (const item of items) {
    if (item.kind !== "work" || item.workKind !== "helper") continue;
    subagentOf(item.work, item.title);
    if (item.status !== "running" && item.status !== "waiting") ended.add(item.work);
    else if (item.stoppable === true) alone.set(item.work, item.id);
  }
  // Each writer's last touch of the design: it rests there while its turn runs. The turn's
  // own writer is there from its start, a running subagent from its own.
  const last = new Map<
    string,
    {
      item: Extract<Item, { kind: "call" }> | null;
      screen: string | null;
      own: boolean;
      look: boolean;
      reading: ReadPlace | null;
    }
  >(live ? [["", { item: null, screen: null, own: true, look: false, reading: null }]] : []);
  for (const item of items) {
    if (item.kind === "work" && item.workKind === "helper" && !ended.has(item.work)) {
      last.set(item.work, { item: null, screen: null, own: true, look: false, reading: null });
    }
  }
  // The designs each run's calls named, for a page named by its bare name.
  const runNamed = new Map<string, Set<string>>();
  const add = (sets: Map<string, Set<string>>, key: string, folder: string) =>
    sets.set(key, (sets.get(key) ?? new Set()).add(folder));
  /** By writer, whether each of its own last `CALLS_KEPT` calls touched the design. */
  const recent = new Map<string, Array<boolean>>();
  /** The call each writer runs now, the latest where several do. */
  const running = new Map<string, string>();
  /** The writer whose writing call began last of those running now: whom `writesNow` is of. */
  let writesNowBy = "";
  for (const item of items.toSorted((a, b) => a.seq - b.seq)) {
    if (item.kind !== "call") continue;
    const writer = item.by.kind === "helper" ? item.by.helperId : "";
    const words = callWords(item);
    // The design's files its words name; a page by a bare name (`p = "home.html"`, the shell
    // standing in the design's folder) where its turn touched this design and no other.
    const runFolders = item.runId === null ? NONE : (runNamed.get(item.runId) ?? NONE);
    const named = designScreensNamed(words, path, root);
    const screens =
      named.length > 0 ||
      pages === undefined ||
      runFolders.size !== 1 ||
      !runFolders.has(folder ?? "") ||
      designFoldersNamed(words).length > 0
        ? named
        : [...words.matchAll(/(?<![\w./-])([\w-]+\.html?)\b/giu)]
            .filter((match) => pages.has(match[1]!))
            .map((match) => ({ screen: match[1]!, look: false, own: true }));
    if (item.state === "running" && (writer !== "" || item.runId === row.activeRunId)) {
      // A shell command that only reads a page of the design reads, or looks at it.
      const reads = item.step === "command" && !writesDesign(item) && screens.length > 0;
      running.set(writer, reads ? (screens.at(-1)!.look ? "look" : "read") : item.step);
      if (writesDesign(item)) writesNowBy = writer;
    }
    const folders = designFoldersNamed(words);
    if (item.runId !== null)
      for (const one of [
        ...folders,
        ...(named.length === 0 && screens.length > 0 && folder !== null ? [folder] : []),
      ])
        add(runNamed, item.runId, one);
    if (writer !== "" && ended.has(writer)) continue;
    // The Mate's own writer is the running turn's alone; what it left at work goes on apart.
    if (writer === "" && item.runId !== row.activeRunId) continue;
    if (!live && !last.has(writer)) continue;
    const changedFiles = extractChangedFiles({ data: item.shows ?? null });
    const touchesHere =
      screens.length > 0 ||
      (folder !== null && folders.includes(folder)) ||
      changedFiles.some(
        (changed) =>
          designScreenOf(changed, path, root) !== null ||
          designScreenInCopy(changed, path) !== null,
      );
    const calls = recent.get(writer) ?? [];
    calls.push(touchesHere);
    if (calls.length > CALLS_KEPT) calls.shift();
    recent.set(writer, calls);
    for (const changed of changedFiles) {
      const own = designScreenOf(changed, path, root);
      const screen = own ?? designScreenInCopy(changed, path);
      if (screen !== null)
        last.set(writer, {
          item,
          screen,
          own: own !== null,
          look: false,
          reading: placeWhileWrites(item),
        });
    }
    // A shell write or a patch names its file only in its words; a look, the screen's address.
    const touched = screens.at(-1);
    if (touched !== undefined && last.get(writer)?.item !== item) {
      const reading = readPlaceOf(item, touched.screen) ?? placeWhileWrites(item);
      const part = /^parts\/([\w.-]+)\.html?$/u.exec(touched.screen)?.[1];
      const was = last.get(writer);
      // A component read while it draws a page: where that page uses it.
      if (
        part !== undefined &&
        reading !== null &&
        was?.screen != null &&
        !was.screen.includes("/")
      )
        last.set(writer, { ...was, item, reading: { kind: "part", part } });
      else last.set(writer, { item, ...touched, reading });
    }
  }
  const helping = [...last.keys()].some((writer) => writer !== "");
  const writers: Array<DesignWriter> = [];
  for (const [writer, { item, screen, own, look, reading }] of last) {
    const helper = writer === "" ? null : subagentOf(writer);
    // The Mate says the conversation writes here now: its writer whose writing call runs.
    const writesHere = writesNow && writer === writesNowBy;
    // Its own last calls touched the design: it is in, its pointer on its last touch's page.
    const touching = (recent.get(writer) ?? []).includes(true);
    if (!writesHere && !touching && !(drewHere && writer === "")) continue;
    // In by what the design took from its run alone: its face, no place.
    const placed = writesHere || touching;
    const wrote = placed && item !== null && !look && writesDesign(item);
    writers.push({
      writer,
      helper,
      screen: placed ? screen : null,
      looking: placed && look,
      reading: placed ? reading : null,
      copy: !own,
      writing: writesHere || (wrote && item.state === "running"),
      ...(wrote ? { wroteAt: item.state === "running" ? null : (item.endedAt ?? 0) } : {}),
      ...(running.has(writer) ? { step: running.get(writer)! } : {}),
      // Its run waits on them after its turn, or a subagent it started works now: the
      // subagents draw, not it.
      waiting:
        helper === null && ((row.state.kind === "working" && row.state.waitsOnHelpers) || helping),
      alone: alone.get(writer) ?? null,
      moved: item?.seq ?? 0,
    });
  }
  return writers.length === 0 ? NO_WRITERS : writers;
}
