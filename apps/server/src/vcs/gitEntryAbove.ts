import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

/**
 * Whether `cwd` or a folder above it holds a `.git` (a worktree's is a file), without which Git
 * finds no repository there. Read by stats: a folder outside any repository starts no git process,
 * whose spawn holds the server's event loop (60-450 ms on a Mate). A relative folder, or a `.git`
 * that cannot be checked, counts as one: Git decides.
 */
export const gitEntryAbove = (
  fileSystem: FileSystem.FileSystem,
  path: Path.Path,
  cwd: string,
): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    if (!path.isAbsolute(cwd)) return true;
    for (let dir = cwd; ;) {
      const found = yield* fileSystem
        .exists(path.join(dir, ".git"))
        .pipe(Effect.orElseSucceed(() => true));
      if (found) return true;
      const parent = path.dirname(dir);
      if (parent === dir) return false;
      dir = parent;
    }
  });
