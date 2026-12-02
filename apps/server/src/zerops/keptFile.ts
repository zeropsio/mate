import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as PlatformError from "effect/PlatformError";
import * as Schema from "effect/Schema";

type KeptRead<A> =
  | { readonly kind: "absent" }
  | { readonly kind: "read"; readonly value: A }
  | {
      readonly kind: "unreadable";
      readonly reason: PlatformError.PlatformError["reason"]["_tag"] | "invalid-document";
    };

export const readKept = Effect.fnUntraced(function* <A>(
  file: string,
  decode: (text: string) => Option.Option<A>,
) {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(file).pipe(
    Effect.match({
      onFailure: ({ reason }): KeptRead<A> =>
        reason._tag === "NotFound"
          ? { kind: "absent" }
          : { kind: "unreadable", reason: reason._tag },
      onSuccess: (text): KeptRead<A> => {
        const decoded = decode(text);
        return Option.isSome(decoded)
          ? { kind: "read", value: decoded.value }
          : { kind: "unreadable", reason: "invalid-document" };
      },
    }),
  );
});

/** When HQ owns the fact, its next word may replace the unreadable local copy. */
export const readHqKept = Effect.fnUntraced(function* <A>(
  file: string,
  decode: (text: string) => Option.Option<A>,
) {
  const read = yield* readKept(file, decode);
  if (read.kind === "unreadable") {
    yield* Effect.logWarning("zerops kept file: HQ's last word could not be read", {
      file,
      reason: read.reason,
    });
  }
  return read.kind === "read" ? Option.some(read.value) : Option.none();
});

const setAside = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const saved = `${file}.unreadable-${yield* Clock.currentTimeMillis}`;
  if (yield* fs.exists(saved)) {
    return yield* PlatformError.systemError({
      _tag: "AlreadyExists",
      module: "FileSystem",
      method: "rename",
      pathOrDescriptor: saved,
    });
  }
  yield* fs.rename(file, saved);
  return saved;
});

const decodeRecord = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)),
);
const noEntries: Readonly<Record<string, unknown>> = {};

/** Ledger records belong to this Mate. A failed move bars writes for this lifetime. */
export const readKeptLedger = Effect.fnUntraced(function* (file: string) {
  const read = yield* readKept(file, decodeRecord);
  if (read.kind === "read") return read.value;
  if (read.kind === "unreadable") {
    yield* setAside(file).pipe(
      Effect.tap((saved) =>
        Effect.logError("zerops ledger: unreadable file set aside", {
          file,
          saved,
          reason: read.reason,
        }),
      ),
      Effect.tapError((error) =>
        Effect.logError("zerops ledger: unreadable file could not be set aside; writes disabled", {
          file,
          reason: read.reason,
          rename: error.reason._tag,
        }),
      ),
    );
  }
  return noEntries;
});

/** The owner serializes writes. A failed write leaves the previous whole file. */
export const replaceWhole = Effect.fnUntraced(function* (file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.dirname(file);
  const staged = path.join(directory, `.${path.basename(file)}.next`);
  const encoder = new TextEncoder();
  return (contents: string) =>
    Effect.gen(function* () {
      yield* fs.makeDirectory(directory, { recursive: true, mode: 0o700 });
      yield* Effect.scoped(
        Effect.gen(function* () {
          const next = yield* fs.open(staged, { flag: "w", mode: 0o600 });
          yield* next.writeAll(encoder.encode(contents));
          yield* next.sync;
        }),
      ).pipe(
        Effect.andThen(fs.rename(staged, file)),
        Effect.onError(() => fs.remove(staged, { force: true }).pipe(Effect.ignore)),
      );
    });
});
