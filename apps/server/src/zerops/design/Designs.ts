// @effect-diagnostics nodeBuiltinImport:off
/**
 * Designs: the folders `design/<name>` of the Mate's working copies, streamed to the canvas as
 * they change on disk and written all or none on its edits. The files are the only record: the
 * service keeps what it last read only to send what changed.
 *
 * A change made through a mount fires a watch (inotify); one made on the service itself (git over
 * SSH, a command there) fires none, so every watched design is read again at each end of an
 * agent's tool call and turn. One watch per design however many viewers, closed with the last.
 * Every read of a working copy is bounded: a mount whose service sleeps holds back nothing else.
 *
 * @module Designs
 */
import * as NodeFS from "node:fs";

import {
  DESIGN_ASSET_MAX_BYTES,
  DESIGN_FILE_MAX_BYTES,
  DesignError,
  type DesignAsset,
  type DesignEvent,
  type DesignFile,
  type DesignFileEdit,
  type DesignList,
  type DesignPutAssetInput,
  type DesignSummary,
  type DesignWriteInput,
  type DesignWriteResult,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as RcMap from "effect/RcMap";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import { HttpServer } from "effect/http";

import { signFolderAddress } from "../../assets/AssetAccess.ts";
import { AssetSigningKey } from "../../assets/AssetSigningKey.ts";
import { resolveListeningPort } from "../../startupAccess.ts";
import {
  designFileKind,
  MANIFEST_FILE,
  placeScreens,
  readManifest,
  writeManifest,
} from "@t3tools/shared/design/format";
import { readScreen } from "@t3tools/shared/design/tree";

import { ServerConfig } from "../../config.ts";
import { ProviderRuntimeEventBus } from "../../spi/ProviderRuntimeEventBus.ts";
import { isZeropsEnvironment } from "../ZeropsEnvironment.ts";
import { ZEROPS_WORKSPACE_ROOT, ZeropsRepositorySource } from "../ZeropsRepositorySource.ts";
import {
  DESIGNS_FOLDER,
  freeAssetName,
  isDesignFileName,
  isDesignTextFile,
  parseDesignPath,
  revisionOf,
  sniffAsset,
  DESIGN_ROUTE_PREFIX,
} from "./designFiles.ts";
import {
  type DesignState,
  diffDesign,
  EMPTY_DESIGN,
  readDesign as readDesignWith,
} from "./designRead.ts";

/** How long one read of a working copy may take before it counts as asleep. */
const READ_BOUND = Duration.seconds(5);
/**
 * A design's signed address is good for one to two of these: the same within one, so a page's
 * pictures keep their address, and sent again fresh at its end to every viewer.
 */
const ADDRESS_PERIOD_MS = 60 * 60 * 1000;

export interface DesignsOptions {
  /** What design paths are relative to; canonical. */
  readonly root: string;
  /** The working copies a design may live in, relative to `root`; `""` is `root` itself. */
  readonly copies: Effect.Effect<ReadonlyArray<string>>;
  /** Each end of an agent's tool call or turn: changes made on a service fire no watch. */
  readonly settled: Stream.Stream<unknown>;
  /** The guide's address inside the container, on the port the server really listens on. */
  readonly guide: Effect.Effect<string>;
}

/** A design as the local pages read it once: its files and where its pictures load from. */
export interface DesignRead {
  readonly path: string;
  readonly state: DesignState;
  /** `<prefix><file>` opens a picture, font or other file of the design. */
  readonly prefix: string;
}

export interface DesignsShape {
  /** Every design in the working copies, whole at each change. */
  readonly list: Stream.Stream<DesignList>;
  /** One design: first whole, then only what changed. */
  readonly subscribe: (path: string) => Stream.Stream<DesignEvent, DesignError>;
  readonly write: (input: DesignWriteInput) => Effect.Effect<DesignWriteResult, DesignError>;
  readonly putAsset: (
    input: DesignPutAssetInput,
  ) => Effect.Effect<{ readonly file: string }, DesignError>;
  readonly read: (path: string) => Effect.Effect<DesignRead, DesignError>;
}

export class Designs extends Context.Service<Designs, DesignsShape>()("t3/zerops/design/Designs") {}

/** Whether a file's words read as JSON: a design.json half written by its writer does not. */
const readsAsJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

const failure = (failure: DesignError["failure"], message: string) =>
  new DesignError({ failure, message });

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

/** `assets/hero image.png` → `assets/hero%20image.png`: each segment encoded, the slashes kept. */
const encodeFile = (file: string) => file.split("/").map(encodeURIComponent).join("/");

const assetsOf = (state: DesignState, prefix: string): ReadonlyArray<DesignAsset> =>
  [...state.assets].map(([file, revision]) => ({
    file,
    revision,
    url: `${prefix}${encodeFile(file)}`,
  }));

const snapshotOf = (path: string, state: DesignState, prefix: string): DesignEvent => ({
  _tag: "snapshot",
  path,
  files: [...state.files.values()],
  assets: assetsOf(state, prefix),
  skipped: state.skipped,
});

const sameList = (a: DesignList, b: DesignList): boolean =>
  a.guide === b.guide &&
  a.copies.length === b.copies.length &&
  a.copies.every((copy, index) => copy === b.copies[index]) &&
  a.designs.length === b.designs.length &&
  a.designs.every((design, index) => {
    const other = b.designs[index]!;
    return (
      design.path === other.path &&
      design.name === other.name &&
      design.screens === other.screens &&
      design.changedAt === other.changedAt
    );
  });

/** Closes watches it no longer wants and arms the new ones; each change offers `changed`. */
const makeWatches = (changed: () => void) => {
  const open = new Map<string, NodeFS.FSWatcher>();
  return {
    set: (folders: ReadonlyArray<string>) => {
      const wanted = new Set(folders);
      for (const [folder, watcher] of open) {
        if (wanted.has(folder)) continue;
        watcher.close();
        open.delete(folder);
      }
      for (const folder of wanted) {
        if (open.has(folder)) continue;
        try {
          const watcher = NodeFS.watch(folder, changed).on("error", () => {
            watcher.close();
            open.delete(folder);
            changed();
          });
          open.set(folder, watcher);
        } catch {
          // Gone between its read and its watch: the next read says so.
        }
      }
    },
    close: () => {
      for (const watcher of open.values()) watcher.close();
      open.clear();
    },
  };
};

export const make = Effect.fn("Designs.make")(function* (options: DesignsOptions) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const scope = yield* Effect.scope;
  const signingKey = yield* AssetSigningKey;
  const root = options.root;
  const readDesign = (folder: string, previous: DesignState) =>
    readDesignWith(folder, previous).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.provideService(Path.Path, path),
    );

  /** One write or read at a time per design, whoever asks. */
  const locks = new Map<string, Semaphore.Semaphore>();
  const lockOf = (folder: string) => {
    let lock = locks.get(folder);
    if (lock === undefined) {
      lock = Semaphore.makeUnsafe(1);
      locks.set(folder, lock);
    }
    return lock;
  };

  /**
   * A read bounded by `READ_BOUND`. One still running past it is left to finish on its own and no
   * second is started beside it: none until it returns.
   */
  const running = new Set<string>();
  const bounded = <A, E>(key: string, effect: Effect.Effect<A, E>) =>
    Effect.suspend(() => {
      if (running.has(key)) return Effect.succeed(Option.none<A>());
      running.add(key);
      return effect.pipe(
        Effect.ensuring(Effect.sync(() => running.delete(key))),
        Effect.forkIn(scope),
        Effect.flatMap((fiber) => Fiber.join(fiber).pipe(Effect.timeoutOption(READ_BOUND))),
        Effect.tap((read) =>
          Option.isNone(read)
            ? Effect.logWarning("A design's working copy did not answer in time", {
                folder: path.relative(root, key),
              })
            : Effect.void,
        ),
      );
    });

  /** The design a path names: its folder, canonical where it exists, and whether it does. */
  const locate = (designPath: string) =>
    Effect.gen(function* () {
      const parsed = parseDesignPath(designPath);
      if (parsed === null) return yield* failure("outside_workspace", "Not a design's folder");
      if (!(yield* options.copies).includes(parsed.copy))
        return yield* failure("not_found", "No working copy holds this design");
      const copy = yield* fs
        .realPath(path.join(root, parsed.copy))
        .pipe(Effect.mapError(() => failure("not_found", "The working copy is not there")));
      if (copy !== root && !copy.startsWith(`${root}/`))
        return yield* failure("outside_workspace", "The working copy leads out of the workspace");
      const lexical = path.join(copy, DESIGNS_FOLDER, parsed.name);
      const real = yield* fs.realPath(lexical).pipe(
        Effect.map(Option.some),
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error)
              ? Effect.succeed(Option.none<string>())
              : Effect.fail(failure("unreadable", "The design's folder could not be read")),
        }),
      );
      if (Option.isNone(real)) return { folder: lexical, exists: false };
      if (!real.value.startsWith(`${copy}/`))
        return yield* failure("outside_workspace", "The design's folder leads out of its copy");
      return { folder: real.value, exists: true };
    }).pipe(
      Effect.timeoutOrElse({
        duration: READ_BOUND,
        orElse: () => Effect.fail(failure("unreadable", "The working copy did not answer")),
      }),
    );

  const addressOf = (folder: string) =>
    Effect.gen(function* () {
      const period = Math.floor((yield* Clock.currentTimeMillis) / ADDRESS_PERIOD_MS);
      const prefix = yield* signFolderAddress({
        workspaceRoot: root,
        folder: path.relative(root, folder),
        expiresAt: (period + 2) * ADDRESS_PERIOD_MS,
      }).pipe(
        Effect.provideService(AssetSigningKey, signingKey),
        Effect.mapError(() => failure("unreadable", "The design's pictures could not be signed")),
      );
      return { prefix, renewAt: (period + 1) * ADDRESS_PERIOD_MS };
    });

  /**
   * Each design watched now, by its folder: what a tool call's end reads again, and what a write
   * tells its viewers itself, under the design's lock, before the write answers.
   */
  const watched = new Map<
    string,
    {
      readonly changes: Queue.Queue<void>;
      readonly wrote: (
        files: ReadonlyArray<DesignFile>,
        removed: ReadonlyArray<string>,
      ) => Effect.Effect<void>;
    }
  >();
  let listChanged: Queue.Queue<void> | undefined;
  const poke = (folder: string) =>
    Effect.sync(() => {
      const design = watched.get(folder);
      if (design !== undefined) Queue.offerUnsafe(design.changes, undefined);
      if (listChanged !== undefined) Queue.offerUnsafe(listChanged, undefined);
    });

  /** One design's watch, read and viewers; lives while one viewer does. */
  const openDesign = (folder: string) =>
    Effect.gen(function* () {
      const designPath = path.relative(root, folder);
      const lock = lockOf(folder);
      const events = yield* PubSub.unbounded<DesignEvent>();
      const changes = yield* Queue.sliding<void>(1);
      const watches = makeWatches(() => {
        Queue.offerUnsafe(changes, undefined);
      });
      yield* Effect.addFinalizer(() => Effect.sync(watches.close));
      // Armed before the first read, so a change made during it is read again; the folders above
      // see the design go, and come or come back.
      const above = [path.dirname(folder), path.dirname(path.dirname(folder))];
      watches.set([folder, ...above]);
      const first = yield* bounded(folder, readDesign(folder, EMPTY_DESIGN)).pipe(
        Effect.mapError(() => failure("unreadable", "The design could not be read")),
      );
      if (Option.isNone(first))
        return yield* failure("unreadable", "The design's working copy did not answer");
      /** Null while the folder is not there: its viewers have `gone` and wait for it. */
      let state: DesignState | null = first.value;
      let address = yield* addressOf(folder);
      if (state !== null) watches.set([...state.folders, ...above]);

      /** Where this server last put each screen: a place an agent's design.json dropped comes back. */
      const placedHere = new Map<string, { x: number; y: number }>();

      /**
       * A screen's place is one fact, in design.json, the same for everyone and after every
       * reload: the first time a screen stands without one, this server, its one writer, writes
       * it, after the placed ones. A design.json that does not read as JSON is being written:
       * it is left to its writer, and read again at its next change.
       */
      const placeArrivals = Effect.gen(function* () {
        if (state === null) return;
        const manifestFile = state.files.get(MANIFEST_FILE);
        if (manifestFile !== undefined && !readsAsJson(manifestFile.text)) return;
        const manifest = readManifest(manifestFile?.text ?? null);
        const screens = [...state.files.values()]
          .filter((file) => designFileKind(file.file) === "screen")
          .toSorted((a, b) => a.file.localeCompare(b.file));
        const unplaced = screens.filter((file) => manifest.places[file.file] === undefined);
        if (unplaced.length === 0) return;
        const placed = placeScreens({
          screens: screens.map((file) => ({ file: file.file, head: readScreen(file.text).head })),
          manifest,
          held: placedHere,
        });
        const places: Record<string, { x: number; y: number }> = { ...manifest.places };
        for (const file of unplaced) {
          const box = placed.get(file.file);
          if (box === undefined) continue;
          places[file.file] = { x: Math.round(box.x), y: Math.round(box.y) };
          placedHere.set(file.file, places[file.file]!);
        }
        const text = writeManifest(manifestFile?.text ?? null, { ...manifest, places });
        const result = yield* applyEdits(folder, [
          { file: MANIFEST_FILE, base: manifestFile?.revision ?? null, text },
        ]);
        // Someone wrote design.json first: its change is read, and the places follow it then.
        if (result._tag !== "written") return;
        const before = state;
        const files = new Map(before.files);
        for (const file of result.files) files.set(file.file, file);
        state = { ...before, files };
        yield* PubSub.publish(events, {
          _tag: "changed",
          files: result.files,
          assets: [],
          removed: [],
        });
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A design's new screens could not be placed", {
            design: designPath,
            cause,
          }),
        ),
      );

      const refresh = Effect.gen(function* () {
        const read = yield* bounded(folder, readDesign(folder, state ?? EMPTY_DESIGN)).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("A design could not be read", { design: designPath, cause }).pipe(
              Effect.as(Option.none()),
            ),
          ),
        );
        if (Option.isNone(read)) return;
        const next = read.value;
        if (next === null) {
          if (state !== null) yield* PubSub.publish(events, { _tag: "gone" });
          state = null;
          watches.set([folder, ...above]);
          return;
        }
        watches.set([...next.folders, ...above]);
        if (state === null) {
          state = next;
          yield* PubSub.publish(events, snapshotOf(designPath, next, address.prefix));
          yield* placeArrivals;
          return;
        }
        const diff = diffDesign(state, next);
        state = next;
        if (diff.files.length === 0 && diff.assets.length === 0 && diff.removed.length === 0)
          return;
        yield* PubSub.publish(events, {
          _tag: "changed",
          files: diff.files,
          assets: assetsOf({ ...next, assets: new Map(diff.assets) }, address.prefix),
          removed: diff.removed,
        });
        yield* placeArrivals;
      });

      // The design as first read places what stands without a place, before any viewer joins.
      yield* lock.withPermits(1)(placeArrivals);

      yield* Queue.take(changes).pipe(
        Effect.andThen(lock.withPermits(1)(refresh)),
        Effect.forever,
        Effect.forkScoped,
      );
      // The pictures' address, signed again before the old one ends, for every viewer at once.
      yield* Effect.gen(function* () {
        const now = yield* Clock.currentTimeMillis;
        yield* Effect.sleep(Duration.millis(Math.max(0, address.renewAt - now)));
        yield* lock.withPermits(1)(
          Effect.gen(function* () {
            address = yield* addressOf(folder);
            if (state === null || state.assets.size === 0) return;
            yield* PubSub.publish(events, {
              _tag: "changed",
              files: [],
              assets: assetsOf(state, address.prefix),
              removed: [],
            });
          }),
        );
      }).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning("A design's pictures could not be signed again", { cause }),
        ),
        Effect.forever,
        Effect.forkScoped,
      );

      watched.set(folder, {
        changes,
        // What a write put down is sent as written and counted as sent: a read from before it
        // cannot follow its answer, and a later change back is a change again.
        wrote: (files, removed) =>
          state === null
            ? refresh
            : Effect.gen(function* () {
                const before = state!;
                const next = new Map(before.files);
                for (const file of files) next.set(file.file, file);
                for (const file of removed) next.delete(file);
                state = { ...before, files: next };
                yield* PubSub.publish(events, {
                  _tag: "changed",
                  files,
                  assets: [],
                  removed: removed.filter((file) => before.files.has(file)),
                });
              }),
      });
      yield* Effect.addFinalizer(() => Effect.sync(() => watched.delete(folder)));

      return {
        /** The design whole as it stands, then each change: taken together under its lock. */
        join: lock.withPermits(1)(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(events);
            const first: DesignEvent =
              state === null ? { _tag: "gone" } : snapshotOf(designPath, state, address.prefix);
            return Stream.concat(Stream.make(first), Stream.fromSubscription(subscription));
          }),
        ),
      };
    });

  const designs = yield* RcMap.make({ lookup: openDesign });

  /** The designs of one working copy (canonical): a folder with a manifest or a screen. */
  const listCopy = (copy: string) =>
    Effect.gen(function* () {
      const folder = path.join(copy, DESIGNS_FOLDER);
      const names = yield* fs.readDirectory(folder).pipe(
        Effect.catchTags({
          PlatformError: (error) =>
            isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
        }),
      );
      const summaries: Array<DesignSummary> = [];
      const folders = [copy, folder];
      for (const name of names.toSorted()) {
        const design = path.join(folder, name);
        const designPath = path.relative(root, design);
        if (parseDesignPath(designPath) === null) continue;
        const info = yield* fs.stat(design).pipe(Effect.option);
        if (Option.isNone(info) || info.value.type !== "Directory") continue;
        // A design that does not answer fails the copy's read, which keeps its last list.
        const entries = yield* fs.readDirectory(design).pipe(
          Effect.catchTags({
            PlatformError: (error) =>
              isNotFound(error) ? Effect.succeed<ReadonlyArray<string>>([]) : Effect.fail(error),
          }),
        );
        const screens = entries.filter((entry) => designFileKind(entry) === "screen");
        if (screens.length === 0 && !entries.includes("design.json")) continue;
        folders.push(design);
        let newest = 0;
        for (const entry of entries) {
          if (!isDesignFileName(entry)) continue;
          const stat = yield* fs.stat(path.join(design, entry)).pipe(Effect.option);
          if (Option.isSome(stat) && stat.value.type === "File")
            newest = Math.max(
              newest,
              Option.match(stat.value.mtime, { onNone: () => 0, onSome: (date) => date.getTime() }),
            );
        }
        const manifest = entries.includes("design.json")
          ? yield* fs.readFileString(path.join(design, "design.json")).pipe(
              Effect.catchTags({
                PlatformError: (error) =>
                  isNotFound(error) ? Effect.succeed(null) : Effect.fail(error),
              }),
            )
          : null;
        summaries.push({
          path: designPath,
          name: readManifest(manifest).name ?? name,
          screens: screens.length,
          changedAt: newest === 0 ? null : DateTime.formatIso(DateTime.makeUnsafe(newest)),
        });
      }
      return { summaries, folders };
    });

  /** The list's one watch and read; lives while one viewer does. */
  const openList = () =>
    Effect.gen(function* () {
      const events = yield* PubSub.unbounded<DesignList>();
      const changes = yield* Queue.sliding<void>(1);
      const lock = yield* Semaphore.make(1);
      const watches = makeWatches(() => {
        Queue.offerUnsafe(changes, undefined);
      });
      yield* Effect.addFinalizer(() => Effect.sync(watches.close));
      /** What each working copy last answered: one asleep keeps its designs in the list. */
      const byCopy = new Map<
        string,
        { summaries: ReadonlyArray<DesignSummary>; folders: ReadonlyArray<string> }
      >();
      let current: DesignList = { designs: [], copies: [], guide: yield* options.guide };

      const refresh = Effect.gen(function* () {
        const copies = yield* options.copies;
        const read = yield* Effect.forEach(
          copies,
          (copy) =>
            Effect.gen(function* () {
              const absolute = path.join(root, copy);
              const answer = yield* Effect.result(bounded(absolute, listCopy(absolute)));
              if (answer._tag === "Success") return [absolute, answer.success] as const;
              yield* Effect.logWarning("A working copy's designs could not be listed", {
                copy,
                cause: answer.failure,
              });
              // Kept as it last answered, like a copy that is asleep.
              return [absolute, Option.none()] as const;
            }),
          { concurrency: "unbounded" },
        );
        for (const [absolute, answer] of read) {
          if (Option.isSome(answer)) byCopy.set(absolute, answer.value);
        }
        const kept = new Set(read.map(([absolute]) => absolute));
        for (const absolute of byCopy.keys()) if (!kept.has(absolute)) byCopy.delete(absolute);
        watches.set([...byCopy.values()].flatMap((copy) => copy.folders));
        const next: DesignList = {
          designs: [...byCopy.values()]
            .flatMap((copy) => copy.summaries)
            .toSorted((a, b) => a.path.localeCompare(b.path)),
          copies,
          guide: current.guide,
        };
        if (sameList(next, current)) return;
        current = next;
        yield* PubSub.publish(events, next);
      });

      yield* refresh;
      yield* Queue.take(changes).pipe(
        Effect.andThen(lock.withPermits(1)(refresh)),
        Effect.forever,
        Effect.forkScoped,
      );
      listChanged = changes;
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          listChanged = undefined;
        }),
      );
      return {
        join: lock.withPermits(1)(
          Effect.gen(function* () {
            const subscription = yield* PubSub.subscribe(events);
            return Stream.concat(Stream.make(current), Stream.fromSubscription(subscription));
          }),
        ),
      };
    });

  const lists = yield* RcMap.make({ lookup: () => openList() });

  // An agent's tool call or turn ended: what it changed on a service fires no watch.
  yield* options.settled.pipe(
    Stream.runForEach(() =>
      Effect.sync(() => {
        for (const design of watched.values()) Queue.offerUnsafe(design.changes, undefined);
        if (listChanged !== undefined) Queue.offerUnsafe(listChanged, undefined);
      }),
    ),
    Effect.forkScoped,
  );

  /**
   * Where `file` of the design in `folder` really is, links followed: refused when it leads out
   * of the folder. A missing tail is taken as written below the nearest folder that exists.
   */
  const fileIn = (folder: string, file: string) =>
    Effect.gen(function* () {
      if (!isDesignFileName(file))
        return yield* failure("outside_workspace", "Not a design file's name");
      const real = (target: string): Effect.Effect<string, DesignError> =>
        fs.realPath(target).pipe(
          Effect.catchTags({
            PlatformError: (error) =>
              isNotFound(error) && path.dirname(target) !== target
                ? Effect.map(real(path.dirname(target)), (parent) =>
                    path.join(parent, path.basename(target)),
                  )
                : Effect.fail(failure("unreadable", "The design's folder could not be read")),
          }),
        );
      const [base, target] = yield* Effect.all([real(folder), real(path.join(folder, file))]);
      if (!target.startsWith(`${base}/`))
        return yield* failure("outside_workspace", "The file leads out of its design");
      return target;
    });

  const readCurrent = (target: string) =>
    fs.readFile(target).pipe(
      Effect.map(Option.some),
      Effect.catchTags({
        PlatformError: (error) =>
          isNotFound(error)
            ? Effect.succeed(Option.none<Uint8Array>())
            : Effect.fail(failure("unreadable", "A design file could not be read")),
      }),
    );

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  /** A file staged beside its target, renamed into place by the commit. */
  const stage = (target: string, bytes: Uint8Array) =>
    Effect.gen(function* () {
      yield* fs.makeDirectory(path.dirname(target), { recursive: true });
      // Hidden, so no read of the design takes it; one a crash left is written over.
      const staged = path.join(path.dirname(target), `.${path.basename(target)}.mate-write`);
      yield* fs.writeFile(staged, bytes, { mode: 0o644 });
      return staged;
    });

  const applyEdits = (folder: string, edits: ReadonlyArray<DesignFileEdit>) =>
    Effect.gen(function* () {
      const planned = yield* Effect.forEach(edits, (edit) =>
        Effect.gen(function* () {
          const target = yield* fileIn(folder, edit.file);
          const before = yield* readCurrent(target);
          return { edit, target, before };
        }),
      );
      const stale = planned.some(({ edit, before }) =>
        edit.base === null
          ? Option.isSome(before)
          : Option.isNone(before) || revisionOf(before.value) !== edit.base,
      );
      if (stale) {
        return {
          _tag: "conflict",
          files: planned.flatMap(({ edit, before }) =>
            Option.isSome(before)
              ? [
                  {
                    file: edit.file,
                    revision: revisionOf(before.value),
                    text: decoder.decode(before.value),
                  },
                ]
              : [],
          ),
          removed: planned.flatMap(({ edit, before }) =>
            Option.isNone(before) ? [edit.file] : [],
          ),
        } satisfies DesignWriteResult;
      }

      // Every new text is staged first: a failure there leaves the design as it was.
      const stagedFiles = new Map<string, string>();
      // Read when it runs: the files staged by then.
      const dropStaged = Effect.suspend(() =>
        Effect.forEach(
          [...stagedFiles.values()],
          (staged) => fs.remove(staged).pipe(Effect.ignore),
          {
            discard: true,
          },
        ),
      );
      const written: Array<DesignFile> = [];
      yield* Effect.forEach(
        planned,
        ({ edit, target }) =>
          edit.text === null
            ? Effect.void
            : Effect.gen(function* () {
                const bytes = encoder.encode(edit.text!);
                stagedFiles.set(target, yield* stage(target, bytes));
                written.push({ file: edit.file, revision: revisionOf(bytes), text: edit.text! });
              }),
        { discard: true },
      ).pipe(
        Effect.catch(() =>
          dropStaged.pipe(
            Effect.andThen(Effect.fail(failure("unwritable", "The design could not be written"))),
          ),
        ),
      );

      // Then each takes its place; one that fails puts back every one before it.
      const done: Array<(typeof planned)[number]> = [];
      for (const step of planned) {
        const staged = stagedFiles.get(step.target);
        const moved = yield* (
          staged !== undefined
            ? fs.rename(staged, step.target)
            : Option.isSome(step.before)
              ? fs.remove(step.target)
              : Effect.void
        ).pipe(Effect.result);
        if (moved._tag === "Success") {
          stagedFiles.delete(step.target);
          done.push(step);
          continue;
        }
        for (const back of done.toReversed()) {
          yield* (
            Option.isSome(back.before)
              ? fs.writeFile(back.target, back.before.value)
              : fs.remove(back.target)
          ).pipe(Effect.ignore);
        }
        yield* dropStaged;
        return yield* failure("unwritable", "The design could not be written");
      }
      return { _tag: "written", files: written } satisfies DesignWriteResult;
    });

  const write = Effect.fn("Designs.write")(function* (input: DesignWriteInput) {
    const files = new Set<string>();
    for (const edit of input.edits) {
      if (!isDesignFileName(edit.file))
        return yield* failure("outside_workspace", "Not a design file's name");
      if (!isDesignTextFile(edit.file) || files.has(edit.file))
        return yield* failure("not_a_design_file", "Only a design's text files are written");
      if (edit.text !== null && encoder.encode(edit.text).length > DESIGN_FILE_MAX_BYTES)
        return yield* failure("too_large", "The file is larger than a design file may be");
      files.add(edit.file);
    }
    const { folder } = yield* locate(input.path);
    const result = yield* lockOf(folder).withPermits(1)(
      Effect.tap(applyEdits(folder, input.edits), (result) =>
        result._tag === "written"
          ? (watched.get(folder)?.wrote(
              result.files,
              input.edits.flatMap((edit) => (edit.text === null ? [edit.file] : [])),
            ) ?? Effect.void)
          : Effect.void,
      ),
    );
    if (result._tag === "written") yield* poke(folder);
    return result;
  });

  const putAsset = Effect.fn("Designs.putAsset")(function* (input: DesignPutAssetInput) {
    if (input.base64.length > Math.ceil(DESIGN_ASSET_MAX_BYTES / 3) * 4 + 4)
      return yield* failure("too_large", "The picture is larger than 10 MB");
    const bytes = Uint8Array.from(Buffer.from(input.base64, "base64"));
    if (bytes.length > DESIGN_ASSET_MAX_BYTES)
      return yield* failure("too_large", "The picture is larger than 10 MB");
    const extension = sniffAsset(bytes);
    if (extension === null)
      return yield* failure("not_a_design_file", "Only pictures and fonts are put in a design");
    const { folder } = yield* locate(input.path);
    const file = yield* lockOf(folder).withPermits(1)(
      Effect.gen(function* () {
        const taken = new Set(
          yield* fs.readDirectory(path.join(folder, "assets")).pipe(
            Effect.catchTags({
              PlatformError: (error) =>
                isNotFound(error)
                  ? Effect.succeed<ReadonlyArray<string>>([])
                  : Effect.fail(failure("unreadable", "The design's pictures could not be read")),
            }),
          ),
        );
        const file = freeAssetName(input.name, extension, (name) =>
          taken.has(name.slice("assets/".length)),
        );
        const target = yield* fileIn(folder, file);
        const staged = yield* stage(target, bytes).pipe(
          Effect.mapError(() => failure("unwritable", "The picture could not be written")),
        );
        yield* fs.rename(staged, target).pipe(
          Effect.tapError(() => fs.remove(staged).pipe(Effect.ignore)),
          Effect.mapError(() => failure("unwritable", "The picture could not be written")),
        );
        return file;
      }),
    );
    yield* poke(folder);
    return { file };
  });

  const subscribe = (designPath: string): Stream.Stream<DesignEvent, DesignError> =>
    Stream.unwrap(
      Effect.gen(function* () {
        const { folder } = yield* locate(designPath);
        const design = yield* RcMap.get(designs, folder);
        return yield* design.join;
      }),
    );

  const list: Stream.Stream<DesignList> = Stream.unwrap(
    Effect.flatMap(RcMap.get(lists, "all"), (hub) => hub.join),
  );

  const read = Effect.fn("Designs.read")(function* (designPath: string) {
    const { folder, exists } = yield* locate(designPath);
    if (!exists) return yield* failure("not_found", "The design is not there");
    const state = yield* bounded(folder, readDesign(folder, EMPTY_DESIGN)).pipe(
      Effect.mapError(() => failure("unreadable", "The design could not be read")),
    );
    if (Option.isNone(state))
      return yield* failure("unreadable", "The design's working copy did not answer");
    if (state.value === null) return yield* failure("not_found", "The design is not there");
    const { prefix } = yield* addressOf(folder);
    return { path: path.relative(root, folder), state: state.value, prefix } satisfies DesignRead;
  });

  return Designs.of({ list, subscribe, write, putAsset, read });
});

/**
 * The live service: designs relative to `/var/www` in a Zerops container, in the server's own
 * folder and every mounted service or lease; elsewhere relative to the server's own folder.
 */
export const layer = Layer.effect(
  Designs,
  Effect.gen(function* () {
    const config = yield* ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const repositories = yield* ZeropsRepositorySource;
    const bus = yield* ProviderRuntimeEventBus;
    const zerops = isZeropsEnvironment(config);
    // Canonical where the disk can say; as configured where it cannot, rather than no designs.
    const canonical = (folder: string) =>
      fs.realPath(folder).pipe(Effect.catchTags({ PlatformError: () => Effect.succeed(folder) }));
    const root = yield* canonical(zerops ? ZEROPS_WORKSPACE_ROOT : config.cwd);
    const own = yield* canonical(config.cwd);
    const ownCopy =
      own === root ? [""] : own.startsWith(`${root}/`) ? [path.relative(root, own)] : [];
    const copies = Effect.map(repositories.list, (outcome) => [
      ...ownCopy,
      ...(outcome._tag === "available"
        ? outcome.repositories.map((repository) => path.relative(root, repository.mountPath))
        : []),
    ]);
    const settled = bus.events.pipe(
      Stream.filter((event) => event.type === "item.completed" || event.type === "turn.completed"),
    );
    const server = yield* HttpServer.HttpServer;
    const guide = Effect.sync(
      () =>
        `http://127.0.0.1:${resolveListeningPort(server.address, config.port)}${DESIGN_ROUTE_PREFIX}guide`,
    );
    return yield* make({ root, copies, settled, guide });
  }),
);
