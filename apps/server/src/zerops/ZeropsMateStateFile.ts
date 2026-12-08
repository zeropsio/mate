import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "../atomicWrite.ts";

const MateStateDocument = Schema.Struct({
  link: Schema.Literals(["linked", "not-linked"]),
  reason: Schema.optionalKey(Schema.String),
  heardAt: Schema.NullOr(Schema.String),
});
type MateStateDocument = typeof MateStateDocument.Type;

const encodeDocument = Schema.encodeEffect(Schema.fromJsonString(MateStateDocument));

/** Why the Mate is not linked now that a link ended, was refused, or could not be dialled. */
export type MateLinkEnd =
  | "closed"
  | "key_refused"
  | "key_unresolved"
  | "no_public_origin"
  | "no_key";

export interface MateStateFile {
  /** A `state` frame arrived at `heardAtMs`. */
  readonly linked: (heardAtMs: number) => Effect.Effect<void>;
  readonly notLinked: (reason: MateLinkEnd) => Effect.Effect<void>;
}

/**
 * Whether the Mate's link is up, and when it last heard HQ's state, in the one file zcp reads
 * (zcp `docs/spec-mate.md` §2.8): `{link, reason?, heardAt}`, replaced whole in one rename, so zcp
 * never reads half of one. The Mate's state itself is HQ's: zcp asks HQ for it, the file carries
 * none. A start writes `not-linked`, `starting`; the scope's end writes `stopped`.
 */
export const makeMateStateFile = (at: string) =>
  Effect.gen(function* () {
    const writes = yield* Semaphore.make(1);
    const fileServices = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
    let heardAt: string | null = null;
    // A dial loop retrying with the same reason replaces nothing, so zcp's watch is not woken.
    let written: string | undefined;

    const write = (link: Pick<MateStateDocument, "link" | "reason">) =>
      Effect.gen(function* () {
        const json = yield* encodeDocument({ ...link, heardAt });
        if (json === written) return;
        yield* writeFileStringAtomically({
          filePath: at,
          contents: json,
          replaceSymlink: true,
        }).pipe(Effect.provideContext(fileServices));
        written = json;
      }).pipe(
        Effect.catch((error) =>
          Effect.logWarning("zerops mate state file: write failed", { reason: error._tag }),
        ),
      );
    // A superseded link's write finishes before the next one starts.
    const replace = (effect: Effect.Effect<void>) =>
      writes.withPermits(1)(Effect.uninterruptible(effect));

    yield* replace(write({ link: "not-linked", reason: "starting" }));
    yield* Effect.addFinalizer(() => replace(write({ link: "not-linked", reason: "stopped" })));

    return {
      linked: (heardAtMs) =>
        replace(
          Effect.suspend(() => {
            heardAt = DateTime.formatIso(DateTime.makeUnsafe(heardAtMs));
            return write({ link: "linked" });
          }),
        ),
      notLinked: (reason) => replace(Effect.suspend(() => write({ link: "not-linked", reason }))),
    } satisfies MateStateFile;
  });
