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

import type { DesignBy, DesignError, DesignSaved } from "@t3tools/contracts";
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
import {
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

const NO_FILES: DesignFiles = new Map();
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
            if ((yield* disk.write(folder, edits))._tag === "conflict") return null;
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
      const sha = yield* git.commit({
        name,
        files: merged,
        parents: tip === null ? [] : [tip],
        message: saveMessage({ design: called ?? name, screens, record }),
        author: { name: first.name, email: `${first.id}@mate.invalid` },
      });
      const pushed = yield* git.push(remote.remote, sha, designBranch(name));
      if (pushed._tag === "behind") return { _tag: "again", look: true } as const;
      if (pushed._tag === "refused") {
        yield* Effect.logWarning("HQ refused a design's save", {
          design: name,
          reason: pushed.reason,
        });
        return { _tag: "settled", saved: { _tag: "waiting", why: "refused" } } as const;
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

  /** Whether the repository has been opened since this server started. */
  let opened = false;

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
