// @effect-diagnostics nodeBuiltinImport:off -- a file's ctime, which Effect's FileSystem.Info lacks.
/**
 * Writing a design's folder: every file of a write takes its place or none does, each only over
 * the contents it was made from. One write or read of a folder at a time, whoever asks: the canvas
 * (`Designs`) and what other Mates of the project saved (`ProjectDesigns`) share this lock.
 *
 * It alone says who wrote a file: every write of the server's passes here with its hand, so contents
 * it did not put there are this Mate's own agent's.
 */
import { DesignError, type DesignFile, type DesignHandOrigin } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as NodeFSP from "node:fs/promises";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";
import * as Semaphore from "effect/Semaphore";

import { isDesignFileName, revisionOf } from "./designFiles.ts";

/** One file's new contents over the ones `base` names; null: not there before, or removed. */
export interface DiskEdit {
  readonly file: string;
  readonly base: string | null;
  readonly bytes: Uint8Array | null;
}

export type DiskWrite =
  | { readonly _tag: "written" }
  /** A file no longer stands as its edit's base says: all of them as they stand, null for none. */
  | { readonly _tag: "conflict"; readonly standing: ReadonlyMap<string, Uint8Array | null> };

/** What else a change of a project's file says: what save it came in with, what it was called here. */
export type Told = Pick<DesignFile, "who" | "back" | "was">;
/** Who wrote a file through the server, as a change of it says. */
interface Hand extends Told {
  readonly by: DesignHandOrigin;
}
const NOTHING: ReadonlyMap<string, Told> = new Map();

const failure = (failure: DesignError["failure"], message: string) =>
  new DesignError({ failure, message });

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

export const makeDesignDisk = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const locks = new Map<string, Semaphore.Semaphore>();
  /** The one lock of a design's folder, by its canonical path. */
  const lockOf = (folder: string): Semaphore.Semaphore => {
    let lock = locks.get(folder);
    if (lock === undefined) {
      lock = Semaphore.makeUnsafe(1);
      locks.set(folder, lock);
    }
    return lock;
  };

  /** The last contents each file got through here, null for its removal, and from whom. */
  const written = new Map<string, { readonly revision: string | null; readonly hand: Hand }>();
  const renamed = new Map<string, string>();
  /** Whose hand put these contents in a file, or removed it; undefined: this Mate's own agent. */
  const handOf = (folder: string, file: string, revision: string | null): Hand | undefined => {
    const last = written.get(path.join(folder, file));
    return last?.revision === revision ? last.hand : undefined;
  };
  const originOf = (folder: string, file: string, revision: string | null) =>
    handOf(folder, file, revision)?.by;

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

  /** By folder, its change time as this Mate's own last put-down there left it. */
  const putDirs = new Map<string, number>();
  /** A file staged beside its target, renamed into place by the commit. */
  const stage = (target: string, bytes: Uint8Array) =>
    Effect.gen(function* () {
      yield* fs.makeDirectory(path.dirname(target), { recursive: true });
      // Hidden, so no read of the design takes it; one a crash left is written over.
      const staged = path.join(path.dirname(target), `.${path.basename(target)}.mate-write`);
      yield* fs.writeFile(staged, bytes, { mode: 0o644 });
      return staged;
    });

  /** Whether what stands in a file is what its edit was made on. */
  const standsOn = (edit: DiskEdit, now: Option.Option<Uint8Array>) =>
    edit.base === null
      ? Option.isNone(now)
      : Option.isSome(now) && revisionOf(now.value) === edit.base;

  /** All of `edits` or none; asked under the folder's lock. */
  const write = (
    folder: string,
    edits: ReadonlyArray<DiskEdit>,
    by: DesignHandOrigin,
    told: ReadonlyMap<string, Told> = NOTHING,
  ) =>
    Effect.gen(function* () {
      const planned = yield* Effect.forEach(edits, (edit) =>
        Effect.gen(function* () {
          const target = yield* fileIn(folder, edit.file);
          const before = yield* readCurrent(target);
          return { edit, target, before };
        }),
      );
      if (planned.some(({ edit, before }) => !standsOn(edit, before)))
        return {
          _tag: "conflict",
          standing: new Map(
            planned.map(({ edit, before }) => [edit.file, Option.getOrNull(before)] as const),
          ),
        } satisfies DiskWrite;

      // Every new file is staged first: a failure there leaves the design as it was.
      const stagedFiles = new Map<string, string>();
      // Read when it runs: the files staged by then.
      const dropStaged = Effect.suspend(() =>
        Effect.forEach(
          [...stagedFiles.values()],
          (staged) => fs.remove(staged).pipe(Effect.ignore),
          { discard: true },
        ),
      );
      yield* Effect.forEach(
        planned,
        ({ edit, target }) =>
          edit.bytes === null
            ? Effect.void
            : Effect.map(stage(target, edit.bytes), (staged) => {
                stagedFiles.set(target, staged);
              }),
        { discard: true },
      ).pipe(
        Effect.catch(() =>
          dropStaged.pipe(
            Effect.andThen(Effect.fail(failure("unwritable", "The design could not be written"))),
          ),
        ),
      );

      // Then each takes its place, looked at once more right before it: what somebody outside the
      // lock (this Mate's agent) wrote while the new files were staged stands, and the write is a
      // conflict. One that fails puts back every one before it.
      const done: Array<(typeof planned)[number]> = [];
      for (const step of planned) {
        const staged = stagedFiles.get(step.target);
        const now = yield* readCurrent(step.target).pipe(Effect.result);
        const stands = now._tag === "Success" && standsOn(step.edit, now.success);
        const moved = !stands
          ? null
          : yield* (
              staged !== undefined
                ? fs.rename(staged, step.target)
                : Option.isSome(step.before)
                  ? fs.remove(step.target)
                  : Effect.void
            ).pipe(Effect.result);
        if (moved?._tag === "Success") {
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
        if (now._tag === "Success" && !stands)
          return {
            _tag: "conflict",
            standing: new Map(
              yield* Effect.forEach(planned, ({ edit, target }) =>
                Effect.map(
                  readCurrent(target),
                  (one) => [edit.file, Option.getOrNull(one)] as const,
                ),
              ),
            ),
          } satisfies DiskWrite;
        return yield* failure("unwritable", "The design could not be written");
      }
      for (const { file, bytes } of edits)
        written.set(path.join(folder, file), {
          revision: bytes === null ? null : revisionOf(bytes),
          hand: { by, ...told.get(file) },
        });
      for (const [file, { was }] of told)
        if (was !== undefined) renamed.set(path.join(folder, was), file);
      // What it left as each folder's last change: a removal there since is somebody else's.
      for (const dir of new Set(planned.map(({ target }) => path.dirname(target)))) {
        const at = yield* changedAt(dir);
        if (at !== null) putDirs.set(dir, at);
      }
      return { _tag: "written" } satisfies DiskWrite;
    });

  /** What a new screen is called since another person's took the name it was made under. */
  const nameNow = (folder: string, was: string) => renamed.get(path.join(folder, was));

  /**
   * When a file was last written, by the kernel's change time in whole ms as events are stamped
   * (`ctime`: a write or a rename over it moves it; copying with its times or `touch` does not forge it, unlike `mtime`); null
   * where it does not stand.
   */
  const changedAt = (file: string) =>
    Effect.map(Effect.option(Effect.tryPromise(() => NodeFSP.stat(file))), (info) =>
      Option.getOrNull(Option.map(info, ({ ctimeMs }) => Math.floor(ctimeMs))),
    );

  /** Whether a folder's change time `at` is this Mate's own last put-down there. */
  const putHere = (dir: string, at: number) => putDirs.get(dir) === at;

  return { lockOf, handOf, nameNow, originOf, write, changedAt, putHere };
});

export type DesignDisk = Effect.Success<typeof makeDesignDisk>;
