/**
 * Who signed each login in last, as this server saw it: the one record of whose a login is.
 *
 * The turn gate (`ZeropsProjectSigners`), the logins' rows and the Mate's overview to its HQ all
 * go by it. One writer: the person this server watched sign a login in — the subject of the door
 * session that started it. The record outlives a restart in the server's state directory
 * (`sign-ins.json`, `{ [key]: { by, at, cleared? } }`), each sign-in kept with when it happened by
 * this server's clock (`at`). HQ keeps no map the Mate reads back: a login whose signer this
 * server never recorded is nobody's (d_da24f008), and its person signs it in again here.
 *
 * When the credential goes, its entry becomes display history (`cleared`) and never authorizes a
 * turn.
 *
 * @module zeropsSignIns
 */
import { ZeropsUserId } from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { ServerConfig } from "../config.ts";
import { readKept } from "./keptFile.ts";

/** One login's latest signer. */
export interface SignInRecord {
  readonly by: ZeropsUserId;
  /** Display history only after logout; never credential authority. */
  readonly credentialCleared?: true;
}

export type SignInRecords = Readonly<Record<string, SignInRecord>>;

export interface SignInStore {
  /** Current credential authority, by signer key; excludes logout history. */
  readonly load: Effect.Effect<SignInRecords>;
  /** The last recorded signer, including logins whose credentials are gone. */
  readonly lastSigners: Effect.Effect<Readonly<Record<string, ZeropsUserId>>>;
  /** When the last recorded signer signed each login in (ISO 8601), before a restart too. */
  readonly signedAt: Effect.Effect<Readonly<Record<string, string>>>;
  /** Records that `record.by` signed the login `key` in now, stamped with this server's clock. */
  readonly save: (key: string, record: SignInRecord) => Effect.Effect<void>;
  readonly clear: (key: string) => Effect.Effect<void>;
  /** The last named owner whose hand-over this server handled. Used only for sign-out. */
  readonly offboardedOwner: Effect.Effect<ZeropsUserId | undefined>;
  readonly rememberOffboardedOwner: (owner: ZeropsUserId) => Effect.Effect<void>;
  /** Fires after each save or clear that moved a record: whose a login is may have moved. */
  readonly changes: Stream.Stream<void>;
}

/** Current authority excludes display history left by a credential that went. */
const activeRecords = (records: SignInRecords): SignInRecords =>
  Object.fromEntries(Object.entries(records).filter(([, record]) => !record.credentialCleared));
const lastSignersOf = (records: SignInRecords): Readonly<Record<string, ZeropsUserId>> =>
  Object.fromEntries(Object.entries(records).map(([key, record]) => [key, record.by]));

/**
 * A sign-in watched here: who signed the login in, when (ISO 8601) by this server's clock, and
 * whether its credential went since.
 */
const SignIn = Schema.Struct({
  by: ZeropsUserId,
  at: Schema.String,
  cleared: Schema.optionalKey(Schema.Literal(true)),
});
const SignIns = Schema.Record(Schema.String, SignIn);
type SignIns = typeof SignIns.Type;
const decodeSignIns = Schema.decodeUnknownOption(Schema.fromJsonString(SignIns));
const encodeSignIns = Schema.encodeEffect(Schema.fromJsonString(SignIns));

const recordsOf = (kept: SignIns): SignInRecords =>
  Object.fromEntries(
    Object.entries(kept).map(([key, { by, cleared }]) => [
      key,
      cleared === true ? { by, credentialCleared: true as const } : { by },
    ]),
  );

/** Where the record outlives the process. */
export interface SignInsKeep {
  readonly read: Effect.Effect<SignIns>;
  readonly write: (all: SignIns) => Effect.Effect<void>;
}

const keptNowhere: SignInsKeep = { read: Effect.succeed({}), write: () => Effect.void };

interface OffboardedOwnerKeep {
  readonly read: Effect.Effect<ZeropsUserId | undefined>;
  readonly write: (owner: ZeropsUserId) => Effect.Effect<void>;
}

const ownerNotKept: OffboardedOwnerKeep = {
  read: Effect.succeed(undefined),
  write: () => Effect.void,
};

const OwnerJson = Schema.fromJsonString(ZeropsUserId);
const decodeOwner = Schema.decodeUnknownEffect(OwnerJson);
const encodeOwner = Schema.encodeEffect(OwnerJson);

const offboardedOwnerFile = (at: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return {
      read: fs.readFileString(at).pipe(
        Effect.flatMap(decodeOwner),
        Effect.catch((error) =>
          error._tag === "PlatformError" && error.reason._tag === "NotFound"
            ? Effect.succeed(undefined)
            : Effect.logWarning("zerops sign-ins: owner unreadable", { reason: error._tag }).pipe(
                Effect.as(undefined),
              ),
        ),
      ),
      write: (owner) =>
        encodeOwner(owner).pipe(
          Effect.flatMap((contents) => writeFileStringAtomically({ filePath: at, contents })),
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.catch((error) =>
            Effect.logWarning("zerops sign-ins: owner not kept", { reason: error._tag }),
          ),
          Effect.uninterruptible,
        ),
    } satisfies OffboardedOwnerKeep;
  });

/**
 * The record as one JSON file at `at`, replaced whole in one rename. A missing file is no sign-in
 * yet; an unreadable one or a failed write is logged and leaves the record this process holds.
 */
export const signInsFile = (at: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return {
      read: readKept(at, decodeSignIns).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.flatMap((kept) => {
          switch (kept.kind) {
            case "read":
              return Effect.succeed(kept.value);
            case "absent":
              return Effect.succeed({});
            case "unreadable":
              return Effect.logWarning("zerops sign-ins: record unreadable", {
                reason: kept.reason,
              }).pipe(Effect.as({}));
          }
        }),
      ),
      write: (all) =>
        encodeSignIns(all).pipe(
          Effect.flatMap((contents) =>
            writeFileStringAtomically({ filePath: at, contents, replaceSymlink: true }),
          ),
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.catch((error) =>
            Effect.logWarning("zerops sign-ins: record not kept", { reason: error._tag }),
          ),
          Effect.uninterruptible,
        ),
    } satisfies SignInsKeep;
  });

/** The store over `keep`: what it kept before, then each sign-in and clear, kept in order. */
export const memorySignInStore = (
  keep: SignInsKeep = keptNowhere,
  ownerKeep: OffboardedOwnerKeep = ownerNotKept,
) =>
  Effect.gen(function* () {
    const kept = yield* Ref.make<SignIns>(yield* keep.read);
    const offboardedOwner = yield* Ref.make(yield* ownerKeep.read);
    // One write at a time, in the order the sign-ins were kept.
    const writes = yield* Semaphore.make(1);
    const moved = yield* PubSub.unbounded<void>();
    const told = PubSub.publish(moved, undefined);
    const records = Ref.get(kept).pipe(Effect.map(recordsOf));
    /** Applies `change` to the record and keeps it; whether it moved anything. */
    const update = (change: (current: SignIns) => SignIns | undefined) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          const next = change(yield* Ref.get(kept));
          if (next === undefined) return false;
          yield* keep.write(next);
          yield* Ref.set(kept, next);
          return true;
        }),
      );
    return {
      load: Effect.map(records, activeRecords),
      lastSigners: Effect.map(records, lastSignersOf),
      signedAt: Ref.get(kept).pipe(
        Effect.map((current) =>
          Object.fromEntries(Object.entries(current).map(([key, { at }]) => [key, at])),
        ),
      ),
      save: (key, record) =>
        DateTime.now.pipe(
          Effect.flatMap((now) =>
            update((current) => ({
              ...current,
              [key]: { by: record.by, at: DateTime.formatIso(now) },
            })),
          ),
          Effect.andThen(told),
        ),
      clear: (key) =>
        update((current) => {
          const entry = current[key];
          return entry === undefined || entry.cleared === true
            ? undefined
            : { ...current, [key]: { ...entry, cleared: true as const } };
        }).pipe(Effect.flatMap((cleared) => (cleared ? told : Effect.void))),
      offboardedOwner: Ref.get(offboardedOwner),
      rememberOffboardedOwner: (owner) =>
        ownerKeep.write(owner).pipe(Effect.andThen(Ref.set(offboardedOwner, owner))),
      changes: Stream.fromPubSub(moved),
    } satisfies SignInStore;
  });

/**
 * The one store of a running server: the login walker writes it, and the gate, the logins' rows
 * and the Mate's overview read it.
 */
export class ZeropsSignIns extends Context.Service<ZeropsSignIns, SignInStore>()(
  "t3/zerops/zeropsSignIns",
) {}

export const signInStoreAt = (stateDir: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    return yield* memorySignInStore(
      yield* signInsFile(path.join(stateDir, "sign-ins.json")),
      yield* offboardedOwnerFile(path.join(stateDir, "sign-ins-owner.json")),
    );
  });

export const layer = Layer.effect(
  ZeropsSignIns,
  Effect.flatMap(ServerConfig, (config) => signInStoreAt(config.stateDir)),
);
