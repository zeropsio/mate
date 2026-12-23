// @effect-diagnostics nodeBuiltinImport:off - streamed hashing is not exposed by FileSystem.
import * as NodeCrypto from "node:crypto";
import * as NodeOS from "node:os";

import type { AssetResource, NotePicture, ThreadId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { ServerConfig } from "../config.ts";
import { answerPictureIds, keptPictureFile } from "../zerops/zcpPictures.ts";
import { mediaMimeTypeFromExtension } from "@t3tools/shared/filePreview";
import { HEADER_IMAGE_EXTENSIONS, readImageDimensionsFromHeader } from "./imageHeader.ts";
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

/** A thread/path binding is immutable, including after the temporary source disappears. */
export const findRetainedMedia = Effect.fnUntraced(function* (
  resource: MediaResource,
  sourcePath: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const indexPath = yield* referencePath(resource, sourcePath);
  if (!(yield* fs.exists(indexPath))) return null;
  return (yield* decodeReference(yield* fs.readFileString(indexPath))).relativePath;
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
        prefix: ".pending-",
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
 * An answer's pictures named by an absolute path, as a Markdown image's destination:
 * `![Home](/tmp/v1.png)`, also in angle brackets or with a title.
 */
const ANSWER_PATH_PICTURE =
  /!\[[^\]]*\]\(\s*(?:<(\/[^>]+)>|(\/[^)\s]+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;

/** The most pictures of one answer whose sizes its record carries. */
const PICTURE_SIZES = 32;

/**
 * The pictures zcp keeps that an answer shows, kept with the answer's conversation as it is
 * recorded: zcp prunes its store after a week, the conversation keeps its copy as long as retained
 * media is kept. The chat's ask for the id finds it by the same thread and zcp file. One zcp no
 * longer holds is skipped: the chat shows it unavailable.
 *
 * Returns each kept picture's size, read from the copy the chat will be served, by the target the
 * text names: the chat then holds its room without asking.
 */
export const keepAnswerPictures = Effect.fn("keepAnswerPictures")(function* (
  threadId: ThreadId,
  text: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { cwd } = yield* ServerConfig;
  const sizes: Array<NotePicture> = [];
  const keep = Effect.fnUntraced(function* (target: string, sourcePath: string) {
    const canonicalFile = yield* fs.realPath(sourcePath).pipe(Effect.orElseSucceed(() => null));
    if (canonicalFile === null) return;
    const kept = yield* retainMedia({
      resource: { _tag: "workspace-file", threadId, path: target },
      sourcePath,
      canonicalFile,
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logWarning("An answer's picture could not be kept.", { target, cause }).pipe(
          Effect.as(null),
        ),
      ),
    );
    if (kept === null || sizes.length >= PICTURE_SIZES) return;
    if (!HEADER_IMAGE_EXTENSIONS.has(path.extname(kept).toLowerCase())) return;
    const size = yield* readImageDimensionsFromHeader(
      path.join(yield* retainedMediaDirectory, kept),
    );
    if (size !== null) sizes.push({ target, width: size.width, height: size.height });
  });
  for (const id of answerPictureIds(text)) {
    const file = keptPictureFile(cwd, id);
    if (file !== null) yield* keep(id, file);
  }
  // A picture it shows by its path is kept too, wherever it lies, as the chat asks for it: whoever
  // can read the answer can open its pictures, also once a temporary file is gone.
  const targets = new Set(
    Array.from(text.matchAll(ANSWER_PATH_PICTURE), (match) => match[1] ?? match[2] ?? ""),
  );
  for (const target of targets)
    if (mediaMimeTypeFromExtension(path.extname(target))?.startsWith("image/") === true)
      yield* keep(target, target);
  return sizes;
});
