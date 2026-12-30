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
 * turn. An entry also keeps the account its login last said it is (`account`), so a login whose
 * sign-in ended is still named by it; a new sign-in starts without one until its agent says.
 *
 * @module zeropsSignIns
 */
import { ZeropsAgentLoginError, ZeropsLoginAccount, ZeropsUserId } from "@t3tools/contracts";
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
  /** The account each recorded login last said it is, its sign-in ended or not. */
  readonly accounts: Effect.Effect<Readonly<Record<string, ZeropsLoginAccount>>>;
  /** Keeps what the recorded login `key` says it is now; a login with no record keeps nothing. */
  readonly noteAccount: (key: string, account: ZeropsLoginAccount) => Effect.Effect<void>;
  /**
   * Runs `move`, which gives the login `key` a new credential, and records that `record.by`
   * signed it in now, by this server's clock; without a record the login is nobody's, as if never
   * signed in here.
   *
   * Another person's record is cleared on disk before `move`, so a restart never reads them as the
   * signer of the new credential. If that write fails, nothing moves and `save` fails. Once the
   * credential moved the sign-in took: a record that cannot be written is lost at a restart.
   */
  readonly save: (
    key: string,
    record: SignInRecord | undefined,
    move?: Effect.Effect<void, ZeropsAgentLoginError>,
  ) => Effect.Effect<void, ZeropsAgentLoginError>;
  readonly clear: (key: string) => Effect.Effect<void>;
  /** The last named owner whose hand-over is handled or in `owed`. Used only for sign-out. */
  readonly offboardedOwner: Effect.Effect<ZeropsUserId | undefined>;
  readonly rememberOffboardedOwner: (owner: ZeropsUserId) => Effect.Effect<void>;
  /** The organization HQ last held the Mate in, once the sign-outs its move owes are kept. */
  readonly organization: Effect.Effect<string | undefined>;
  readonly rememberOrganization: (orgId: string) => Effect.Effect<void>;
  /** The logins offboarding still has to sign out, across a restart. */
  readonly owed: Effect.Effect<ReadonlyArray<OwedSignOut>>;
  /** Replaces the whole list; answers whether it outlives a restart. */
  readonly keepOwed: (owed: ReadonlyArray<OwedSignOut>) => Effect.Effect<boolean>;
  /** Fires after each save, clear or noted account that moved a record. */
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
  account: Schema.optionalKey(ZeropsLoginAccount),
});
const SignIns = Schema.Record(Schema.String, SignIn);
type SignIns = typeof SignIns.Type;

/** A login offboarding signs out until it is gone (`ZeropsOffboarding`). */
const OwedSignOut = Schema.Struct({
  /** Its signer key. */
  login: Schema.String,
  /** Whose sign-in is to go; `null` where nobody was recorded. One another records later stays. */
  signer: Schema.NullOr(ZeropsUserId),
  because: Schema.Literals([
    "handed-over",
    "owner-lost",
    "left",
    "no-access",
    "other-organization",
  ]),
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

/** `key` as display history, when anybody but `by` is its signer. */
const withoutOther = (all: SignIns, key: string, by?: ZeropsUserId): SignIns => {
  const entry = all[key];
  return entry === undefined || entry.cleared === true || entry.by === by
    ? all
    : { ...all, [key]: { ...entry, cleared: true } };
};

/** Where a record outlives the process; `write` answers whether it was kept. */
interface Keep<A> {
  /** A malformed document names nobody. A failed read leaves the contents unknown. */
  readonly read: Effect.Effect<A | undefined | "unavailable">;
  readonly write: (all: A) => Effect.Effect<boolean>;
}

const keptNowhere = <A>(empty: A): Keep<A> => ({
  read: Effect.succeed(empty),
  write: () => Effect.succeed(true),
});

/** The one last word a pass went by; one missing or unreadable is `undefined`. */
interface LastKeep<A> {
  readonly read: Effect.Effect<A | undefined>;
  readonly write: (last: A) => Effect.Effect<void>;
}

const lastNotKept = {
  read: Effect.succeed(undefined),
  write: () => Effect.void,
};

const lastFile = <A extends string>(at: string, what: string, word: Schema.Codec<A, string>) =>
  Effect.gen(function* () {
    const codec = Schema.fromJsonString(word);
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return {
      read: Effect.gen(function* () {
        const kept = yield* readKept(at, Schema.decodeUnknownOption(codec));
        if (kept.kind === "read") return kept.value;
        if (kept.kind === "unreadable")
          yield* Effect.logWarning(`zerops sign-ins: ${what} unreadable`, { reason: kept.reason });
        return undefined;
      }).pipe(Effect.provideService(FileSystem.FileSystem, fs)),
      write: (last) =>
        Schema.encodeEffect(codec)(last).pipe(
          Effect.flatMap((contents) => writeFileStringAtomically({ filePath: at, contents })),
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.catch((error) =>
            Effect.logWarning(`zerops sign-ins: ${what} not kept`, { reason: error._tag }),
          ),
          Effect.uninterruptible,
        ),
    } satisfies LastKeep<A>;
  });

/**
 * The `what` as one JSON file at `at`, replaced whole in one rename. A missing file is `empty`,
 * a malformed one reads as `undefined` and one that could not be read as `unavailable`, both
 * logged; a failed write is logged.
 */
const keptFile = <A>(at: string, what: string, codec: Schema.Codec<A, string>, empty: A) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return {
      read: readKept(at, Schema.decodeUnknownOption(codec)).pipe(
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.flatMap((kept): Keep<A>["read"] => {
          switch (kept.kind) {
            case "read":
              return Effect.succeed(kept.value);
            case "absent":
              return Effect.succeed(empty);
            case "unreadable":
              return Effect.logWarning(`zerops sign-ins: ${what} unreadable`, {
                reason: kept.reason,
              }).pipe(Effect.as(kept.reason === "invalid-document" ? undefined : "unavailable"));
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
  ownerKeep: LastKeep<ZeropsUserId> = lastNotKept,
  owedKeep: Keep<ReadonlyArray<OwedSignOut>> = keptNowhere<ReadonlyArray<OwedSignOut>>([]),
  organizationKeep: LastKeep<string> = lastNotKept,
) =>
  Effect.gen(function* () {
    let onDisk = yield* keep.read;
    const kept = yield* Ref.make<SignIns>(onDisk === "unavailable" ? {} : (onDisk ?? {}));
    const offboardedOwner = yield* Ref.make(yield* ownerKeep.read);
    const organization = yield* Ref.make(yield* organizationKeep.read);
    const outstanding = yield* owedKeep.read;
    const owed = yield* Ref.make<ReadonlyArray<OwedSignOut>>(
      outstanding === "unavailable" ? [] : (outstanding ?? []),
    );
    // One write at a time, in the order the sign-ins were kept.
    const writes = yield* Semaphore.make(1);
    const moved = yield* PubSub.unbounded<void>();
    const told = PubSub.publish(moved, undefined);
    // A read waits for a move under way: a hand-over that ended a sign-in meanwhile finds its signer.
    const current = writes.withPermits(1)(Ref.get(kept));
    const recover = Effect.gen(function* () {
      if (onDisk !== "unavailable") return onDisk;
      const found = yield* keep.read;
      if (found !== "unavailable") {
        yield* Ref.set(kept, found ?? {});
        onDisk = found;
        yield* told;
      }
      return found;
    });
    const snapshot = Effect.suspend(() =>
      onDisk === "unavailable"
        ? writes.withPermits(1)(Effect.andThen(recover, Ref.get(kept)))
        : current,
    );
    const records = Effect.map(snapshot, recordsOf);
    const write = (all: SignIns) =>
      keep.write(all).pipe(
        Effect.tap((written) =>
          Effect.sync(() => {
            if (written) onDisk = all;
          }),
        ),
      );
    const unavailable = () =>
      new ZeropsAgentLoginError({
        reason: "unavailable",
        detail: "This Mate could not save who signs in, so the login stays as it was. Try again.",
      });
    const save: SignInStore["save"] = (key, record, move = Effect.void) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          const known = yield* recover;
          if (known === "unavailable") return yield* unavailable();
          const before = yield* Ref.get(kept);
          const cleared = withoutOther(before, key, record?.by);
          if (known === undefined || withoutOther(known, key, record?.by) !== known) {
            // A malformed document cannot authorise a former signer.
            if (!(yield* write(cleared)) && known !== undefined) {
              return yield* unavailable();
            }
          }
          yield* Ref.set(kept, cleared);
          yield* move.pipe(
            Effect.tapError(() =>
              Effect.andThen(
                Ref.set(kept, before),
                Effect.suspend(() => (onDisk === before ? Effect.void : write(before))),
              ),
            ),
          );
          const at = DateTime.formatIso(yield* DateTime.now);
          const next =
            record === undefined
              ? Object.fromEntries(Object.entries(cleared).filter(([kept]) => kept !== key))
              : { ...cleared, [key]: { by: record.by, at } };
          yield* Ref.set(kept, next);
          if (onDisk !== next) yield* write(next);
          yield* told;
        }).pipe(Effect.uninterruptible),
      );
    const clear: SignInStore["clear"] = (key) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          if ((yield* recover) === "unavailable") return;
          const before = yield* Ref.get(kept);
          const next = withoutOther(before, key);
          if (next === before) return;
          yield* write(next);
          yield* Ref.set(kept, next);
          yield* told;
        }),
      );
    const noteAccount: SignInStore["noteAccount"] = (key, account) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          const before = yield* Ref.get(kept);
          const entry = before[key];
          if (
            entry === undefined ||
            (entry.account?.email === account.email && entry.account?.plan === account.plan)
          )
            return;
          const next = { ...before, [key]: { ...entry, account } };
          yield* Ref.set(kept, next);
          yield* write(next);
          yield* told;
        }),
      );
    return {
      load: Effect.map(records, activeRecords),
      lastSigners: Effect.map(records, lastSignersOf),
      signedAt: Effect.map(snapshot, (all) =>
        Object.fromEntries(Object.entries(all).map(([key, { at }]) => [key, at])),
      ),
      accounts: Effect.map(current, (all) =>
        Object.fromEntries(
          Object.entries(all).flatMap(([key, { account }]) =>
            account === undefined ? [] : [[key, account] as const],
          ),
        ),
      ),
      noteAccount,
      save,
      clear,
      offboardedOwner: Ref.get(offboardedOwner),
      rememberOffboardedOwner: (owner) =>
        ownerKeep.write(owner).pipe(Effect.andThen(Ref.set(offboardedOwner, owner))),
      organization: Ref.get(organization),
      rememberOrganization: (orgId) =>
        organizationKeep.write(orgId).pipe(Effect.andThen(Ref.set(organization, orgId))),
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
      yield* lastFile(path.join(stateDir, "sign-ins-owner.json"), "owner", ZeropsUserId),
      yield* keptFile<ReadonlyArray<OwedSignOut>>(
        path.join(stateDir, "sign-ins-owed.json"),
        "owed sign-outs",
        OwedSignOuts,
        [],
      ),
      yield* lastFile(
        path.join(stateDir, "sign-ins-organization.json"),
        "organization",
        Schema.String,
      ),
    );
  });

export const layer = Layer.effect(
  ZeropsSignIns,
  Effect.flatMap(ServerConfig, (config) => signInStoreAt(config.stateDir)),
);
