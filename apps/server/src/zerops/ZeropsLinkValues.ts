/**
 * ZeropsLinkValues — the down link values this Mate holds, each with HQ's version (mate-hq
 * `spec/protocol.md`, "Deliveries and link values").
 *
 * HQ owns each fact. The Mate holds the latest it heard so it can act while HQ is unreachable, and
 * names in every hello the version of each kind it holds (`acked`), so HQ sends only another one.
 * One file in the server's state directory, `link-values.json`, `{ [kind]: { version, … } }`,
 * replaced whole in one rename: `owner` and `chief` keep their value here; the Observe credential
 * keeps its own in its file, and only its version here. The Git credential and the provider keys
 * live in the server's memory only (`ZeropsGitCredential`, `ZeropsAutomation`), so their versions
 * do too, and a restart asks HQ for them again. A version is recorded after its value was kept, so
 * one the hello names is always held. One writer: the HQ link. A missing or unreadable file holds
 * nothing, and HQ sends every value again.
 *
 * @module ZeropsLinkValues
 */
import { ZeropsUserId } from "@t3tools/contracts";
import type { DownValueKind, LinkVersions } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { ServerConfig } from "../config.ts";
import { readHqKept } from "./keptFile.ts";

const Version = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const Versioned = Schema.Struct({ version: Version });

const LinkValuesDocument = Schema.Struct({
  owner: Schema.optionalKey(
    Schema.Struct({ version: Version, userId: Schema.NullOr(ZeropsUserId) }),
  ),
  chief: Schema.optionalKey(
    Schema.Struct({ version: Version, projectId: Schema.NullOr(Schema.String) }),
  ),
  "observe-credential": Schema.optionalKey(Versioned),
});
export type LinkValuesDocument = typeof LinkValuesDocument.Type;

const LinkValuesJson = Schema.fromJsonString(LinkValuesDocument);
const decodeDocument = Schema.decodeUnknownOption(LinkValuesJson);
const encodeDocument = Schema.encodeEffect(LinkValuesJson);

/** A value kind whose value its own writer keeps: only its version is held here. */
export type VersionOnlyKind = Exclude<DownValueKind, "owner" | "chief">;

export interface LinkValues {
  /** What this server held when it started. */
  readonly kept: LinkValuesDocument;
  /** The version of each kind held now: the hello's `acked`. */
  readonly acked: Effect.Effect<LinkVersions>;
  /** Holds HQ's owner, `null` for none, at its version. */
  readonly holdOwner: (version: number, userId: ZeropsUserId | null) => Effect.Effect<void>;
  /** Holds the project HQ's Chief mark names, `null` for none, at its version. */
  readonly holdChief: (version: number, projectId: string | null) => Effect.Effect<void>;
  /**
   * Records that the value of `kind` at `version` was kept by its own writer; `undefined`: the
   * Mate holds none now (a revoked credential).
   */
  readonly held: (kind: VersionOnlyKind, version: number | undefined) => Effect.Effect<void>;
}

export class ZeropsLinkValues extends Context.Service<ZeropsLinkValues, LinkValues>()(
  "t3/zerops/ZeropsLinkValues",
) {}

const versionsOf = (document: LinkValuesDocument): LinkVersions =>
  Object.fromEntries(
    Object.entries(document).flatMap(([kind, value]) =>
      value === undefined ? [] : [[kind, value.version] as const],
    ),
  );

/** `record` without its member `key`. */
const without = <T extends object>(record: T, key: string): T =>
  Object.fromEntries(Object.entries(record).filter(([member]) => member !== key)) as T;

/** The values over a keeper: `keep` writes the whole document, `kept` what it held at start. */
export const makeLinkValues = (
  kept: LinkValuesDocument,
  keep: (document: LinkValuesDocument) => Effect.Effect<void>,
) =>
  Effect.gen(function* () {
    const current = yield* Ref.make(kept);
    const inMemory = yield* Ref.make<LinkVersions>({});
    const writes = yield* Semaphore.make(1);
    const update = (next: (document: LinkValuesDocument) => LinkValuesDocument) =>
      writes.withPermits(1)(
        Effect.uninterruptible(Ref.updateAndGet(current, next).pipe(Effect.flatMap(keep))),
      );
    return {
      kept,
      acked: Effect.all([Ref.get(current), Ref.get(inMemory)]).pipe(
        Effect.map(([document, versions]) => ({ ...versionsOf(document), ...versions })),
      ),
      holdOwner: (version, userId) =>
        update((document) => ({ ...document, owner: { version, userId } })),
      holdChief: (version, projectId) =>
        update((document) => ({ ...document, chief: { version, projectId } })),
      held: (kind, version) =>
        kind === "observe-credential"
          ? update((document) =>
              version === undefined
                ? without(document, kind)
                : { ...document, "observe-credential": { version } },
            )
          : Ref.update(inMemory, (versions) =>
              version === undefined ? without(versions, kind) : { ...versions, [kind]: version },
            ),
    } satisfies LinkValues;
  });

/** Values held in memory only: nothing outlives the process. */
export const memoryLinkValues = (kept: LinkValuesDocument = {}) =>
  makeLinkValues(kept, () => Effect.void);

/** The values kept in `link-values.json` under `stateDir`. */
export const linkValuesAt = (stateDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(stateDir, "link-values.json");
    const kept = Option.getOrElse(yield* readHqKept(file, decodeDocument), () => ({}));
    return yield* makeLinkValues(kept, (document) =>
      encodeDocument(document).pipe(
        Effect.flatMap((contents) => writeFileStringAtomically({ filePath: file, contents })),
        Effect.provideService(FileSystem.FileSystem, fs),
        Effect.provideService(Path.Path, path),
        Effect.catch((error) =>
          Effect.logWarning("zerops link values: not kept", { reason: error._tag }),
        ),
      ),
    );
  });

/** The one holder of a running server: the HQ link writes it, the owner and the Chief read it. */
export const layer = Layer.effect(
  ZeropsLinkValues,
  Effect.flatMap(ServerConfig, (config) => linkValuesAt(config.stateDir)),
);
