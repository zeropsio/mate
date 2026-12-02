import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { resolveSymlinkTarget } from "@t3tools/shared/symlink";

/**
 * Syncs a staged file before renaming it into place. New files and directories
 * are private by default. Follow links for files such as settings whose
 * destinations are chosen by the user. Callers that own the directory entry
 * can ask to replace a link at that entry.
 */
export const writeFileStringAtomically = (input: {
  readonly filePath: string;
  readonly contents: string;
  readonly mode?: number;
  readonly directoryMode?: number;
  /** Apply the modes explicitly, including to a directory that already exists. */
  readonly enforceModes?: boolean;
  readonly replaceSymlink?: boolean;
}) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const targetPath = input.replaceSymlink
        ? path.resolve(input.filePath)
        : yield* resolveSymlinkTarget(input.filePath);
      const targetDirectory = path.dirname(targetPath);
      const mode = input.mode ?? 0o600;
      const directoryMode = input.directoryMode ?? 0o700;

      yield* fs.makeDirectory(targetDirectory, { recursive: true, mode: directoryMode });
      if (input.enforceModes) yield* fs.chmod(targetDirectory, directoryMode);
      // The temp directory is cleanup, not part of the write: failing to remove
      // it (a virus scanner holding it on Windows) must not fail a write that
      // already landed.
      const tempDirectory = yield* Effect.acquireRelease(
        fs.makeTempDirectory({
          directory: targetDirectory,
          prefix: `${path.basename(targetPath)}.`,
        }),
        (directory) => fs.remove(directory, { recursive: true }).pipe(Effect.ignore({ log: true })),
      );
      const tempPath = path.join(tempDirectory, "contents.tmp");

      yield* Effect.scoped(
        Effect.gen(function* () {
          const staged = yield* fs.open(tempPath, { flag: "wx", mode });
          if (input.enforceModes) yield* fs.chmod(tempPath, mode);
          yield* staged.writeAll(new TextEncoder().encode(input.contents));
          yield* staged.sync;
        }),
      );
      yield* fs.rename(tempPath, targetPath);
    }),
  );
