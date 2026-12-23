// @effect-diagnostics nodeBuiltinImport:off
/**
 * The project's designs as this Mate holds them: the folder agents and the canvas write in, kept in
 * step with the designs' branches of the project's setup repository at HQ.
 *
 * Every Mate of the project saves a design to that design's one branch (`design/<name>`), so all of
 * them show the same one. A change here is saved by itself once it settles; what another Mate saved
 * comes in while somebody looks. HQ takes no rewrite of a branch, so a save another Mate got in
 * first for is made again on top of theirs, file by file (`designMerge`): nothing is lost, and a
 * screen both drew stands twice, side by side.
 *
 * The folder is work that may not be saved yet; the repository (`designGit`) holds nothing else that
 * HQ does not. Container gone, both are made again from HQ.
 *
 * @module ProjectDesigns
 */
import * as NodeCrypto from "node:crypto";

import {
  type DesignBy,
  type DesignCarried,
  DesignError,
  type DesignPlace,
  type DesignSaved,
} from "@t3tools/contracts";
import { designFileKind, MANIFEST_FILE, readManifest } from "@t3tools/shared/design/format";
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import type { AgentDraw } from "./agentDraws.ts";
import type { DesignDisk, DiskEdit } from "./designDisk.ts";
import {
  DESIGN_FILE_COUNT,
  DESIGN_FOLDER_DEPTH,
  isDesignAssetFile,
  isDesignFileName,
  isDesignTextFile,
  revisionOf,
} from "./designFiles.ts";
import {
  type DesignCommit,
  type DesignGitError,
  type DesignRemote,
  makeDesignGit,
} from "./designGit.ts";
import type { DesignChanges, DesignDraft, DesignHq } from "./designHq.ts";
import {
  againstMain,
  type DesignFiles,
  mergeFiles,
  mergeManifest,
  mergeTheme,
  versionFile,
} from "./designMerge.ts";
import {
  DESIGN_BRANCHES,
  designBranch,
  isDesignName,
  readSave,
  refusedWords,
  sameSaved,
  saveMessage,
  type DesignSaveRecord,
} from "./designSave.ts";
import { makeWatches } from "./designWatch.ts";

/** How long a design holds still before it is saved, and the longest a busy one waits for it. */
const SETTLES_AFTER_MS = 3_000;
const SAVED_WITHIN_MS = 20_000;
/** How often HQ is asked what other Mates saved, while somebody looks. */
const LOOKS_EVERY = Duration.seconds(15);
/** How long a save HQ did not take waits to be tried again, doubling while it does not. */
const RETRY_FIRST_MS = 30_000;
const RETRY_LONGEST_MS = 5 * 60_000;
/** A save another Mate got in first for is made again on theirs, this often before it waits. */
const MERGE_TRIES = 4;
/** HQ takes no larger object. */
const LARGEST_FILE_BYTES = 100 * 1024 * 1024;

/** Where a design's own changes into main stand: a branch made for each, since a merged one is closed. */
const LANDING_BRANCHES = "design-merge/";
/** How long a press waits to see main hold the design: HQ merges such a change within seconds. */
const LANDS_WITHIN_MS = 40_000;
const LANDING_LOOK = Duration.seconds(2);

/** The project's repository, or why there is none to save to now. */
export type DesignRemoteRead =
  | { readonly _tag: "remote"; readonly remote: DesignRemote }
  | { readonly _tag: "none"; readonly why: "no-project" | "no-answer" };

export interface ProjectDesignsOptions {
  /** The folder holding `design/<name>`; absolute, canonical, its parent there. */
  readonly home: string;
  /** The server's own folder for the repository: outside every folder an agent works in. */
  readonly state: string;
  readonly disk: DesignDisk;
  /** The repository at HQ; `again`: HQ refused the last one, so nothing remembered of it is used. */
  readonly remote: (again: boolean) => Effect.Effect<DesignRemoteRead>;
  /** This Mate, as the one who drew what no person's hand edit did. */
  readonly mate: Effect.Effect<DesignBy>;
  /** HQ's side of a design's way into main: the Mate's Drafts, and the changes opened for designs. */
  readonly hq: Pick<DesignHq, "changes" | "standing" | "open" | "close" | "handOverAgain">;
  /** The branch a conversation works on now; null for none. */
  readonly branchOf: (conversation: string) => Effect.Effect<string | null>;
  /** Told what this Mate's own agents drew, as a pass finds it. */
  readonly agentDrew: (draws: ReadonlyArray<AgentDraw>) => Effect.Effect<void>;
}

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

/** A file's contents by the name git gives them. */
const contentId = (bytes: Uint8Array): string =>
  NodeCrypto.createHash("sha1")
    .update(`blob ${String(bytes.length)}\0`)
    .update(bytes)
    .digest("hex");

const sameFiles = (a: DesignFiles, b: DesignFiles): boolean =>
  a.size === b.size && [...a].every(([file, id]) => b.get(file) === id);

const NO_ANSWER = "HQ did not answer: try again in a moment";
const NO_FILES: DesignFiles = new Map();
const NO_CONTENTS: ReadonlySet<string> = new Set();
const TITLE = /<title>([\s\S]*?)<\/title>/iu;
const decoder = new TextDecoder();

/** A design the project held before a Mate saved it. */
const NEVER_SAVED: DesignSaved = { _tag: "saved", at: null, by: [] };

/** When and by whom a design was last drawn: a save that only moved screens drew nothing. */
const lastDrawn = (saves: ReadonlyArray<DesignCommit>): DesignSaved => {
  for (const save of saves) {
    const { by } = readSave(save.message);
    if (by.length > 0) return { _tag: "saved", at: save.at, by };
  }
  return NEVER_SAVED;
};

/** Whether HQ said the same of the Mate's changes twice. */
const sameChanges = (a: DesignChanges | null, b: DesignChanges): boolean =>
  a !== null &&
  a.drafts.length === b.drafts.length &&
  a.landings.length === b.landings.length &&
  a.drafts.every((draft, index) => {
    const other = b.drafts[index]!;
    return (
      draft.number === other.number &&
      draft.head === other.head &&
      draft.updatedAt === other.updatedAt
    );
  }) &&
  a.landings.every((landing, index) => landing.number === b.landings[index]!.number);

/** What came of one look at one design. */
type Outcome =
  | { readonly _tag: "settled"; readonly saved: DesignSaved | null }
  /** The folder or the branch moved meanwhile: looked at again at once. */
  | { readonly _tag: "again"; readonly look: boolean };

export const make = Effect.fn("ProjectDesigns.make")(function* (options: ProjectDesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const git = yield* makeDesignGit({ state: options.state });
  const { disk } = options;
  const designs = path.join(options.home, "design");
  const folderOf = (name: string) => path.join(designs, name);

  const standings = new Map<string, DesignSaved>();
  const told = yield* PubSub.sliding<void>(1);
  const setStanding = (name: string, saved: DesignSaved | null) =>
    Effect.suspend(() => {
      const place = places.get(name);
      if (saved?._tag === "saved" && place !== undefined) saved = { ...saved, place };
      if (sameSaved(standings.get(name), saved ?? undefined)) return Effect.void;
      if (saved === null) standings.delete(name);
      else standings.set(name, saved);
      return Effect.asVoid(PubSub.publish(told, undefined));
    });

  /** People's hand edits not saved yet: who, and what each file was when they last wrote it. */
  const drawn = new Map<
    string,
    { readonly people: Map<string, DesignBy>; readonly files: Map<string, string> }
  >();

  /** What each design's folder held when it was last settled. */
  const settledAs = new Map<string, DesignFiles>();

  /** How far each saved design is on its way into main, as the last pass read it. */
  const places = new Map<string, DesignPlace>();
  /** The conversation that last drew each design: its Draft takes the design along. */
  const drawnIn = new Map<string, string>();
  /** The Mate's Drafts and landings as HQ last said them; null before it did. */
  let changes: DesignChanges | null = null;

  // What wakes the loop, and what it was woken for. Told synchronously, read when it runs.
  const woken = yield* Queue.sliding<void>(1);
  let lookWanted = false;
  let changedAt: number | null = null;
  /** The designs written in since the last pass; `all` for the folder that holds them. */
  const touchedNames = new Set<string>();
  let touchedAll = true;
  let lookers = 0;
  let unsaved = false;
  let retryMs = RETRY_FIRST_MS;
  const clock = yield* Clock.Clock;
  const watches = makeWatches((folder) => {
    changedAt = clock.currentTimeMillisUnsafe();
    const [name] = path.relative(designs, folder).split(path.sep);
    if (name === undefined || name === "") touchedAll = true;
    else touchedNames.add(name);
    Queue.offerUnsafe(woken, undefined);
  });
  yield* Effect.addFinalizer(() => Effect.sync(watches.close));

  const contentsById = new Map<
    string,
    { readonly size: number; readonly mtime: number; readonly id: string }
  >();

  interface Held {
    readonly files: DesignFiles;
    readonly folders: ReadonlyArray<string>;
  }
  /** A design's files as they stand on disk, by their contents; null for no such folder. */
  const readFolder = (folder: string): Effect.Effect<Held | null, PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const files = new Map<string, string>();
      const folders: Array<string> = [];
      const visit = (
        dir: string,
        prefix: string,
        depth: number,
      ): Effect.Effect<boolean, PlatformError.PlatformError> =>
        Effect.gen(function* () {
          const entries = yield* fs.readDirectory(dir).pipe(
            Effect.map(Option.some),
            Effect.catchTags({
              PlatformError: (error) =>
                isNotFound(error) ? Effect.succeedNone : Effect.fail(error),
            }),
          );
          if (Option.isNone(entries)) return false;
          folders.push(dir);
          for (const entry of entries.value.toSorted()) {
            const file = prefix === "" ? entry : `${prefix}/${entry}`;
            if (!isDesignFileName(file) || entry === "node_modules") continue;
            const absolute = path.join(dir, entry);
            const info = yield* fs.stat(absolute).pipe(Effect.option);
            if (Option.isNone(info)) continue;
            if (info.value.type === "Directory") {
              if (depth < DESIGN_FOLDER_DEPTH) yield* visit(absolute, file, depth + 1);
              continue;
            }
            const size = Number(info.value.size);
            if (
              info.value.type !== "File" ||
              files.size >= DESIGN_FILE_COUNT ||
              size > LARGEST_FILE_BYTES ||
              !(isDesignTextFile(file) || isDesignAssetFile(file))
            )
              continue;
            const mtime = Option.match(info.value.mtime, {
              onNone: () => 0,
              onSome: (date) => date.getTime(),
            });
            const known = contentsById.get(absolute);
            if (known !== undefined && known.size === size && known.mtime === mtime) {
              files.set(file, known.id);
              continue;
            }
            const bytes = yield* fs.readFile(absolute).pipe(Effect.option);
            if (Option.isNone(bytes)) continue;
            const id = contentId(bytes.value);
            // A file still being written keeps its time out of the memory: it is read again.
            if (bytes.value.length === size) contentsById.set(absolute, { size, mtime, id });
            files.set(file, id);
          }
          return true;
        });
      return (yield* visit(folder, "", 0)) ? { files, folders } : null;
    });

  /** Text of a content the repository or the folder holds. */
  const textOf = (id: string) => Effect.map(git.contents(id), (bytes) => decoder.decode(bytes));

  /** Both sides wrote `file`: what each becomes, by what kind of file it is. */
  const settleBoth = (
    clash: Extract<ReturnType<typeof mergeFiles>[number], { readonly take: "both" }>,
    taken: ReadonlySet<string>,
    ours: string,
  ): Effect.Effect<
    ReadonlyArray<readonly [string, string]>,
    DesignGitError | PlatformError.PlatformError
  > =>
    Effect.gen(function* () {
      const { file } = clash;
      // Pictures have no lines to join; the saved one stays in the design's history.
      if (!isDesignTextFile(file)) return [[file, clash.ours]];
      const [base, mine, saved] = yield* Effect.all([
        clash.base === null ? Effect.succeed("") : textOf(clash.base),
        textOf(clash.ours),
        textOf(clash.theirs),
      ]);
      const kind = designFileKind(file);
      if (kind === "manifest") {
        const joined = mergeManifest(clash.base === null ? null : base, mine, saved);
        return [[file, joined === null ? clash.theirs : yield* git.keepText(joined)]];
      }
      const joined = yield* git.joinText(base, mine, saved, "none");
      if (joined !== null && clash.base !== null) return [[file, yield* git.keepText(joined)]];
      if (kind !== "screen") {
        // One style and one component each: where both wrote the same lines, this Mate's stand,
        // and of the style every variable either side wrote.
        const forced = (yield* git.joinText(base, mine, saved, "ours")) ?? mine;
        return [
          [
            file,
            yield* git.keepText(kind === "theme" ? mergeTheme(base, mine, saved, forced) : forced),
          ],
        ];
      }
      const title = TITLE.exec(mine)?.[1]?.trim() ?? "";
      const version = mine.replace(TITLE, () => `<title>${title} · ${ours}</title>`);
      return [
        [file, clash.theirs],
        [versionFile(file, taken), yield* git.keepText(version)],
      ];
    });

  /**
   * Tells what the agents drew since the last pass: contents this server neither wrote nor holds
   * from HQ. `design.json` says where screens stand, which is no drawing.
   */
  const tellDraws = (name: string, ours: DesignFiles, before: DesignFiles, theirs: DesignFiles) =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const draws: Array<AgentDraw> = [];
      for (const [file, id] of ours) {
        if (file === MANIFEST_FILE || before.get(file) === id || theirs.get(file) === id) continue;
        if (disk.originOf(folder, file, revisionOf(yield* git.contents(id))) !== undefined)
          continue;
        const at = contentsById.get(path.join(folder, file))?.mtime;
        draws.push({ design: name, file, at: at ?? (yield* Clock.currentTimeMillis) });
      }
      if (draws.length > 0) yield* options.agentDrew(draws);
    });

  /**
   * One design brought together: what HQ holds into the folder, then the folder's own work as a
   * save on top. The folder's lock is held only while its files are read and written.
   */
  const settle = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    remote: DesignRemoteRead,
    folderLost: boolean,
  ): Effect.Effect<Outcome, DesignGitError | DesignError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const folder = folderOf(name);
      const tip = tracked.get(designBranch(name)) ?? null;
      const main = tracked.get("main") ?? null;
      const onMain = main === null ? NO_FILES : yield* git.filesAt(main, name);
      // The design's own branch is the newest; one that has none yet starts from main.
      const source = tip ?? (onMain.size > 0 ? main : null);
      const theirs = source === null ? NO_FILES : yield* git.filesAt(source, name);
      const drawnHere = drawn.get(name);
      const mate = yield* options.mate;

      const merged = yield* disk.lockOf(folder).withPermits(1)(
        Effect.gen(function* () {
          const held = yield* readFolder(folder);
          const ours = held?.files ?? NO_FILES;
          const last = yield* git.shared(name);
          // A folder that went with everything around it was not deleted: it is filled again.
          const base =
            last === null || (held === null && folderLost)
              ? NO_FILES
              : yield* git.filesAt(last, name);
          // What this folder holds that no save does is kept before anything is decided on it.
          const fresh = [...ours].filter(
            ([file, id]) => base.get(file) !== id && theirs.get(file) !== id,
          );
          yield* git.keepFiles(fresh.map(([file]) => path.join(folder, file)));
          yield* tellDraws(name, ours, settledAs.get(name) ?? base, theirs);

          const plan = mergeFiles({ base, ours, theirs });
          const next = new Map<string, string>();
          const taken = new Set([...ours.keys(), ...theirs.keys()]);
          // With no save in common, a file the design's history holds is an older one, not a clash.
          const older =
            last === null && source !== null && plan.some((one) => one.take === "both")
              ? yield* git.everHeld(source, name)
              : new Set<string>();
          for (const one of plan) {
            if (one.take !== "both") {
              if (one.id !== null) next.set(one.file, one.id);
              continue;
            }
            if (older.has(one.ours)) {
              next.set(one.file, one.theirs);
              continue;
            }
            const by = [...(drawnHere?.people.values() ?? [])].map((person) => person.name);
            for (const [file, id] of yield* settleBoth(one, taken, by[0] ?? mate.name)) {
              next.set(file, id);
              taken.add(file);
            }
          }

          const edits: Array<DiskEdit> = [];
          for (const file of new Set([...ours.keys(), ...next.keys()])) {
            const id = next.get(file) ?? null;
            const before = ours.get(file) ?? null;
            if (id === before) continue;
            let revision: string | null = null;
            if (before !== null) {
              const bytes = yield* fs.readFile(path.join(folder, file));
              if (contentId(bytes) !== before) return null;
              revision = revisionOf(bytes);
            }
            edits.push({
              file,
              base: revision,
              bytes: id === null ? null : yield* git.contents(id),
            });
          }
          if (edits.length > 0) {
            yield* fs.makeDirectory(folder, { recursive: true });
            if ((yield* disk.write(folder, edits, "project"))._tag === "conflict") return null;
          }
          if (next.size === 0 && held !== null) yield* removeEmpty(held.folders);
          if (source !== null) yield* git.share(name, source);
          return next as DesignFiles;
        }),
      );
      if (merged === null) return { _tag: "again", look: false } as const;
      settledAs.set(name, merged);
      if (merged.size === 0 && theirs.size === 0) return { _tag: "settled", saved: null } as const;

      if (sameFiles(merged, theirs)) {
        drawn.delete(name);
        if (merged.size === 0) return { _tag: "settled", saved: null } as const;
        const saved = tip === null ? NEVER_SAVED : lastDrawn(yield* git.history(tip, name, 20));
        return { _tag: "settled", saved } as const;
      }
      if (remote._tag === "none")
        return { _tag: "settled", saved: { _tag: "waiting", why: remote.why } } as const;

      yield* setStanding(name, { _tag: "saving" });
      const touched = [...new Set([...merged.keys(), ...theirs.keys()])]
        .filter((file) => merged.get(file) !== theirs.get(file))
        .toSorted();
      const people = [...(drawnHere?.people.values() ?? [])];
      const byHand = (file: string) =>
        drawnHere !== undefined && drawnHere.files.get(file) === merged.get(file);
      // `design.json` alone is where screens stand: the server places new ones, which is no drawing.
      const byMate = touched.some((file) => file !== MANIFEST_FILE && !byHand(file));
      const by = [...people, ...(byMate ? [mate] : [])];
      const manifest = merged.get(MANIFEST_FILE);
      const called = manifest === undefined ? null : readManifest(yield* textOf(manifest)).name;
      const screens = yield* Effect.forEach(
        touched.filter((file) => designFileKind(file) === "screen"),
        (file) => {
          const id = merged.get(file) ?? theirs.get(file)!;
          return Effect.map(textOf(id), (text) => TITLE.exec(text)?.[1]?.trim() || file);
        },
      );
      const record: DesignSaveRecord = { by, files: touched };
      const first = by[0] ?? mate;
      // HQ keeps one history: a branch that shares no commit with main is refused. A design's starts
      // from main, and one begun before the project had a main takes main in with its next save.
      const parents =
        tip === null
          ? main === null
            ? []
            : [main]
          : main !== null && (yield* git.mergeBase(tip, main)) === null
            ? [main, tip]
            : [tip];
      const sha = yield* git.commit({
        name,
        files: merged,
        parents,
        message: saveMessage({ design: called ?? name, screens, record }),
        author: { name: first.name, email: `${first.id}@mate.invalid` },
      });
      const pushed = yield* git.push(remote.remote, sha, designBranch(name));
      if (pushed._tag === "behind") return { _tag: "again", look: true } as const;
      // The project's main came to be since it was last read: the save starts from it.
      if (pushed._tag === "refused" && main === null && pushed.reason === "unrelated_history")
        return { _tag: "again", look: true } as const;
      if (pushed._tag === "refused") {
        yield* Effect.logWarning("HQ refused a design's save", {
          design: name,
          reason: pushed.reason,
        });
        return {
          _tag: "settled",
          saved: { _tag: "waiting", why: "refused", answer: pushed.reason },
        } as const;
      }
      yield* git.share(name, sha);
      // Edits made while it was sent belong to the next save.
      if (drawn.get(name) === drawnHere) drawn.delete(name);
      return {
        _tag: "settled",
        saved: lastDrawn(yield* git.history(sha, name, 20)),
      } as const;
    });

  /** A design whose last file went: its folders go too, while they hold nothing else. */
  const removeEmpty = (folders: ReadonlyArray<string>) =>
    Effect.forEach(
      folders.toReversed(),
      (folder) =>
        fs.readDirectory(folder).pipe(
          Effect.flatMap((left) =>
            left.length === 0 ? fs.remove(folder, { recursive: true }) : Effect.void,
          ),
          Effect.ignore,
        ),
      { discard: true },
    );

  /** Brings in what HQ's branches hold now, and marks the designs whose saves moved. */
  const look = (remote: DesignRemote) =>
    Effect.gen(function* () {
      const heads = yield* git.heads(remote);
      const before = yield* git.tracked;
      const moved = [...heads].flatMap(([branch, sha]) =>
        before.get(branch) === sha ? [] : [branch],
      );
      yield* git.fetch(remote, moved);
      for (const branch of moved) {
        if (branch === "main") touchedAll = true;
        else touchedNames.add(branch.slice(DESIGN_BRANCHES.length));
      }
    });

  /**
   * The files of a design a Draft carries, where it carries it: they differ from what it began on.
   * `mainMoved`: main took another state of the design since, which the Draft would clash with.
   */
  const heldBy = (draft: DesignDraft, name: string, main: string | null) =>
    Effect.gen(function* () {
      if (draft.head === null) return null;
      const files = yield* git.filesAt(draft.head, name);
      const from = main === null ? null : yield* git.mergeBase(draft.head, main);
      const before = from === null ? NO_FILES : yield* git.filesAt(from, name);
      if (sameFiles(files, before)) return null;
      const onMain = main === null ? NO_FILES : yield* git.filesAt(main, name);
      return { files, mainMoved: !sameFiles(before, onMain) };
    });

  /**
   * The Draft a design goes in with: the one that holds it, whoever draws now; else the one of the
   * conversation that last drew it.
   */
  const draftOf = (name: string, drafts: ReadonlyArray<DesignDraft>, main: string | null) =>
    Effect.gen(function* () {
      for (const draft of drafts) {
        const held = yield* heldBy(draft, name, main);
        if (held !== null) return { draft, held };
      }
      const conversation = drawnIn.get(name);
      const branch = conversation === undefined ? null : yield* options.branchOf(conversation);
      const draft = drafts.find((one) => one.branch === branch);
      return draft === undefined ? null : { draft, held: null };
    });

  /** A commit's words for a design carried whole: whose its last save was, never what changed. */
  const carried = (name: string, tip: string) =>
    Effect.gen(function* () {
      const [last] = yield* git.history(tip, name, 1);
      const { by } = readSave(last?.message ?? "");
      const mate = yield* options.mate;
      const files = yield* git.filesAt(tip, name);
      const manifest = files.get(MANIFEST_FILE);
      const called =
        (manifest === undefined ? null : readManifest(yield* textOf(manifest)).name) ?? name;
      const first = by[0] ?? mate;
      return {
        called,
        files,
        message: saveMessage({ design: called, screens: "all", record: { by, files: [] } }),
        author: { name: first.name, email: `${first.id}@mate.invalid` },
      };
    });

  /**
   * Puts a design's save in a Draft: joined to its change first, so nothing is pushed for none.
   * Answers why it is not in, in words for a press; null once it is.
   */
  const putInDraft = (
    name: string,
    tip: string,
    main: string,
    draft: DesignDraft,
    remote: DesignRemote,
  ) =>
    Effect.gen(function* () {
      if (draft.head === null) {
        const joined = yield* options.hq.open({ branch: draft.branch, title: draft.title });
        if (joined._tag === "refused") return refusedWords(joined.reason);
        if (joined._tag === "silent") return NO_ANSWER;
        if (!joined.joined) {
          // The Draft closed meanwhile and HQ made a change of its own: nothing is put in it.
          yield* options.hq.close(joined.number);
          return `Draft #${String(draft.number)} is no longer open`;
        }
      }
      const { files, message, author } = yield* carried(name, tip);
      const sha = yield* git.commit({
        name,
        files,
        parents: [draft.head ?? main],
        taking: draft.head === null ? null : main,
        message,
        author,
      });
      const pushed = yield* git.push(remote, sha, draft.branch);
      if (pushed._tag === "refused")
        yield* Effect.logWarning("HQ refused a design in a Draft", {
          design: name,
          draft: draft.number,
          reason: pushed.reason,
        });
      return pushed._tag === "pushed"
        ? null
        : pushed._tag === "refused"
          ? refusedWords(pushed.reason)
          : `Draft #${String(draft.number)} moved on meanwhile: add it again`;
    });

  /**
   * Where one saved design stands to main and to its Draft. A Draft still being worked on takes the
   * newest save here; one handed over or being checked is never touched.
   */
  const place = (
    name: string,
    tracked: ReadonlyMap<string, string>,
    remote: DesignRemote,
    now: DesignChanges,
  ): Effect.Effect<DesignPlace | null, DesignGitError | PlatformError.PlatformError> =>
    Effect.gen(function* () {
      const tip = tracked.get(designBranch(name)) ?? null;
      const main = tracked.get("main") ?? null;
      if (tip === null) return main === null ? null : ({ main: "same" } as const);
      if (main === null || !(yield* git.holdsFiles(main))) return { main: "none" } as const;
      const saved = yield* git.filesAt(tip, name);
      const onMain = yield* git.filesAt(main, name);
      const against = againstMain({
        saved,
        main: onMain,
        everSaved: yield* git.everHeld(tip, name),
        everOnMain: onMain.size === 0 ? NO_CONTENTS : yield* git.everHeld(main, name),
      });
      const landing = now.landings.find(({ branch }) =>
        branch.startsWith(`${LANDING_BRANCHES}${name}-`),
      );
      const found = against === "same" ? null : yield* draftOf(name, now.drafts, main);
      const at = { main: against, ...(landing === undefined ? {} : { landing: landing.number }) };
      if (found === null) return at;
      const { draft, held } = found;
      const told = (holds: boolean, newer: boolean): DesignPlace => ({
        ...at,
        draft: { number: draft.number, title: draft.title, holds, newer },
      });
      if (held !== null && !held.mainMoved && sameFiles(held.files, saved))
        return told(true, false);
      const standing = yield* options.hq.standing(draft);
      if (standing === "working" && (yield* putInDraft(name, tip, main, draft, remote)) === null)
        return told(true, false);
      return told(held !== null, true);
    });

  /** Reads the Mate's changes at HQ and brings in the branches of Drafts that hold setup files. */
  const readChanges = (remote: DesignRemote) =>
    Effect.gen(function* () {
      const now = yield* options.hq.changes;
      if (now === null) return null;
      const known = yield* git.tracked;
      const moved = now.drafts.filter(
        ({ branch, head }) => head !== null && known.get(branch) !== head,
      );
      yield* git.fetch(
        remote,
        moved.map(({ branch }) => branch),
      );
      // A push HQ heard after it answered is taken as it stands here.
      const heads = yield* git.tracked;
      return {
        ...now,
        drafts: now.drafts.map((draft) =>
          draft.head === null ? draft : { ...draft, head: heads.get(draft.branch) ?? draft.head },
        ),
      };
    });

  /** Whether the repository has been opened since this server started. */
  let opened = false;

  /** Places the designs a pass touched, and all of them where main or the Mate's changes moved. */
  const placeAll = (remote: DesignRemote, due: ReadonlyArray<string>, looking: boolean) =>
    Effect.gen(function* () {
      const before = changes;
      if (looking || due.length > 0) changes = (yield* readChanges(remote)) ?? changes;
      if (changes === null) return;
      const moved = sameChanges(before, changes) ? due : [...standings.keys()];
      const tracked = yield* git.tracked;
      for (const name of new Set(moved)) {
        const saved = standings.get(name);
        if (saved?._tag !== "saved") continue;
        const now = yield* place(name, tracked, remote, changes);
        if (now === null) places.delete(name);
        else places.set(name, now);
        const { place: _before, ...plain } = saved;
        yield* setStanding(name, plain);
      }
    }).pipe(
      Effect.catchTags({
        // Where it stands is asked again at the next look; the save itself is done.
        DesignGitError: (error) =>
          error.kind === "broken"
            ? Effect.fail(error)
            : Effect.logWarning("Where the project's designs stand could not be read", {
                cause: error,
              }),
      }),
    );

  const pass = (looking: boolean) =>
    Effect.gen(function* () {
      if (!opened) {
        yield* git.open;
        opened = true;
      }
      const folderLost = !(yield* fs.exists(designs));
      yield* fs.makeDirectory(designs, { recursive: true });
      let remote = yield* options.remote(false);
      const looked = (at: DesignRemoteRead) =>
        at._tag === "none"
          ? Effect.succeed(at)
          : look(at.remote).pipe(
              Effect.as(at),
              Effect.catchTags({
                DesignGitError: (error) =>
                  error.kind === "broken"
                    ? Effect.fail(error)
                    : error.kind === "denied"
                      ? Effect.succeed("denied" as const)
                      : Effect.succeed({ _tag: "none", why: "no-answer" } as const),
              }),
            );
      if (looking) {
        let answer = yield* looked(remote);
        // The key or the project may have changed: read again, once.
        if (answer === "denied") answer = yield* looked(yield* options.remote(true));
        remote = answer === "denied" ? { _tag: "none", why: "no-answer" } : answer;
      }

      const names = Effect.gen(function* () {
        const tracked = yield* git.tracked;
        const main = tracked.get("main");
        return {
          tracked,
          names: new Set(
            [
              ...[...tracked.keys()].flatMap((branch) =>
                branch.startsWith(DESIGN_BRANCHES) ? [branch.slice(DESIGN_BRANCHES.length)] : [],
              ),
              ...(main === undefined ? [] : yield* git.namesAt(main)),
              ...(yield* fs.readDirectory(designs)),
            ].filter(isDesignName),
          ),
        };
      });
      const found = yield* names;
      const due = [...found.names].filter(
        (name) => touchedAll || touchedNames.has(name) || standings.get(name)?._tag === "waiting",
      );
      touchedAll = false;
      touchedNames.clear();
      let waiting = false;
      for (const name of due) {
        let { tracked } = found;
        for (let tries = 0; ; tries++) {
          const outcome: Outcome = yield* settle(name, tracked, remote, folderLost).pipe(
            Effect.catchTags({
              DesignGitError: (error) =>
                error.kind === "broken"
                  ? Effect.fail(error)
                  : Effect.succeed<Outcome>({
                      _tag: "settled",
                      saved: { _tag: "waiting", why: "no-answer" },
                    }),
            }),
          );
          if (outcome._tag === "settled") {
            yield* setStanding(name, outcome.saved);
            waiting ||= outcome.saved?._tag === "waiting";
            break;
          }
          if (tries === MERGE_TRIES) {
            // Drawn on without a pause, here or elsewhere: the next look takes it up.
            touchedNames.add(name);
            waiting = true;
            break;
          }
          if (outcome.look && remote._tag === "remote") {
            yield* look(remote.remote).pipe(
              Effect.catchTags({
                DesignGitError: (error) =>
                  error.kind === "broken" ? Effect.fail(error) : Effect.void,
              }),
            );
            tracked = yield* git.tracked;
          }
        }
      }
      if (remote._tag === "remote") yield* placeAll(remote.remote, due, looking);
      for (const name of standings.keys())
        if (!found.names.has(name)) yield* setStanding(name, null);
      yield* watchAll;
      unsaved = waiting;
      retryMs = waiting ? Math.min(retryMs * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS;
    });

  /**
   * Watches the designs' folder and every folder in it: an agent writes while nobody looks. What
   * was written before a watch stood fires none, so each folder is then compared with what it was
   * settled as, and one that moved on is settled again.
   */
  const watchAll = Effect.gen(function* () {
    const folders: Array<string> = [designs];
    const names = (yield* fs.readDirectory(designs)).filter(isDesignName);
    for (const name of names) {
      const held = yield* readFolder(folderOf(name));
      if (held !== null) folders.push(...held.folders);
    }
    watches.set(folders);
    for (const name of new Set([...names, ...settledAs.keys()])) {
      const held = yield* readFolder(folderOf(name));
      if (sameFiles(held?.files ?? NO_FILES, settledAs.get(name) ?? NO_FILES)) continue;
      touchedNames.add(name);
      changedAt ??= yield* Clock.currentTimeMillis;
      Queue.offerUnsafe(woken, undefined);
    }
  });

  const one = yield* Semaphore.make(1);
  /** One pass at a time. A repository git no longer reads is made again, and the pass with it. */
  const run = (looking: boolean) =>
    one.withPermits(1)(
      pass(looking).pipe(
        Effect.catchTags({
          DesignGitError: (error) =>
            Effect.logWarning("The project's designs are read from HQ again", {
              cause: error,
            }).pipe(Effect.andThen(git.remake), Effect.andThen(pass(true))),
        }),
      ),
    );
  const guarded = (looking: boolean) =>
    run(looking).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("The project's designs could not be kept in step", { cause }).pipe(
          Effect.andThen(
            Effect.sync(() => {
              touchedAll = true;
              unsaved = true;
              retryMs = Math.min(retryMs * 2, RETRY_LONGEST_MS);
            }),
          ),
        ),
      ),
    );

  /** Waits for a sitting to pause: a save of half a drawing helps nobody. */
  const stillness = Effect.gen(function* () {
    const from = yield* Clock.currentTimeMillis;
    while (changedAt !== null) {
      const now = yield* Clock.currentTimeMillis;
      const quietAt = changedAt + SETTLES_AFTER_MS;
      const due = Math.min(quietAt, from + SAVED_WITHIN_MS);
      if (now >= due) return;
      yield* Effect.sleep(Duration.millis(due - now));
    }
  });

  const notNow = (message: string) => new DesignError({ failure: "not_now", message });
  /** A press needs HQ now: its repository, its branches and the Mate's changes read afresh. */
  const ready = (name: string) =>
    Effect.gen(function* () {
      touchedNames.add(name);
      yield* pass(true);
      const read = yield* options.remote(false);
      const saved = standings.get(name);
      const now = changes;
      const tracked = yield* git.tracked;
      const tip = tracked.get(designBranch(name));
      const main = tracked.get("main");
      if (saved?._tag === "waiting" && saved.answer !== undefined)
        return yield* notNow(refusedWords(saved.answer));
      if (read._tag === "none" || saved?._tag !== "saved" || tip === undefined || now === null)
        return yield* notNow(NO_ANSWER);
      if (main === undefined || !(yield* git.holdsFiles(main)))
        return yield* notNow("The project is not set up yet: the design merges once it is");
      return { remote: read.remote, tip, main, now, place: saved.place };
    });
  const pressed = <A>(
    press: Effect.Effect<A, DesignError | DesignGitError | PlatformError.PlatformError>,
  ) =>
    press.pipe(
      Effect.catchTags({
        DesignGitError: (cause) =>
          Effect.logWarning("A design could not be taken further", { cause }).pipe(
            Effect.andThen(Effect.fail(notNow(NO_ANSWER))),
          ),
        PlatformError: (cause) =>
          Effect.logWarning("A design could not be taken further", { cause }).pipe(
            Effect.andThen(Effect.fail(notNow("The design could not be read"))),
          ),
      }),
    );

  /** A design's change opened at HQ: where it went, or what main will hold once HQ merged it. */
  type Opened =
    | DesignCarried
    | {
        readonly _tag: "opened";
        readonly number: number;
        readonly files: DesignFiles;
        readonly remote: DesignRemote;
      };
  const openLanding = (name: string): Effect.Effect<Opened, DesignError> =>
    pressed(
      Effect.gen(function* (): Effect.fn.Return<
        Opened,
        DesignError | DesignGitError | PlatformError.PlatformError
      > {
        const { remote, tip, main, now, place: at } = yield* ready(name);
        if (at?.draft?.holds === true)
          return yield* notNow(`It merges with Draft #${String(at.draft.number)}`);
        if (at?.main === "same") return { _tag: "in-main" };
        if (at?.main === "behind" || at?.main === "apart")
          return yield* notNow("The merged one is newer: bring it in first");
        const { called, files, message, author } = yield* carried(name, tip);
        const branch = `${LANDING_BRANCHES}${name}-${tip.slice(0, 10)}`;
        // Pressed again for the same save: its branch stands, and HQ answers its open change.
        if (!now.landings.some((landing) => landing.branch === branch)) {
          const sha = yield* git.commit({ name, files, parents: [main], message, author });
          const pushed = yield* git.push(remote, sha, branch);
          if (pushed._tag === "refused") return yield* notNow(refusedWords(pushed.reason));
        }
        const opened = yield* options.hq.open({ branch, title: `Design: ${called}` });
        if (opened._tag !== "opened") {
          yield* Effect.logWarning("HQ opened no change for a design", { design: name, opened });
          return yield* notNow(opened._tag === "refused" ? refusedWords(opened.reason) : NO_ANSWER);
        }
        if (opened.joined) {
          // On a task HQ keeps every opening on the task's Draft: the design goes in with it.
          const draft = (yield* readChanges(remote))?.drafts.find(
            ({ number }) => number === opened.number,
          );
          if (draft === undefined) return yield* notNow(NO_ANSWER);
          const why = yield* putInDraft(name, tip, main, draft, remote);
          if (why !== null) return yield* notNow(why);
          touchedNames.add(name);
          yield* pass(true);
          return { _tag: "in-draft", number: opened.number };
        }
        return { _tag: "opened", number: opened.number, files, remote };
      }),
    );

  /** HQ merges such a change within seconds: a press waits for it, holding up no other save. */
  const merge = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    Effect.gen(function* () {
      const opened = yield* one.withPermits(1)(openLanding(name));
      if (opened._tag !== "opened") return opened;
      const { number, files, remote } = opened;
      const until = (yield* Clock.currentTimeMillis) + LANDS_WITHIN_MS;
      const lands = pressed(
        Effect.gen(function* () {
          yield* look(remote);
          const head = (yield* git.tracked).get("main");
          const landed = head !== undefined && sameFiles(yield* git.filesAt(head, name), files);
          if (landed) yield* pass(true);
          return landed;
        }),
      );
      while ((yield* Clock.currentTimeMillis) < until) {
        yield* Effect.sleep(LANDING_LOOK);
        if (yield* one.withPermits(1)(lands)) return { _tag: "in-main" } as const;
      }
      touchedNames.add(name);
      yield* guarded(true);
      return { _tag: "landing", number } as const;
    });

  const addToDraft = (name: string): Effect.Effect<DesignCarried, DesignError> =>
    pressed(
      Effect.gen(function* (): Effect.fn.Return<
        DesignCarried,
        DesignError | DesignGitError | PlatformError.PlatformError
      > {
        const { remote, tip, main, now } = yield* ready(name);
        const found = yield* draftOf(name, now.drafts, main);
        if (found === null) return yield* notNow("Its Draft is no longer open");
        const { draft } = found;
        const standing = yield* options.hq.standing(draft);
        if (standing === null) return yield* notNow(NO_ANSWER);
        if (standing === "checking")
          return yield* notNow(`Draft #${String(draft.number)} is being checked: add it after`);
        const why = yield* putInDraft(name, tip, main, draft, remote);
        if (why !== null) return yield* notNow(why);
        // A Draft handed over stays the person's to review; one still worked on is its Mate's.
        if (standing === "handed" && !(yield* options.hq.handOverAgain(draft)))
          yield* Effect.logWarning("A Draft that took a design was not handed over again", {
            draft: draft.number,
          });
        touchedNames.add(name);
        yield* pass(true);
        return { _tag: "in-draft", number: draft.number };
      }),
    );

  const started = yield* Deferred.make<void>();
  const loop = Effect.gen(function* () {
    yield* Deferred.await(started);
    yield* guarded(true);
    while (true) {
      const wait =
        lookers > 0 ? LOOKS_EVERY : unsaved ? Duration.millis(retryMs) : Duration.infinity;
      const woke = yield* Queue.take(woken).pipe(Effect.timeoutOption(wait));
      const looking = lookWanted || Option.isNone(woke) || unsaved;
      lookWanted = false;
      if (!looking) yield* stillness;
      changedAt = null;
      yield* guarded(looking);
    }
  });
  yield* Effect.forkScoped(loop);
  // Work a restart left unsaved is saved without waiting for somebody to open the designs.
  if (yield* fs.exists(designs)) yield* Deferred.succeed(started, undefined);

  return {
    /** The designs' folder made and kept in step from now on. */
    ready: Effect.gen(function* () {
      yield* fs.makeDirectory(designs, { recursive: true });
      yield* Deferred.succeed(started, undefined);
    }),
    /** While held, what other Mates save comes in by itself. */
    looking: Effect.acquireRelease(
      Effect.sync(() => {
        lookers++;
        lookWanted = true;
        Queue.offerUnsafe(woken, undefined);
      }),
      () =>
        Effect.sync(() => {
          lookers--;
        }),
    ),
    /** Takes a design into main: a change of its own, which HQ merges by itself. */
    merge,
    /** Puts the newest save in the Draft the design goes with, and hands that over again. */
    addToDraft: (name: string) => one.withPermits(1)(addToDraft(name)),
    /**
     * A conversation draws this design now, on its canvas or by a tool call. `wrote` false: the call
     * named it and may only have read it, so it counts where the folder moved since the last pass.
     */
    drawingIn: (name: string, conversation: string, wrote: boolean) =>
      Effect.sync(() => {
        if (wrote || touchedNames.has(name)) drawnIn.set(name, conversation);
      }),
    /** A person wrote `files` of a design by hand; the rest that changes is the Mate's. */
    drew: (name: string, by: DesignBy, files: ReadonlyMap<string, Uint8Array>) =>
      Effect.sync(() => {
        const held = drawn.get(name) ?? { people: new Map(), files: new Map() };
        const next = { people: new Map(held.people).set(by.id, by), files: new Map(held.files) };
        for (const [file, bytes] of files) next.files.set(file, contentId(bytes));
        drawn.set(name, next);
      }),
    /** Saves a design now, rather than once it settles; answers where it stands then. */
    saveNow: (name: string) =>
      Effect.gen(function* () {
        touchedNames.add(name);
        yield* guarded(true);
        return standings.get(name);
      }),
    /** Where a design of the project stands; undefined before the first look at it. */
    standing: (name: string): DesignSaved | undefined => standings.get(name),
    changes: Stream.fromPubSub(told),
  };
});

export type ProjectDesigns = Effect.Success<ReturnType<typeof make>>;
