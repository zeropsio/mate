/**
 * Files an agent's call is writing now, before they are on disk: told by a driver that streams its
 * calls' input (Claude's partial messages) from the first letters of each file's name, read by the
 * designs, which open a design being made at once. Nothing here is kept or saved: the file the call
 * writes is the record; the call's end is the provider's own event. A service of its own, since
 * the designs read the drivers' events and a driver tells the designs: neither reaches the other.
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing but packages.
 */
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

/** One file a call has begun to write. */
export interface FileBeingWritten {
  /** The provider's thread the call runs in. */
  readonly thread: string;
  /** The call, as the provider's events name its item: one per call, the same for its files. */
  readonly call: string;
  /** As the call names it: absolute, or relative to where it stands (`cd`, `inShell`). */
  readonly path: string;
  /**
   * The call's own `cd`s before it, folded: an absolute folder, or one relative to where the call
   * began; null for none.
   */
  readonly cd: string | null;
  /**
   * The call runs in its thread's shell, kept between calls (Claude's `Bash`): it begins where the
   * last one left it, which the driver does not know. Else it begins in the session's folder.
   */
  readonly inShell: boolean;
  /** The folder the session began in; null where the driver does not say. */
  readonly began: string | null;
}

export class FilesBeingWritten extends Context.Service<
  FilesBeingWritten,
  {
    readonly offer: (file: FileBeingWritten) => Effect.Effect<void>;
    /** From the moment of subscribing: nothing earlier is replayed. */
    readonly changes: Stream.Stream<FileBeingWritten>;
  }
>()("t3/spi/filesBeingWritten") {}

export const layer = Layer.effect(
  FilesBeingWritten,
  Effect.map(PubSub.sliding<FileBeingWritten>(256), (files) =>
    FilesBeingWritten.of({
      offer: (file) => Effect.asVoid(PubSub.publish(files, file)),
      changes: Stream.fromPubSub(files),
    }),
  ),
);
