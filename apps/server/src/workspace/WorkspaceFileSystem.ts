// @effect-diagnostics nodeBuiltinImport:off
/**
 * WorkspaceFileSystem - Effect service contract for workspace file mutations.
 *
 * Owns workspace-root-relative file read/write operations and their associated
 * safety checks and cache invalidation hooks.
 *
 * @module WorkspaceFileSystem
 */
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";

import type {
  ProjectReadFileInput,
  ProjectReadFileResult,
  ProjectWriteFileInput,
  ProjectWriteFileResult,
} from "@t3tools/contracts";
import { fileTextRevision } from "@t3tools/shared/fileTextRevision";
import * as KeyedLock from "@t3tools/shared/KeyedLock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as WorkspaceEntries from "./WorkspaceEntries.ts";
import * as WorkspacePaths from "./WorkspacePaths.ts";

const PROJECT_READ_FILE_MAX_BYTES = 1024 * 1024;
// A file opened below the read limit can grow past it while somebody types.
const SAVE_COMPARE_MAX_BYTES = 8 * PROJECT_READ_FILE_MAX_BYTES;
// A workspace is an sshfs mount of its service: while the service is stopped or its link stalls,
// every call on the mount, a realpath included, holds a libuv pool thread until the kernel answers,
// and no timeout or interruption frees it. The pool has four threads and also resolves host names,
// so a read or a save takes one of two lanes, and the reader stops waiting after ten seconds.
const FILE_READ_LANES = 2;
const FILE_READ_TIMEOUT = "10 seconds";

export class WorkspaceFileSystemOperationError extends Schema.TaggedError<WorkspaceFileSystemOperationError>()(
  "WorkspaceFileSystemOperationError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedPath: Schema.String,
    operationPath: Schema.String,
    operation: Schema.Literals([
      "realpath-workspace-root",
      "realpath-target",
      "open",
      "stat",
      "read",
      "close",
      "make-directory",
      "write-file",
    ]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Workspace file operation '${this.operation}' failed at '${this.operationPath}' for resolved path '${this.resolvedPath}' (requested as '${this.relativePath}' in '${this.workspaceRoot}').`;
  }
}

export class WorkspaceFilePathEscapeError extends Schema.TaggedError<WorkspaceFilePathEscapeError>()(
  "WorkspaceFilePathEscapeError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedWorkspaceRoot: Schema.String,
    resolvedPath: Schema.String,
  },
) {
  override get message(): string {
    return `Workspace file '${this.relativePath}' resolves outside workspace root '${this.workspaceRoot}': ${this.resolvedPath}`;
  }
}

export class WorkspaceFileNotFoundError extends Schema.TaggedError<WorkspaceFileNotFoundError>()(
  "WorkspaceFileNotFoundError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedPath: Schema.String,
  },
) {
  override get message(): string {
    return `Workspace file '${this.relativePath}' in '${this.workspaceRoot}' was not found at '${this.resolvedPath}'.`;
  }
}

export class WorkspacePathNotFileError extends Schema.TaggedError<WorkspacePathNotFileError>()(
  "WorkspacePathNotFileError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedPath: Schema.String,
  },
) {
  override get message(): string {
    return `Workspace path '${this.relativePath}' in '${this.workspaceRoot}' is not a file: ${this.resolvedPath}`;
  }
}

export class WorkspaceBinaryFileError extends Schema.TaggedError<WorkspaceBinaryFileError>()(
  "WorkspaceBinaryFileError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedPath: Schema.String,
  },
) {
  override get message(): string {
    return `Workspace file '${this.relativePath}' in '${this.workspaceRoot}' is binary and cannot be previewed as text.`;
  }
}

/** A save that names the texts it may replace found another one, or none, and wrote nothing. */
export class WorkspaceFileChangedError extends Schema.TaggedError<WorkspaceFileChangedError>()(
  "WorkspaceFileChangedError",
  {
    workspaceRoot: Schema.String,
    relativePath: Schema.String,
    resolvedPath: Schema.String,
  },
) {
  override get message(): string {
    return `Workspace file '${this.relativePath}' in '${this.workspaceRoot}' changed on disk and was not written: ${this.resolvedPath}`;
  }
}

export const WorkspaceFileSystemError = Schema.Union([
  WorkspaceFileSystemOperationError,
  WorkspaceFilePathEscapeError,
  WorkspaceFileNotFoundError,
  WorkspacePathNotFileError,
  WorkspaceBinaryFileError,
  WorkspaceFileChangedError,
]);
export type WorkspaceFileSystemError = typeof WorkspaceFileSystemError.Type;

/** Service tag for workspace file operations. */
export class WorkspaceFileSystem extends Context.Service<
  WorkspaceFileSystem,
  {
    /** Read a UTF-8 text file relative to the workspace root. */
    readonly readFile: (
      input: ProjectReadFileInput,
    ) => Effect.Effect<
      ProjectReadFileResult,
      WorkspaceFileSystemError | WorkspacePaths.WorkspacePathOutsideRootError
    >;
    /**
     * Write a file relative to the workspace root.
     *
     * Creates parent directories as needed and rejects paths that escape the
     * workspace root. With `ifRevisions` it writes only over one of those texts.
     */
    readonly writeFile: (
      input: ProjectWriteFileInput,
    ) => Effect.Effect<
      ProjectWriteFileResult,
      WorkspaceFileSystemError | WorkspacePaths.WorkspacePathOutsideRootError
    >;
  }
>()("t3/workspace/WorkspaceFileSystem") {}

const UTF8_BOM = "\uFEFF";
const UTF8_BOM_BYTES = Buffer.from(UTF8_BOM);

async function readStart(
  handle: NodeFSP.FileHandle,
  length: number,
  position = 0,
): Promise<Buffer> {
  const buffer = Buffer.alloc(length);
  let offset = 0;
  while (offset < length) {
    const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
    if (bytesRead <= 0) break;
    offset += bytesRead;
  }
  return buffer.subarray(0, offset);
}

/**
 * The file to its end, whatever its size said: sshfs can answer an old size, and the text past it
 * is text too. `null` past `max`.
 */
async function readToEnd(
  handle: NodeFSP.FileHandle,
  size: number,
  max: number,
): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let total = 0;
  // One byte past the size ends the read in one call when the size is right.
  for (let length = Math.min(size, max) + 1; total <= max; length = 64 * 1024) {
    const chunk = await readStart(handle, length, total);
    chunks.push(chunk);
    total += chunk.length;
    if (chunk.length < length) return total > max ? null : Buffer.concat(chunks);
  }
  return null;
}

async function writeStart(handle: NodeFSP.FileHandle, bytes: Buffer): Promise<void> {
  let offset = 0;
  while (offset < bytes.length) {
    offset += (await handle.write(bytes, offset, bytes.length - offset, offset)).bytesWritten;
  }
}

/** What a save found in the file and did with it. */
type SaveOutcome = "written" | "unchanged" | "changed" | "not-file";

/**
 * Writes `text` over the file in place, so hard links and permissions stay and a full disk still
 * takes a save that does not grow the file. With `ifRevisions` the file must hold one of those
 * texts, or `text` itself (another tab's save, or one whose answer was lost, wrote it already).
 */
async function saveInPlace(
  filePath: string,
  text: string,
  ifRevisions: ReadonlyArray<string> | undefined,
): Promise<SaveOutcome> {
  const conditional = ifRevisions !== undefined;
  // No O_TRUNC: a write that fails partway has to leave the old text. O_NONBLOCK keeps a FIFO from
  // holding the save, and stat refuses it; a final link is not followed. A conditional save never
  // creates: a file that is gone holds no text it was typed over.
  const handle = await NodeFSP.open(
    filePath,
    NodeFS.constants.O_RDWR |
      NodeFS.constants.O_NONBLOCK |
      NodeFS.constants.O_NOFOLLOW |
      (conditional ? 0 : NodeFS.constants.O_CREAT),
    0o666,
  ).catch((cause: unknown) => {
    if (conditional && isMissing(cause)) return null;
    throw cause;
  });
  if (handle === null) return "changed";
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) return "not-file";
    const textBytes = Buffer.from(text, "utf8");
    // The whole file to compare it, else as much as the write replaces and a byte more, which is
    // put back if the write fails.
    const plainLength = textBytes.length + UTF8_BOM_BYTES.length + 1;
    const old = conditional
      ? await readToEnd(handle, stat.size, SAVE_COMPARE_MAX_BYTES)
      : await readStart(handle, plainLength);
    if (old === null) return "changed";
    const size =
      !conditional && old.length === plainLength ? Math.max(stat.size, old.length) : old.length;
    const hasBom = old.subarray(0, UTF8_BOM_BYTES.length).equals(UTF8_BOM_BYTES);
    // readFile decodes a UTF-8 BOM away, so a save would otherwise drop it from the file.
    const bytes =
      hasBom && !text.startsWith(UTF8_BOM) ? Buffer.concat([UTF8_BOM_BYTES, textBytes]) : textBytes;
    if (conditional) {
      const onDisk = fileTextRevision(hasBom ? old.subarray(UTF8_BOM_BYTES.length) : old);
      if (!ifRevisions.includes(onDisk) && onDisk !== fileTextRevision(textBytes)) return "changed";
    }
    if (old.equals(bytes)) return "unchanged";
    try {
      await writeStart(handle, bytes);
      // Always: a size the mount answered can be old, and a longer tail would stay.
      await handle.truncate(bytes.length);
    } catch (error) {
      // The truncate first frees the space the failed write took. A copy-on-write file system can
      // need free space for the rest too.
      await handle
        .truncate(size)
        .then(() => writeStart(handle, old))
        .catch((restoreError: unknown) => {
          throw new AggregateError(
            [error, restoreError],
            "The write failed and the old text could not be put back, so the file may hold part of the new text.",
            { cause: error },
          );
        });
      throw error;
    }
    return "written";
  } finally {
    await handle.close();
  }
}

function isMissing(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";
}

/** @public Service construction is part of the canonical Effect module API. */
export const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const workspacePaths = yield* WorkspacePaths.WorkspacePaths;
  const workspaceEntries = yield* WorkspaceEntries.WorkspaceEntries;

  const readLanes = yield* Semaphore.make(FILE_READ_LANES);
  // One save at a time per file: two saves typed over the same text must not both replace it.
  const saveLocks = yield* KeyedLock.make<string>();

  // The read runs detached, so one its reader stopped waiting for keeps its lane until the kernel
  // answers.
  const inReadLane = <A, E>(read: Effect.Effect<A, E>) =>
    Effect.uninterruptibleMask((restore) =>
      restore(readLanes.take(1)).pipe(
        Effect.andThen(Effect.forkDetach(Effect.ensuring(read, readLanes.release(1)))),
        Effect.flatMap((fiber) => restore(Fiber.join(fiber))),
      ),
    ).pipe(Effect.timeout(FILE_READ_TIMEOUT));

  const readWithinRoot = Effect.fnUntraced(function* (
    input: ProjectReadFileInput,
    target: { readonly absolutePath: string; readonly relativePath: string },
  ) {
    const realWorkspaceRoot = yield* Effect.tryPromise({
      try: () => NodeFSP.realpath(input.cwd),
      catch: (cause) =>
        new WorkspaceFileSystemOperationError({
          workspaceRoot: input.cwd,
          relativePath: input.relativePath,
          resolvedPath: target.absolutePath,
          operationPath: input.cwd,
          operation: "realpath-workspace-root",
          cause,
        }),
    });
    const realTargetPath = yield* Effect.tryPromise({
      try: () => NodeFSP.realpath(target.absolutePath),
      catch: (cause) => {
        const location = {
          workspaceRoot: input.cwd,
          relativePath: input.relativePath,
          resolvedPath: target.absolutePath,
        };
        if (
          typeof cause === "object" &&
          cause !== null &&
          "code" in cause &&
          cause.code === "ENOENT"
        ) {
          return new WorkspaceFileNotFoundError(location);
        }
        return new WorkspaceFileSystemOperationError({
          ...location,
          operationPath: target.absolutePath,
          operation: "realpath-target",
          cause,
        });
      },
    });
    const relativeRealPath = path.relative(realWorkspaceRoot, realTargetPath);
    if (
      relativeRealPath.startsWith(`..${path.sep}`) ||
      relativeRealPath === ".." ||
      path.isAbsolute(relativeRealPath)
    ) {
      return yield* new WorkspaceFilePathEscapeError({
        workspaceRoot: input.cwd,
        relativePath: input.relativePath,
        resolvedWorkspaceRoot: realWorkspaceRoot,
        resolvedPath: realTargetPath,
      });
    }

    return yield* Effect.acquireUseRelease(
      Effect.tryPromise({
        // A non-blocking open returns at once on a FIFO, which stat then refuses: a blocking one
        // would hold its read lane until a writer came.
        try: () =>
          NodeFSP.open(realTargetPath, NodeFS.constants.O_RDONLY | NodeFS.constants.O_NONBLOCK),
        catch: (cause) =>
          new WorkspaceFileSystemOperationError({
            workspaceRoot: input.cwd,
            relativePath: input.relativePath,
            resolvedPath: realTargetPath,
            operationPath: realTargetPath,
            operation: "open",
            cause,
          }),
      }),
      (handle) =>
        Effect.gen(function* () {
          const stat = yield* Effect.tryPromise({
            try: () => handle.stat(),
            catch: (cause) =>
              new WorkspaceFileSystemOperationError({
                workspaceRoot: input.cwd,
                relativePath: input.relativePath,
                resolvedPath: realTargetPath,
                operationPath: realTargetPath,
                operation: "stat",
                cause,
              }),
          });
          if (!stat.isFile()) {
            return yield* new WorkspacePathNotFileError({
              workspaceRoot: input.cwd,
              relativePath: input.relativePath,
              resolvedPath: realTargetPath,
            });
          }

          const bytesToRead = Math.min(stat.size, PROJECT_READ_FILE_MAX_BYTES);
          const buffer = Buffer.alloc(bytesToRead);
          let offset = 0;
          while (offset < bytesToRead) {
            const { bytesRead } = yield* Effect.tryPromise({
              try: () => handle.read(buffer, offset, bytesToRead - offset, offset),
              catch: (cause) =>
                new WorkspaceFileSystemOperationError({
                  workspaceRoot: input.cwd,
                  relativePath: input.relativePath,
                  resolvedPath: realTargetPath,
                  operationPath: realTargetPath,
                  operation: "read",
                  cause,
                }),
            });
            if (bytesRead <= 0) break;
            offset += bytesRead;
          }
          const fileBytes = buffer.subarray(0, offset);
          const binaryFileError = () =>
            new WorkspaceBinaryFileError({
              workspaceRoot: input.cwd,
              relativePath: input.relativePath,
              resolvedPath: realTargetPath,
            });
          if (fileBytes.includes(0)) return yield* binaryFileError();

          const truncated = stat.size > PROJECT_READ_FILE_MAX_BYTES;
          // Invalid UTF-8 is refused: contents holding U+FFFD would corrupt the file on save.
          // Streaming decode drops a character the byte limit split, instead of refusing it.
          const contents = yield* Effect.try({
            try: () =>
              new TextDecoder("utf-8", { fatal: true }).decode(fileBytes, { stream: truncated }),
            catch: binaryFileError,
          });
          return { relativePath: target.relativePath, contents, byteLength: stat.size, truncated };
        }),
      (handle) =>
        Effect.tryPromise({
          try: () => handle.close(),
          catch: (cause) =>
            new WorkspaceFileSystemOperationError({
              workspaceRoot: input.cwd,
              relativePath: input.relativePath,
              resolvedPath: realTargetPath,
              operationPath: realTargetPath,
              operation: "close",
              cause,
            }),
        }),
    );
  });

  const readFile: WorkspaceFileSystem["Service"]["readFile"] = Effect.fn(
    "WorkspaceFileSystem.readFile",
  )(function* (input) {
    const target = yield* workspacePaths.resolveRelativePathWithinRoot({
      workspaceRoot: input.cwd,
      relativePath: input.relativePath,
    });
    return yield* inReadLane(readWithinRoot(input, target)).pipe(
      Effect.catchTags({
        TimeoutError: (cause) =>
          Effect.fail(
            new WorkspaceFileSystemOperationError({
              workspaceRoot: input.cwd,
              relativePath: input.relativePath,
              resolvedPath: target.absolutePath,
              operationPath: target.absolutePath,
              operation: "read",
              cause,
            }),
          ),
      }),
    );
  });

  const writeFile: WorkspaceFileSystem["Service"]["writeFile"] = Effect.fn(
    "WorkspaceFileSystem.writeFile",
  )(function* (input) {
    const target = yield* workspacePaths.resolveRelativePathWithinRoot({
      workspaceRoot: input.cwd,
      relativePath: input.relativePath,
    });
    const conditional = input.ifRevisions !== undefined;
    const changed = (resolvedPath: string) =>
      new WorkspaceFileChangedError({
        workspaceRoot: input.cwd,
        relativePath: input.relativePath,
        resolvedPath,
      });

    // A save stays inside the root on disk too: no folder on its way and not the file itself may be
    // a symlink out of it, so the parent is resolved before and after it is made, and the file is
    // opened without following a final link.
    const escape = (resolvedWorkspaceRoot: string, resolvedPath: string) =>
      new WorkspaceFilePathEscapeError({
        workspaceRoot: input.cwd,
        relativePath: input.relativePath,
        resolvedWorkspaceRoot,
        resolvedPath,
      });
    const operationError =
      (operation: WorkspaceFileSystemOperationError["operation"], operationPath: string) =>
      (cause: unknown) =>
        new WorkspaceFileSystemOperationError({
          workspaceRoot: input.cwd,
          relativePath: input.relativePath,
          resolvedPath: target.absolutePath,
          operationPath,
          operation,
          cause,
        });
    // Every call on the mount runs in a read lane, the path checks and the save each in its own
    // turn, so a save never holds two lanes or waits on its own.
    const onDisk = Effect.gen(function* () {
      const realWorkspaceRoot = yield* Effect.tryPromise({
        try: () => NodeFSP.realpath(input.cwd),
        catch: operationError("realpath-workspace-root", input.cwd),
      });
      const withinRoot = (realPath: string) => {
        const relative = path.relative(realWorkspaceRoot, realPath);
        return !(
          relative === ".." ||
          relative.startsWith(`..${path.sep}`) ||
          path.isAbsolute(relative)
        );
      };
      const parent = path.dirname(target.absolutePath);
      const realExistingAncestor = yield* Effect.tryPromise({
        try: async () => {
          for (let folder = parent; ; folder = path.dirname(folder)) {
            const real = await NodeFSP.realpath(folder).catch((cause: unknown) => {
              if (isMissing(cause)) return null;
              throw cause;
            });
            if (real !== null || folder === path.dirname(folder)) return real ?? folder;
          }
        },
        catch: operationError("realpath-target", parent),
      });
      if (!withinRoot(realExistingAncestor)) {
        return yield* escape(realWorkspaceRoot, realExistingAncestor);
      }
      // A conditional save makes no folder: one that is gone held the file it was typed over.
      if (!conditional) {
        yield* fileSystem
          .makeDirectory(parent, { recursive: true })
          .pipe(Effect.mapError(operationError("make-directory", parent)));
      }
      const realParent = yield* Effect.tryPromise({
        try: () =>
          NodeFSP.realpath(parent).catch((cause: unknown) => {
            if (conditional && isMissing(cause)) return null;
            throw cause;
          }),
        catch: operationError("realpath-target", parent),
      });
      if (realParent === null) return yield* changed(parent);
      if (!withinRoot(realParent)) {
        return yield* escape(realWorkspaceRoot, realParent);
      }
      // A file that is a link inside the root saves to where it points, as its read does.
      const linkPath = path.join(realParent, path.basename(target.absolutePath));
      const existing = yield* Effect.tryPromise({
        try: () =>
          NodeFSP.realpath(linkPath).catch((cause: unknown) => {
            if (isMissing(cause)) return null;
            throw cause;
          }),
        catch: operationError("realpath-target", linkPath),
      });
      const realTarget = existing ?? linkPath;
      if (!withinRoot(realTarget)) {
        return yield* escape(realWorkspaceRoot, realTarget);
      }
      return { realWorkspaceRoot, realTarget, existing };
    });
    const save = Effect.gen(function* () {
      // A call on the mount goes on once started, so its lane is kept until it ends.
      const { realWorkspaceRoot, realTarget, existing } = yield* readLanes.withPermit(
        Effect.uninterruptible(onDisk),
      );
      const outcome = yield* saveLocks.withLock(
        realTarget,
        // A write that has started goes on in the OS, so its lock and lane are kept until it ends.
        readLanes.withPermit(
          Effect.tryPromise({
            try: () => saveInPlace(realTarget, input.contents, input.ifRevisions),
            catch: (cause) =>
              typeof cause === "object" &&
              cause !== null &&
              "code" in cause &&
              cause.code === "ELOOP"
                ? escape(realWorkspaceRoot, realTarget)
                : operationError("write-file", realTarget)(cause),
          }).pipe(Effect.uninterruptible),
        ),
      );
      return { outcome, realTarget, existing };
    });
    // Detached, so a client that leaves does not wait on a disk that hangs; until the write starts,
    // its leaving still stops the save.
    const { outcome, realTarget, existing } = yield* Effect.uninterruptibleMask((restore) =>
      Effect.forkDetach(save).pipe(
        Effect.flatMap((fiber) =>
          restore(Fiber.join(fiber)).pipe(
            Effect.onInterrupt(() => Effect.forkDetach(Fiber.interrupt(fiber))),
          ),
        ),
      ),
    );
    if (outcome === "changed") return yield* changed(realTarget);
    if (outcome === "not-file") {
      return yield* new WorkspacePathNotFileError({
        workspaceRoot: input.cwd,
        relativePath: input.relativePath,
        resolvedPath: realTarget,
      });
    }
    // fff's watcher applies an overwrite on its own; a forced rescan re-walks the whole workspace,
    // and the save would wait for it. A new path is listed at once.
    if (existing === null) {
      yield* workspaceEntries.refresh(input.cwd);
    }
    return { relativePath: target.relativePath };
  });

  return WorkspaceFileSystem.of({ readFile, writeFile });
});

export const layer = Layer.effect(WorkspaceFileSystem, make);
