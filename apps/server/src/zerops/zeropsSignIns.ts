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
interface SignInRecord {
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
  /** The last named owner whose hand-over is handled or in `owed`. Used only for sign-out. */
  readonly offboardedOwner: Effect.Effect<ZeropsUserId | undefined>;
  readonly rememberOffboardedOwner: (owner: ZeropsUserId) => Effect.Effect<void>;
  /** The logins offboarding still has to sign out, across a restart. */
  readonly owed: Effect.Effect<ReadonlyArray<OwedSignOut>>;
  /** Replaces the whole list; answers whether it outlives a restart. */
  readonly keepOwed: (owed: ReadonlyArray<OwedSignOut>) => Effect.Effect<boolean>;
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

/** A login offboarding signs out until it is gone (`ZeropsOffboarding`). */
const OwedSignOut = Schema.Struct({
  /** Its signer key. */
  login: Schema.String,
  /** Whose sign-in is to go; `null` where nobody was recorded. One another records later stays. */
  signer: Schema.NullOr(ZeropsUserId),
  because: Schema.Literals(["handed-over", "owner-lost", "left", "no-access"]),
  /** When it was first owed (ISO 8601), by this server's clock. */
  since: Schema.String,
  /** How many sign-outs of it left something. */
  tries: Schema.Number,
  /** What the last one left (`SignOutLeft`); empty before the first, or where it did not say. */
  left: Schema.Array(Schema.String),
  /** The sessions it left were opened before this (ISO 8601); a later one is another person's. */
  sessionsBefore: Schema.String,
});
export type OwedSignOut = typeof OwedSignOut.Type;
const OwedSignOuts = Schema.fromJsonString(Schema.Array(OwedSignOut));

const recordsOf = (kept: SignIns): SignInRecords =>
  Object.fromEntries(
    Object.entries(kept).map(([key, { by, cleared }]) => [
      key,
      cleared === true ? { by, credentialCleared: true as const } : { by },
    ]),
  );

/** Where a record outlives the process; `write` answers whether it was kept. */
interface Keep<A> {
  readonly read: Effect.Effect<A>;
  readonly write: (all: A) => Effect.Effect<boolean>;
}

const keptNowhere = <A>(empty: A): Keep<A> => ({
  read: Effect.succeed(empty),
  write: () => Effect.succeed(true),
});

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
 * The `what` as one JSON file at `at`, replaced whole in one rename. A missing file is `empty`;
 * an unreadable one or a failed write is logged and leaves what this process holds.
 */
const keptFile = <A>(at: string, what: string, codec: Schema.Codec<A, string>, empty: A) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return {
      read: readKept(at, Schema.decodeUnknownOption(codec)).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.flatMap((kept) => {
          switch (kept.kind) {
            case "read":
              return Effect.succeed(kept.value);
            case "absent":
              return Effect.succeed(empty);
            case "unreadable":
              return Effect.logWarning(`zerops sign-ins: ${what} unreadable`, {
                reason: kept.reason,
              }).pipe(Effect.as(empty));
          }
        }),
      ),
      write: (all) =>
        Schema.encodeEffect(codec)(all).pipe(
          Effect.flatMap((contents) =>
            writeFileStringAtomically({ filePath: at, contents, replaceSymlink: true }),
          ),
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.as(true),
          Effect.catch((error) =>
            Effect.logWarning(`zerops sign-ins: ${what} not kept`, { reason: error._tag }).pipe(
              Effect.as(false),
            ),
          ),
          Effect.uninterruptible,
        ),
    } satisfies Keep<A>;
  });

/** The store over `keep`: what it kept before, then each sign-in and clear, kept in order. */
export const memorySignInStore = (
  keep: Keep<SignIns> = keptNowhere<SignIns>({}),
  ownerKeep: OffboardedOwnerKeep = ownerNotKept,
  owedKeep: Keep<ReadonlyArray<OwedSignOut>> = keptNowhere<ReadonlyArray<OwedSignOut>>([]),
) =>
  Effect.gen(function* () {
    const kept = yield* Ref.make<SignIns>(yield* keep.read);
    const offboardedOwner = yield* Ref.make(yield* ownerKeep.read);
    const owed = yield* Ref.make(yield* owedKeep.read);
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
      owed: Ref.get(owed),
      keepOwed: (all) => Effect.andThen(Ref.set(owed, all), owedKeep.write(all)),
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
      yield* keptFile<SignIns>(
        path.join(stateDir, "sign-ins.json"),
        "record",
        Schema.fromJsonString(SignIns),
        {},
      ),
      yield* offboardedOwnerFile(path.join(stateDir, "sign-ins-owner.json")),
      yield* keptFile<ReadonlyArray<OwedSignOut>>(
        path.join(stateDir, "sign-ins-owed.json"),
        "owed sign-outs",
        OwedSignOuts,
        [],
      ),
    );
  });

export const layer = Layer.effect(
  ZeropsSignIns,
  Effect.flatMap(ServerConfig, (config) => signInStoreAt(config.stateDir)),
);
