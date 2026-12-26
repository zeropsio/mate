/**
 * Who may be drawing a design now, one hand per writer: a conversation of its Mate, the Mate's own
 * or a crewmate's, or a subagent either started. A hand stands on the screen its writer last
 * touched: a file of the design its call changed, a command or a patch that names one, or a look at
 * a screen's address. Under its folder, or under the same `design/<name>` in another copy of the
 * code (a crewmate's or a lease's). A hand stands only on the design it works in (`handIsIn`); one
 * there whose calls named no screen yet (a shell write the call does not show) has no screen: the
 * canvas gives it the screen whose file changed while it ran. A hand leaves when its turn (or
 * subagent) ends. Read from what the account
 * already holds (the Mate's conversation rows, the items of runs it follows, HQ's crew digest),
 * never asked of the Mate: a conversation the account does not follow shows no hand.
 */
import type { Item } from "@t3tools/contracts";
import { MATE_TINT_IDS } from "@t3tools/shared/brand";
import { formatMateFace } from "@t3tools/shared/mateFaces";

import { recordedMateFace } from "../../zerops/mateTints.ts";
import { subagentName } from "../../zerops/subagentName.ts";
import { extractChangedFiles } from "../../work-log/activityNormalization.ts";
import { engineFactId, engineRowsKey } from "../families/mateEngine.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import { hqMateIdentities } from "./hqMateIdentity.ts";
import { hqMateOverview } from "./hqMates.ts";

/** Someone working on a screen now, in the shape the canvas draws (`DesignHand`). */
export interface MateDesignHand {
  /** One per open call and file. */
  readonly id: string;
  readonly name: string;
  /** The tint its face wears, as `MateFace` takes it. */
  readonly face: string;
  /**
   * The file under the design's folder it last touched: `home.html`, `parts/button.html`; null
   * while nothing it did named one.
   */
  readonly screen: string | null;
  /** Its last touch was a look at the screen (its address), not a write. */
  readonly looking: boolean;
  /** What a subagent was started for, in its words ("Home · V2"): it may name its screen. */
  readonly words: string | null;
  /** The Mate itself, a subagent it or a crewmate started, or a crewmate. */
  readonly by: "mate" | "subagent" | "crewmate";
  /** Whose subagent it is: the Mate's or the crewmate's name; null for no subagent. */
  readonly of: string | null;
  /** That Mate's or crewmate's own face: a subagent's plate wears it, as its hand it is. */
  readonly ofFace?: string | undefined;
  /** It writes the design in another copy of the code: what it writes shows once it is brought back. */
  readonly copy: boolean;
  /** A write of it is under way now; else it rests where it last wrote while its turn runs. */
  readonly writing: boolean;
  /**
   * The kind of the call it runs now, anywhere (`read`, `command`, `edit`): what its plate says it
   * does. Absent while none runs.
   */
  readonly step?: string;
  /**
   * The turn's own writer waits for the subagents it started: while one is at work, or its run
   * waits on them after its turn. They are at work, not it.
   */
  readonly waiting: boolean;
  /** The conversation whose turn it is: stopping that turn stops it, and its subagents with it. */
  readonly conversation: string;
  /**
   * A subagent its agent can stop alone, its turn and the others going on: its work, by item
   * (`EngineStopInput.work`). Null where only its whole conversation stops it.
   */
  readonly alone: string | null;
}

export interface MateDesignHandsKey {
  readonly environmentId: string;
  /** The design's folder, relative to the Mate's workspace. */
  readonly path: string;
  /** The Mate's workspace (its server's `cwd`): what an absolute path in a call is read against. */
  readonly root: string | null;
  /** The Mate's project and organization, for its face and its crewmates'; null while unplaced. */
  readonly orgId: string | null;
  readonly projectId: string | null;
}

/**
 * The file of the design a call's path names, or `null` for a path outside it. An absolute path
 * is read against the workspace; a relative one is the workspace's already.
 */
export function designScreenOf(changed: string, path: string, root: string | null): string | null {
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

/** Words as a match reads them: lower case, every run of other characters one space. */
const plainWords = (words: string): string =>
  ` ${words
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim()} `;

/** The designs a call names, in the order its paths and screen addresses stand: `design/<name>`. */
export function designFoldersNamed(words: string): ReadonlyArray<string> {
  const named: Array<{ at: number; folder: string }> = [];
  for (const match of words.matchAll(/(?:^|[/\s"'`=])(design\/[\w.-]+)\//gu)) {
    named.push({ at: match.index, folder: match[1]! });
  }
  for (const match of words.matchAll(/[?&]design=([^&\s"'`]+)/gu)) {
    const folder = designFolderOf(decodeURIComponent(match[1]!));
    if (folder !== null) named.push({ at: match.index, folder });
  }
  return named.toSorted((a, b) => a.at - b.at).map(({ folder }) => folder);
}

/** What says which design a hand works in, strongest first (`handIsIn`). */
export interface HandClues {
  /** The design its own calls named last. */
  readonly wrote: string | null;
  /** A subagent's task, in its words ("Draw Night market Home"); null for a turn's own writer. */
  readonly task: string | null;
  /** The design its turn's calls named last, whoever of the turn made them. */
  readonly turnWrote: string | null;
  /** The design the message its turn answers pointed at (its `Design:` line). */
  readonly pointed: string | null;
}

/**
 * Whether a hand works in this design: the one answer every mark of it reads (pointer, plate, the
 * corner's face and its Stop). Its own writes say; before its first, the task it was started for
 * where that names the design, else the design its turn wrote in, else the one its message pointed
 * at. Where none says, it works in no design a canvas shows.
 */
export function handIsIn(path: string, clues: HandClues): boolean {
  const folder = designFolderOf(path);
  if (folder === null) return false;
  if (clues.wrote !== null) return clues.wrote === folder;
  if (clues.task !== null && plainWords(clues.task).includes(` ${folderWords(folder)} `))
    return true;
  if (clues.turnWrote !== null) return clues.turnWrote === folder;
  return clues.pointed === folder;
}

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
    const before = `${match[1]!}${folder}`.replace(/^\.\//u, "");
    const own = before.startsWith("/") ? before === whole : whole.endsWith(`/${before}`);
    named.push({ at: match.index, screen, look: false, own });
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
function callWords(item: Extract<Item, { kind: "call" }>): string {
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
function runsAtWork(activeRunId: string | null, all: ReadonlyArray<Item>): ReadonlySet<string> {
  const runs = new Set<string>();
  if (activeRunId !== null) runs.add(activeRunId);
  for (const item of all) {
    if (item.kind !== "work" || item.workKind !== "helper" || item.runId === null) continue;
    if (item.status === "running" || item.status === "waiting") runs.add(item.runId);
  }
  return runs;
}

const NO_HANDS: ReadonlyArray<MateDesignHand> = [];

export const mateDesignHands: Projection<MateDesignHandsKey, ReadonlyArray<MateDesignHand>> = {
  name: "mateDesignHands",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, path, root, orgId, projectId }) => {
    const mate =
      orgId === null || projectId === null
        ? undefined
        : read.derived(hqMateIdentities, orgId)[projectId];
    const overview =
      orgId === null || projectId === null
        ? null
        : read.derived(hqMateOverview, { orgId, projectId });
    const crewmates = overview?.crew?.status === "applied" ? overview.crew.crewmates : [];
    const mateFace = mate?.tint ?? recordedMateFace(undefined).tint;
    const hands: Array<MateDesignHand> = [];
    for (const rowId of read.index("engineRowsOf", engineRowsKey(environmentId))) {
      const row = read.fact("mateEngineRow", rowId);
      if (row.kind !== "known") continue;
      // A hand is there while somebody draws: the running turn's Mate, and every subagent whose
      // work is open, whichever run started it (a turn that ended left it at work in the background,
      // the next turn may run beside it), each until its work ends.
      const live = row.value.activeRunId !== null;
      const all: Array<Item> = [];
      for (const itemId of read.index(
        "engineItemsIn",
        engineFactId(environmentId, row.value.conversationId),
      )) {
        const item = read.fact("mateEngineItem", itemId);
        if (item.kind === "known") all.push(item.value);
      }
      const runs = runsAtWork(row.value.activeRunId, all);
      if (runs.size === 0) continue;
      const profile = row.value.agent?.profile;
      const crewmate =
        profile?.kind === "crewmate"
          ? (crewmates.find((one) => one.handle === profile.id) ?? null)
          : null;
      const name =
        profile?.kind === "crewmate"
          ? (crewmate?.displayName ?? profile.name)
          : (mate?.name ?? "Your Mate");
      const face = crewmate?.tint ?? mateFace;
      const by = profile?.kind === "crewmate" ? "crewmate" : "mate";
      const items = all.filter((item) => item.runId !== null && runs.has(item.runId));
      // A subagent is named by what it was started for, and wears a tint the Mate does not.
      const tints = MATE_TINT_IDS.filter((tint) => tint !== face);
      const subagents = new Map<string, { readonly name: string | null; readonly face: string }>();
      const subagentOf = (helperId: string, title: string | null = null) => {
        const known = subagents.get(helperId);
        if (known !== undefined) return known;
        const made = {
          name: title === null ? null : subagentName(title),
          face: tints[subagents.size % tints.length] ?? face,
        };
        subagents.set(helperId, made);
        return made;
      };
      // A subagent that ended is no hand any more, though its turn runs on.
      const ended = new Set<string>();
      // Which run each subagent serves, the design each run's message pointed at.
      const helperRun = new Map<string, string>();
      const pointed = new Map<string, string>();
      for (const item of items) {
        if (item.kind === "work" && item.workKind === "helper" && item.runId !== null)
          helperRun.set(item.work, item.runId);
        if (item.kind === "person" && item.runId !== null) {
          const design = /^Design: (.+)$/mu.exec(item.text)?.[1];
          const folder = design === undefined ? null : designFolderOf(design.trim());
          if (folder !== null) pointed.set(item.runId, folder);
        }
      }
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
        }
      >(live ? [["", { item: null, screen: null, own: true, look: false }]] : []);
      for (const item of items) {
        if (item.kind === "work" && item.workKind === "helper" && !ended.has(item.work)) {
          last.set(item.work, { item: null, screen: null, own: true, look: false });
        }
      }
      // The design each writer's calls named last, and each run's (whoever of it wrote).
      const wrote = new Map<string, string>();
      const runWrote = new Map<string, string>();
      /** The call each writer runs now, the latest where several do. */
      const running = new Map<string, string>();
      for (const item of items.toSorted((a, b) => a.seq - b.seq)) {
        if (item.kind !== "call") continue;
        const writer = item.by.kind === "helper" ? item.by.helperId : "";
        if (item.state === "running" && (writer !== "" || item.runId === row.value.activeRunId))
          running.set(writer, item.step);
        const folders = [
          ...extractChangedFiles({ data: item.shows ?? null }).flatMap(designFoldersNamed),
          ...designFoldersNamed(callWords(item)),
        ];
        const folder = folders.at(-1);
        if (folder !== undefined && item.runId !== null) {
          runWrote.set(item.runId, folder);
          if (writer !== "" || item.runId === row.value.activeRunId) wrote.set(writer, folder);
        }
        if (writer !== "" && ended.has(writer)) continue;
        // The Mate's own writer is the running turn's alone; what it left at work goes on apart.
        if (writer === "" && item.runId !== row.value.activeRunId) continue;
        if (!live && !last.has(writer)) continue;
        for (const changed of extractChangedFiles({ data: item.shows ?? null })) {
          const own = designScreenOf(changed, path, root);
          const screen = own ?? designScreenInCopy(changed, path);
          if (screen !== null) last.set(writer, { item, screen, own: own !== null, look: false });
        }
        // A shell write or a patch names its file only in its words; a look, the screen's address.
        const touched = designScreensNamed(callWords(item), path, root).at(-1);
        if (touched !== undefined && last.get(writer)?.item !== item) {
          last.set(writer, { item, ...touched });
        }
      }
      const helping = [...last.keys()].some((writer) => writer !== "");
      for (const [writer, { item, screen, own, look }] of last) {
        const helper = writer === "" ? null : subagentOf(writer);
        const run = writer === "" ? row.value.activeRunId : (helperRun.get(writer) ?? null);
        const here = handIsIn(path, {
          wrote: wrote.get(writer) ?? null,
          task: helper?.name ?? null,
          turnWrote: run === null ? null : (runWrote.get(run) ?? null),
          pointed: run === null ? null : (pointed.get(run) ?? null),
        });
        if (!here) continue;
        hands.push({
          id: `${rowId}\u0000${writer}`,
          name:
            helper === null
              ? name
              : helper.name === null
                ? `${name}'s subagent`
                : handNameIn(helper.name, path),
          face: helper === null ? face : helper.face,
          screen,
          looking: look,
          words: helper === null ? null : helper.name,
          by: helper === null ? by : "subagent",
          of: helper === null ? null : name,
          ...(helper === null ? {} : { ofFace: face }),
          copy: !own,
          writing: item !== null && item.state === "running" && !look,
          ...(running.has(writer) ? { step: running.get(writer)! } : {}),
          // Its run waits on them after its turn, or a subagent it started works now: the
          // subagents draw, not it.
          waiting:
            helper === null &&
            ((row.value.state.kind === "working" && row.value.state.waitsOnHelpers) || helping),
          conversation: row.value.conversationId,
          alone: alone.get(writer) ?? null,
        });
      }
    }
    return hands.length === 0 ? NO_HANDS : hands;
  },
};

/** A Mate of the organization whose conversation works now, as HQ relays its rows. */
export interface MateAtWork {
  /** Its project, as a design's change names its Mate (`DesignBy.id`). */
  readonly id: string;
  readonly name: string;
  /** Its face, as `MateFace` takes it. */
  readonly face: string;
}

const NO_MATES: ReadonlyArray<MateAtWork> = [];

/**
 * The organization's Mates at work now: a conversation of theirs works, as the rows HQ relays of
 * each Mate say (to anybody who may see it). What another Mate draws in a design reaches a canvas
 * as its writes; while it is at work, they are its hands there.
 */
export const matesAtWork: Projection<string, ReadonlyArray<MateAtWork>> = {
  name: "matesAtWork",
  keyOf: (orgId) => orgId,
  equals: sameValue,
  derive: (read, orgId) => {
    const mates: Array<MateAtWork> = [];
    for (const [projectId, mate] of Object.entries(read.derived(hqMateIdentities, orgId))) {
      const rows = read.derived(hqMateOverview, { orgId, projectId })?.conversations ?? [];
      if (!rows.some((row) => row.state.kind === "working")) continue;
      mates.push({
        id: projectId,
        name: mate.name,
        face: formatMateFace({ tint: mate.tint, shape: mate.shape }),
      });
    }
    return mates.length === 0 ? NO_MATES : mates.toSorted((a, b) => a.id.localeCompare(b.id));
  },
};

export interface TurnDesignFoldersKey {
  readonly environmentId: string;
  readonly conversationId: string;
}

/** The designs a turn works in, by their `design/<name>` folders: those it writes, and every one. */
export interface TurnDesignFolders {
  /** The designs it writes in: a call's edit names a file of it, or the Mate saw its agent draw one. */
  readonly wrote: ReadonlyArray<string>;
  /** Every design its calls name, read or written. */
  readonly named: ReadonlyArray<string>;
}

const NO_FOLDERS: TurnDesignFolders = { wrote: [], named: [] };

/**
 * The designs the conversation's own turn works in now, by their `design/<name>` folders: what the
 * calls of its running turn and of the subagents still at work name, and of those what they write
 * (an edit's files, or what the Mate saw its runs at work draw, `RunSummary.drew`: a command's
 * write too). A crewmate or another conversation is not this turn: their designs are not here.
 */
export const turnDesignFolders: Projection<TurnDesignFoldersKey, TurnDesignFolders> = {
  name: "turnDesignFolders",
  keyOf: (key) => JSON.stringify(key),
  equals: sameValue,
  derive: (read, { environmentId, conversationId }) => {
    const row = read.fact("mateEngineRow", engineFactId(environmentId, conversationId));
    if (row.kind !== "known") return NO_FOLDERS;
    const all: Array<Item> = [];
    for (const itemId of read.index("engineItemsIn", engineFactId(environmentId, conversationId))) {
      const item = read.fact("mateEngineItem", itemId);
      if (item.kind === "known") all.push(item.value);
    }
    const runs = runsAtWork(row.value.activeRunId, all);
    const named = new Set<string>();
    const wrote = new Set<string>();
    for (const runId of runs) {
      const run = read.fact("mateEngineRun", engineFactId(environmentId, runId));
      if (run.kind !== "known") continue;
      for (const drawn of run.value.summary.drew ?? []) wrote.add(`design/${drawn.design}`);
    }
    for (const item of all) {
      if (item.kind !== "call" || item.runId === null || !runs.has(item.runId)) continue;
      for (const changed of extractChangedFiles({ data: item.shows ?? null }))
        for (const folder of designFoldersNamed(changed)) {
          named.add(folder);
          if (item.step === "edit") wrote.add(folder);
        }
      for (const folder of designFoldersNamed(callWords(item))) named.add(folder);
    }
    for (const folder of wrote) named.add(folder);
    return named.size === 0
      ? NO_FOLDERS
      : { wrote: [...wrote].toSorted(), named: [...named].toSorted() };
  },
};
