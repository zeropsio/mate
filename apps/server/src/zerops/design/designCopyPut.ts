/**
 * A conversation's copy of a design given a file without ever writing over one: its agent writes
 * there whenever it likes, so the copy's file is moved aside and compared with what the copy was
 * known to hold, and the new one is linked into place, which fails where the agent made one
 * meanwhile. The design's own folder is never written this way (`designDisk.write`): its readers
 * would find a page missing between the aside and the link.
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import { contentId } from "./designFiles.ts";

const ASIDE = ".mate-was";
const STAGED = ".mate-write";

/**
 * How a file's put-in ended. `placed`: the new file stands (or the old one is gone, for a
 * removal). `written`: its agent wrote the file first, and nothing was put. `aside`: where the
 * file the copy held stands moved aside, as compared, for a writer that held it open.
 */
export interface CopyPut {
  readonly _tag: "placed" | "written";
  readonly aside: string | null;
}

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

export const makeCopyPut = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  /** Beside `target`, hidden, so no read of the design takes it. */
  const beside = (target: string, tail: string) =>
    path.join(path.dirname(target), `.${path.basename(target)}${tail}`);
  /**
   * The file moved aside back in its place: linked, so a file its agent made there meanwhile
   * stands; moved, where the disk refuses a link.
   */
  const back = (aside: string, target: string) =>
    fs.link(aside, target).pipe(
      Effect.andThen(fs.remove(aside).pipe(Effect.ignore)),
      Effect.catchTags({
        PlatformError: (error) =>
          error.reason._tag === "AlreadyExists" ? Effect.void : fs.rename(aside, target),
      }),
    );

  /**
   * `target` given `bytes` (null: taken away) where it holds `expected` (null: nothing). Never
   * interrupted halfway, and whatever fails, the file the copy held is back in its place before
   * the failure is answered.
   */
  const put = (target: string, bytes: Uint8Array | null, expected: string | null) =>
    Effect.gen(function* () {
      const aside = beside(target, ASIDE);
      const staged = beside(target, STAGED);
      yield* fs.makeDirectory(path.dirname(target), { recursive: true });
      // Staged first: a disk that refuses it leaves the copy as it was.
      if (bytes !== null) yield* fs.writeFile(staged, bytes, { mode: 0o644 });
      const unstage = bytes === null ? Effect.void : fs.remove(staged).pipe(Effect.ignore);
      if (expected !== null) {
        // An aside left by an earlier put-in may be a link of this very file, and a rename onto a
        // link of the same file does nothing and says it did.
        const cleared = yield* fs.remove(aside).pipe(Effect.result);
        if (cleared._tag === "Failure" && !isNotFound(cleared.failure)) {
          yield* unstage;
          return yield* cleared.failure;
        }
        const moved = yield* fs.rename(target, aside).pipe(Effect.result);
        if (moved._tag === "Failure") {
          yield* unstage;
          // Taken away by its agent meanwhile: that is its write.
          if (isNotFound(moved.failure)) return { _tag: "written", aside: null } as CopyPut;
          return yield* moved.failure;
        }
        const was = yield* fs.readFile(aside).pipe(Effect.result);
        if (was._tag === "Failure" || contentId(was.success) !== expected) {
          // Written since it was looked at, or not to be read: back where it was, first.
          yield* back(aside, target);
          yield* unstage;
          if (was._tag === "Failure") return yield* was.failure;
          return { _tag: "written", aside: null } as CopyPut;
        }
      }
      const kept = expected === null ? null : aside;
      if (bytes === null) return { _tag: "placed", aside: kept } as CopyPut;
      const linked = yield* fs.link(staged, target).pipe(Effect.result);
      yield* unstage;
      if (linked._tag === "Success") return { _tag: "placed", aside: kept } as CopyPut;
      // Its agent made the file meanwhile: that is its write, and what was aside stays for a look.
      if (linked.failure.reason._tag === "AlreadyExists")
        return { _tag: "written", aside: kept } as CopyPut;
      if (kept !== null) yield* back(kept, target);
      return yield* linked.failure;
    }).pipe(Effect.uninterruptible);

  /**
   * After a stop, before any copy under `copies` is looked at: a file moved aside with none in its
   * place goes back, so the copy holds what it held and no look takes it for its agent's removal;
   * a staged file a put-in left goes. Answers every other aside with the file in its place: what
   * it holds may be a write of its agent made after it was moved, which only the copy's record can
   * tell, so none of them goes here.
   */
  const putBack = (copies: string) =>
    Effect.gen(function* () {
      const standing: Array<{ readonly aside: string; readonly target: string }> = [];
      const found = yield* fs.readDirectory(copies, { recursive: true }).pipe(
        Effect.catchTags({
          PlatformError: (error) => (isNotFound(error) ? Effect.succeed([]) : Effect.fail(error)),
        }),
      );
      for (const entry of found) {
        const at = path.join(copies, entry);
        const name = path.basename(at);
        if (!name.startsWith(".")) continue;
        if (name.endsWith(STAGED)) yield* fs.remove(at).pipe(Effect.ignore);
        if (!name.endsWith(ASIDE)) continue;
        const target = path.join(path.dirname(at), name.slice(1, -ASIDE.length));
        if (yield* fs.exists(target)) standing.push({ aside: at, target });
        else yield* back(at, target);
      }
      return standing;
    });

  return { put, putBack };
});
