// @effect-diagnostics nodeBuiltinImport:off -- a file's inode change time: Effect's File.Info has none.
/**
 * A design folder read from disk as it stands: its text files whole, its pictures and fonts by
 * size and change time, what it left out. A file is taken only once its size and change time
 * hold still across its read, so a file a writer is still writing is never sent half. A text the
 * read before took, whose file the disk shows the same since, is not read again.
 */
import * as NodeFS from "node:fs";

import { DESIGN_FILE_MAX_BYTES, type DesignFile } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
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
  /** How the disk showed each text this read took, and what it took it as. */
  readonly looks: ReadonlyMap<string, FileLook>;
}

/**
 * A file as the disk shows it, in nanoseconds. Its inode change time (ctime) is the one no tool
 * sets back: `touch -r`, `cp -p` or `tar x` give rewritten bytes an old mtime, never an old ctime.
 */
export interface FileIdentity {
  readonly ino: bigint;
  readonly size: bigint;
  readonly mtimeNs: bigint;
  readonly ctimeNs: bigint;
}

/** A file as a look saw it, and whether it changed so near that look that its times may not tell. */
export interface FileSeen {
  readonly identity: FileIdentity;
  readonly racy: boolean;
}

/** A text file as the disk showed it when its bytes were taken, and what they were. */
export interface FileLook extends FileSeen {
  readonly revision: string;
}

export const EMPTY_DESIGN: DesignState = {
  files: new Map(),
  assets: new Map(),
  skipped: [],
  unread: [],
  folders: [],
  looks: new Map(),
};

/**
 * How long after a file's change a look cannot tell it from a later write of the same size: two
 * writes within one step of the disk's clock carry the same times (Linux stamps inodes from a
 * coarse clock tick), with room for a second's step.
 */
const RACY_MS = 1_000;

/** How the disk shows a file now, a link followed; null where it does not answer. */
export const identityOf = (absolute: string): Effect.Effect<FileIdentity | null> =>
  Effect.promise(() =>
    NodeFS.promises.stat(absolute, { bigint: true }).then(
      (info) => ({ ino: info.ino, size: info.size, mtimeNs: info.mtimeNs, ctimeNs: info.ctimeNs }),
      () => null,
    ),
  );

/**
 * When a file was last written, by its inode change time in whole ms as events are stamped: a
 * write or a rename over it moves it, copying with its times or `touch` does not forge it.
 */
export const changedAtOf = (identity: FileIdentity | null): number | null =>
  identity === null ? null : Number(identity.ctimeNs / 1_000_000n);

/** A file as a look at `lookedAt` (ms) saw it. */
export const seenAt = (identity: FileIdentity, lookedAt: number): FileSeen => {
  const changed = identity.ctimeNs > identity.mtimeNs ? identity.ctimeNs : identity.mtimeNs;
  return { identity, racy: Number(changed / 1_000_000n) >= lookedAt - RACY_MS };
};

/**
 * Whether the disk shows a file as a look saw it, so its contents are what that look read: never
 * one changed so near that look that a later write may carry the same times.
 */
export const stillAsSeen = (seen: FileSeen, now: FileIdentity | null): boolean =>
  !seen.racy &&
  now !== null &&
  now.ino === seen.identity.ino &&
  now.size === seen.identity.size &&
  now.mtimeNs === seen.identity.mtimeNs &&
  now.ctimeNs === seen.identity.ctimeNs;
/** The asks of one folder's files that are out at once: they wait on the disk side by side. */
export const READ_CONCURRENCY = 8;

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
 * out of the folder is never followed. A text `previous` took whose file is the same (`FileLook`)
 * keeps what `previous` took. A folder's files are asked side by side, taken in their order.
 */
export const readDesign = Effect.fn("Designs.readDesign")(function* (
  folder: string,
  previous: DesignState,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const top = yield* optionOnNotFound(fs.readDirectory(folder));
  if (Option.isNone(top)) return null;
  const lookedAt = yield* Clock.currentTimeMillis;

  const files = new Map<string, DesignFile>();
  const assets = new Map<string, string>();
  const looks = new Map<string, FileLook>();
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
        const look = previous.looks.get(name);
        if (look !== undefined) looks.set(name, look);
        kept = true;
      }
    for (const [name, revision] of previous.assets)
      if (under(name)) {
        assets.set(name, revision);
        kept = true;
      }
    if (!kept) unread.push(file);
  };

  /** What the walk found, in its order: applied in it once the texts are read. */
  const found: Array<
    | { readonly _tag: "text"; readonly file: string; readonly absolute: string }
    | { readonly _tag: "asset"; readonly file: string; readonly revision: string }
    | { readonly _tag: "keep"; readonly file: string }
    | { readonly _tag: "skip"; readonly file: string }
  > = [];

  /** What `previous` took of a file the disk shows as it was then; null where it must be read. */
  const keptOf = (file: string, now: FileIdentity | null) => {
    const look = previous.looks.get(file);
    const text = previous.files.get(file);
    return look !== undefined &&
      text !== undefined &&
      look.revision === text.revision &&
      stillAsSeen(look, now)
      ? { text, look }
      : null;
  };

  /**
   * What an entry is, where it leads inside the folder; null when gone or leading out; `keep` when
   * it did not answer. A file or folder that is no link stands where it is named: only a link is
   * followed to see where it leads.
   */
  const entryOf = (absolute: string) =>
    Effect.gen(function* () {
      const own = yield* Effect.result(fs.lstat(absolute));
      if (own._tag === "Failure") return isNotFound(own.failure) ? null : ("keep" as const);
      if (own.success.type !== "SymbolicLink") return own.success;
      const real = yield* Effect.result(fs.realPath(absolute));
      if (real._tag === "Failure") return isNotFound(real.failure) ? null : ("keep" as const);
      if (!real.success.startsWith(`${folder}/`)) return null;
      const info = yield* Effect.result(fs.stat(absolute));
      if (info._tag === "Failure") return isNotFound(info.failure) ? null : ("keep" as const);
      return info.success;
    });

  const visit = (
    dir: string,
    prefix: string,
    entries: ReadonlyArray<string>,
    depth: number,
  ): Effect.Effect<void, never, FileSystem.FileSystem> =>
    Effect.gen(function* () {
      const named = [...entries]
        .toSorted()
        .map((entry) => ({ entry, file: prefix === "" ? entry : `${prefix}/${entry}` }))
        .filter(({ entry, file }) => isDesignFileName(file) && entry !== "node_modules");
      const infos = yield* Effect.forEach(named, ({ entry }) => entryOf(path.join(dir, entry)), {
        concurrency: READ_CONCURRENCY,
      });
      for (const [index, { entry, file }] of named.entries()) {
        const info = infos[index]!;
        // Gone since its folder was listed: left out. Not answering: kept as last seen.
        if (info === null) continue;
        if (info === "keep") {
          found.push({ _tag: "keep", file });
          continue;
        }
        const absolute = path.join(dir, entry);
        if (info.type === "Directory") {
          if (depth >= DESIGN_FOLDER_DEPTH) continue;
          folders.push(absolute);
          const children = yield* Effect.result(fs.readDirectory(absolute));
          if (children._tag === "Failure") {
            if (!isNotFound(children.failure)) found.push({ _tag: "keep", file });
            continue;
          }
          yield* visit(absolute, file, children.success, depth + 1);
          continue;
        }
        if (info.type !== "File" || ++count > DESIGN_FILE_COUNT) continue;
        if (isDesignAssetFile(file)) {
          found.push({
            _tag: "asset",
            file,
            revision: assetRevisionOf(Number(info.size), mtimeOf(info)),
          });
          continue;
        }
        if (!isDesignTextFile(file)) continue;
        if (Number(info.size) > DESIGN_FILE_MAX_BYTES) {
          found.push({ _tag: "skip", file });
          continue;
        }
        found.push({ _tag: "text", file, absolute });
      }
    });

  yield* visit(folder, "", top.value, 0);

  // Each text's identity first, then the bytes of those not known from `previous`.
  const identities = yield* Effect.forEach(
    found,
    (one) => (one._tag === "text" ? identityOf(one.absolute) : Effect.succeed(null)),
    { concurrency: READ_CONCURRENCY },
  );
  const kept = found.map((one, index) =>
    one._tag === "text" ? keptOf(one.file, identities[index]!) : null,
  );
  const read = yield* Effect.forEach(
    found,
    (one, index) =>
      one._tag === "text" && kept[index] === null
        ? Effect.result(readSettled(one.absolute))
        : Effect.succeed(null),
    { concurrency: READ_CONCURRENCY },
  );
  for (const [index, one] of found.entries()) {
    if (one._tag === "keep") keepPrevious(one.file);
    else if (one._tag === "skip") skipped.push(one.file);
    else if (one._tag === "asset") assets.set(one.file, one.revision);
    else {
      const known = kept[index];
      if (known != null) {
        files.set(one.file, known.text);
        looks.set(one.file, known.look);
        continue;
      }
      const bytes = read[index]!;
      if (bytes === null || (bytes._tag === "Failure" && isNotFound(bytes.failure))) continue;
      if (bytes._tag === "Failure" || Option.isNone(bytes.success)) {
        keepPrevious(one.file);
        continue;
      }
      const revision = revisionOf(bytes.success.value);
      const before = previous.files.get(one.file);
      files.set(
        one.file,
        before?.revision === revision
          ? before
          : { file: one.file, revision, text: decoder.decode(bytes.success.value) },
      );
      // As the disk showed it before its bytes were read: a change during the read is a change.
      const identity = identities[index];
      if (identity != null) looks.set(one.file, { ...seenAt(identity, lookedAt), revision });
    }
  }
  return { files, assets, skipped, unread, folders, looks } satisfies DesignState;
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
