/**
 * A design folder read from disk as it stands: its text files whole, its pictures and fonts by
 * size and change time, what it left out. A file is taken only once its size and change time
 * hold still across its read, so a file a writer is still writing is never sent half.
 */
import { DESIGN_FILE_MAX_BYTES, type DesignFile } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import type * as PlatformError from "effect/PlatformError";

import {
  assetRevisionOf,
  DESIGN_FILE_COUNT,
  DESIGN_FOLDER_DEPTH,
  isDesignAssetFile,
  isDesignFileName,
  isDesignTextFile,
  revisionOf,
} from "./designFiles.ts";

/** A design as the disk last showed it. */
export interface DesignState {
  readonly files: ReadonlyMap<string, DesignFile>;
  /** Picture or font → its revision. */
  readonly assets: ReadonlyMap<string, string>;
  readonly skipped: ReadonlyArray<string>;
  /**
   * Files that are there but did not read (being written, or not answering) and that `previous`
   * held nothing of: never a removal, only not known yet.
   */
  readonly unread: ReadonlyArray<string>;
  /** Every folder of the design, its own first: what a watch arms. */
  readonly folders: ReadonlyArray<string>;
}

export const EMPTY_DESIGN: DesignState = {
  files: new Map(),
  assets: new Map(),
  skipped: [],
  unread: [],
  folders: [],
};

/**
 * The pauses before each read of a file that keeps changing under it: three at once, then a few
 * more apart (some 600 ms in all), as a write takes milliseconds; one still going is not waited for.
 */
const SETTLE_PAUSES_MS = [0, 0, 0, 10, 20, 40, 80, 160, 320];

const isNotFound = (error: PlatformError.PlatformError) => error.reason._tag === "NotFound";

const optionOnNotFound = <A, R>(
  effect: Effect.Effect<A, PlatformError.PlatformError, R>,
): Effect.Effect<Option.Option<A>, PlatformError.PlatformError, R> =>
  effect.pipe(
    Effect.asSome,
    Effect.catchTags({
      PlatformError: (error) =>
        isNotFound(error) ? Effect.succeed(Option.none<A>()) : Effect.fail(error),
    }),
  );

const mtimeOf = (info: FileSystem.File.Info): number =>
  Option.match(info.mtime, { onNone: () => 0, onSome: (date) => date.getTime() });

/**
 * One file's bytes once they hold still: its size and change time the same before and after the
 * read, and as many bytes as the size said. None while it keeps changing.
 */
export const readSettled = Effect.fn("Designs.readSettled")(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  for (const pause of SETTLE_PAUSES_MS) {
    if (pause > 0) yield* Effect.sleep(pause);
    const before = yield* fs.stat(file);
    const bytes = yield* fs.readFile(file);
    const after = yield* fs.stat(file);
    if (
      before.size === after.size &&
      mtimeOf(before) === mtimeOf(after) &&
      BigInt(bytes.length) === BigInt(after.size)
    ) {
      return Option.some(bytes);
    }
  }
  return Option.none<Uint8Array>();
});

/**
 * A picture or font as it stands: the revision the design tells it by, and what its bytes are. None
 * where it is not there or keeps changing.
 */
export const readAsset = Effect.fn("Designs.readAsset")(
  function* (file: string) {
    const fs = yield* FileSystem.FileSystem;
    const bytes = yield* readSettled(file);
    if (Option.isNone(bytes)) return Option.none();
    const info = yield* fs.stat(file);
    return Option.some({
      revision: assetRevisionOf(Number(info.size), mtimeOf(info)),
      bytes: revisionOf(bytes.value),
    });
  },
  optionOnNotFound,
  Effect.map(Option.flatten),
);

const decoder = new TextDecoder();

/**
 * Reads the design folder `folder` (absolute, canonical). Null when it is gone. A file that would
 * not hold still or could not be read keeps what `previous` had of it, so a change half seen is
 * no removal; with nothing of it there it is `unread`, never left out unsaid. A link that leads
 * out of the folder is never followed.
 */
export const readDesign = Effect.fn("Designs.readDesign")(function* (
  folder: string,
  previous: DesignState,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const top = yield* optionOnNotFound(fs.readDirectory(folder));
  if (Option.isNone(top)) return null;

  const files = new Map<string, DesignFile>();
  const assets = new Map<string, string>();
  const skipped: Array<string> = [];
  const unread: Array<string> = [];
  const folders: Array<string> = [folder];
  let count = 0;

  /** A file or folder that did not answer keeps what the last read had of it: no removal. */
  const keepPrevious = (file: string) => {
    const under = (name: string) => name === file || name.startsWith(`${file}/`);
    let kept = false;
    for (const [name, text] of previous.files)
      if (under(name)) {
        files.set(name, text);
        kept = true;
      }
    for (const [name, revision] of previous.assets)
      if (under(name)) {
        assets.set(name, revision);
        kept = true;
      }
    if (!kept) unread.push(file);
  };

  const visit = (
    dir: string,
    prefix: string,
    entries: ReadonlyArray<string>,
    depth: number,
  ): Effect.Effect<void, never, FileSystem.FileSystem> =>
    Effect.gen(function* () {
      for (const entry of [...entries].toSorted()) {
        const file = prefix === "" ? entry : `${prefix}/${entry}`;
        if (!isDesignFileName(file) || entry === "node_modules") continue;
        const absolute = path.join(dir, entry);
        // Gone since its folder was listed: left out. Not answering: kept as last seen.
        const real = yield* Effect.result(fs.realPath(absolute));
        if (real._tag === "Failure") {
          if (!isNotFound(real.failure)) keepPrevious(file);
          continue;
        }
        if (!real.success.startsWith(`${folder}/`)) continue;
        const info = yield* Effect.result(fs.stat(absolute));
        if (info._tag === "Failure") {
          if (!isNotFound(info.failure)) keepPrevious(file);
          continue;
        }
        if (info.success.type === "Directory") {
          if (depth >= DESIGN_FOLDER_DEPTH) continue;
          folders.push(absolute);
          const children = yield* Effect.result(fs.readDirectory(absolute));
          if (children._tag === "Failure") {
            if (!isNotFound(children.failure)) keepPrevious(file);
            continue;
          }
          yield* visit(absolute, file, children.success, depth + 1);
          continue;
        }
        if (info.success.type !== "File" || ++count > DESIGN_FILE_COUNT) continue;
        if (isDesignAssetFile(file)) {
          assets.set(file, assetRevisionOf(Number(info.success.size), mtimeOf(info.success)));
          continue;
        }
        if (!isDesignTextFile(file)) continue;
        if (Number(info.success.size) > DESIGN_FILE_MAX_BYTES) {
          skipped.push(file);
          continue;
        }
        const read = yield* Effect.result(readSettled(absolute));
        if (read._tag === "Failure" && isNotFound(read.failure)) continue;
        if (read._tag === "Failure" || Option.isNone(read.success)) {
          keepPrevious(file);
          continue;
        }
        const bytes = read.success;
        const revision = revisionOf(bytes.value);
        const before = previous.files.get(file);
        files.set(
          file,
          before?.revision === revision
            ? before
            : { file, revision, text: decoder.decode(bytes.value) },
        );
      }
    });

  yield* visit(folder, "", top.value, 0);
  return { files, assets, skipped, unread, folders } satisfies DesignState;
});

/** What changed from `before` to `after`: new or other revisions, and what is gone. */
export const diffDesign = (before: DesignState, after: DesignState) => {
  const files = [...after.files.values()].filter(
    (file) => before.files.get(file.file)?.revision !== file.revision,
  );
  const assets = [...after.assets].filter(
    ([file, revision]) => before.assets.get(file) !== revision,
  );
  const removed = [
    ...[...before.files.keys()].filter((file) => !after.files.has(file)),
    ...[...before.assets.keys()].filter((file) => !after.assets.has(file)),
  ];
  return { files, assets, removed };
};
