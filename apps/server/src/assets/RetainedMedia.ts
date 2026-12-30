// @effect-diagnostics nodeBuiltinImport:off - streamed hashing is not exposed by FileSystem.
import * as NodeCrypto from "node:crypto";
import * as NodeOS from "node:os";

import type { AssetResource } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { ServerConfig } from "../config.ts";
import { contentAssetsAt } from "./ContentAssets.ts";
import { openMediaFile, streamMediaFile } from "./MediaFile.ts";

/** Tests can distinguish disposable screenshots from workspace fixtures on the same temp volume. */
export const TemporaryMediaRoots = Context.Reference<ReadonlyArray<string>>(
  "t3/assets/TemporaryMediaRoots",
  { defaultValue: () => [NodeOS.tmpdir()] },
);

type MediaResource = Extract<AssetResource, { readonly _tag: "media-file" | "workspace-file" }>;

const RetainedReference = Schema.fromJsonString(Schema.Struct({ relativePath: Schema.String }));
const decodeReference = Schema.decodeUnknownEffect(RetainedReference);
const encodeReference = Schema.encodeSync(RetainedReference);
const encodeReferenceKey = Schema.encodeSync(Schema.fromJsonString(Schema.Array(Schema.String)));
const retentionLock = Semaphore.makeUnsafe(1);
/** The start of the name of a directory in which {@link retainMedia} makes one copy. */
const PENDING = ".pending-";

export const retainedMediaDirectory = Effect.gen(function* () {
  const path = yield* Path.Path;
  const config = yield* ServerConfig;
  return path.join(config.stateDir, "assets");
});

const referencePath = Effect.fnUntraced(function* (resource: MediaResource, sourcePath: string) {
  const path = yield* Path.Path;
  const key = NodeCrypto.createHash("sha256")
    .update(encodeReferenceKey([resource._tag, resource.threadId, path.normalize(sourcePath)]))
    .digest("hex");
  return path.join(yield* retainedMediaDirectory, "references", `${key}.json`);
});

export const isTemporaryMediaPath = Effect.fnUntraced(function* (filePath: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  for (const root of yield* TemporaryMediaRoots) {
    // realPath also covers /tmp -> /private/tmp on macOS.
    const canonicalRoot = yield* fs.realPath(root);
    const relative = path.relative(canonicalRoot, filePath);
    if (relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative)) return true;
  }
  return false;
});

/** Once retained, a binding is immutable, including after its source disappears. */
export const findRetainedMedia = Effect.fnUntraced(function* (
  resource: MediaResource,
  sourcePath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const indexPath = yield* referencePath(resource, sourcePath);
  if (!(yield* fs.exists(indexPath))) return null;
  return (yield* decodeReference(yield* fs.readFileString(indexPath))).relativePath;
});

/**
 * The copy kept of a file that is gone, whichever way it is asked for. A path says nothing of who
 * asks, an old answer or a panel that opens the file, so a file still there is served as it stands.
 */
export const findKeptOfGone = Effect.fnUntraced(function* (
  resource: MediaResource,
  sourcePath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  if (yield* fs.exists(sourcePath)) return null;
  for (const _tag of ["workspace-file", "media-file"] as const) {
    const kept = yield* findRetainedMedia({ ...resource, _tag }, sourcePath);
    if (kept !== null) return kept;
  }
  return null;
});

/** Publish immutable bytes first, then their reference. Interrupted writes expose neither a partial image nor a dangling index. */
export const retainMedia = Effect.fn("retainMedia")(function* (input: {
  readonly resource: MediaResource;
  readonly sourcePath: string;
  readonly canonicalFile: string;
  readonly identity?: { readonly device: string; readonly inode: string };
}) {
  return yield* Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const existing = yield* findRetainedMedia(input.resource, input.sourcePath);
      if (existing !== null) return existing;
      const assetsDir = yield* retainedMediaDirectory;
      const file = yield* openMediaFile(input.canonicalFile, input.identity);
      if (!file) return null;
      yield* fs.makeDirectory(assetsDir, { recursive: true });
      const staging = yield* fs.makeTempDirectoryScoped({
        directory: assetsDir,
        prefix: PENDING,
      });
      const pending = path.join(staging, "media");
      const hash = NodeCrypto.createHash("sha256");
      const bytes =
        file.info.size === 0n ? Stream.empty : streamMediaFile(file, 0n, file.info.size);
      if (!bytes) return null;
      yield* bytes.pipe(
        Stream.tap((chunk) => Effect.sync(() => hash.update(chunk))),
        Stream.run(fs.sink(pending)),
      );
      const relativePath = path.join(
        "objects",
        hash.digest("hex"),
        path.basename(input.canonicalFile),
      );
      const destination = path.join(assetsDir, relativePath);
      yield* fs.makeDirectory(path.dirname(destination), { recursive: true });
      if (!(yield* fs.exists(destination))) {
        yield* fs.rename(pending, destination);
      }
      yield* writeFileStringAtomically({
        filePath: yield* referencePath(input.resource, input.sourcePath),
        contents: encodeReference({ relativePath }),
      });
      return relativePath;
    }).pipe(retentionLock.withPermits(1)),
  );
});

/**
 * Removes the unfinished copies of a server that was killed while it made them. `retentionLock`
 * keeps it apart from this server's own copies.
 */
const removeUnfinishedCopies = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const assetsDir = yield* retainedMediaDirectory;
  if (!(yield* fs.exists(assetsDir))) return;
  for (const name of yield* fs.readDirectory(assetsDir))
    if (name.startsWith(PENDING))
      yield* fs.remove(path.join(assetsDir, name), { recursive: true, force: true });
}).pipe(
  retentionLock.withPermits(1),
  Effect.catch((cause) =>
    Effect.logWarning("Could not remove the unfinished copies of retained media.", { cause }),
  ),
);

const removeUnfinishedContent = Effect.gen(function* () {
  const { stateDir } = yield* ServerConfig;
  yield* Effect.tryPromise(() => contentAssetsAt(stateDir).removeUnfinished());
}).pipe(
  Effect.catch((cause) =>
    Effect.logWarning("Could not remove the unfinished files of kept pictures and pages.", {
      cause,
    }),
  ),
);

/** Prepares both stores under `assets/` at the server's start. */
export const layer = Layer.effectDiscard(
  Effect.andThen(removeUnfinishedCopies, removeUnfinishedContent),
);
