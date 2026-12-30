/**
 * TerminalsOfOwner — in the moment HQ tells the running server of a new owner, ends every other
 * person's terminals and deletes the output stored under their names.
 *
 * It decides nothing about what a person sees: an open reads only its caller's own output, by the
 * id in its file's name (`terminalPlace`). So nothing goes at a start, when the owner is only the
 * one last kept, and what fails to go stays on the disk, read by nobody. While HQ names nobody
 * nothing goes. No file, shell history or conversation goes with it.
 *
 * @module TerminalsOfOwner
 */
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

import { ServerConfig } from "../config.ts";
import { ZeropsMateOwner } from "../zerops/ZeropsMateOwner.ts";
import { TerminalManager } from "./Manager.ts";
import { isAnothers } from "./terminalPlace.ts";

export const make = Effect.fn("terminalsOfOwner.make")(function* (options: {
  readonly mateOwner: Pick<ZeropsMateOwner["Service"], "owner" | "changes">;
  readonly terminals: Pick<TerminalManager["Service"], "closeOthers">;
  readonly logsDir: string;
}) {
  const { mateOwner, terminals, logsDir } = options;
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const clear = Effect.gen(function* () {
    yield* terminals.closeOthers(mateOwner.owner);
    for (const stored of yield* fs.readDirectory(logsDir, { recursive: false })) {
      // Read again for each: the Mate may have changed hands meanwhile.
      const owner = yield* mateOwner.owner;
      if (typeof owner === "string" && isAnothers(stored, owner))
        yield* fs
          .remove(path.join(logsDir, stored), { force: true })
          .pipe(Effect.ignore({ log: true }));
    }
  }).pipe(Effect.ignore({ log: true }));

  yield* mateOwner.changes.pipe(
    Stream.runForEach(() => clear),
    Effect.forkScoped({ startImmediately: true }),
  );
});

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { terminalLogsDir } = yield* ServerConfig;
    yield* make({
      mateOwner: yield* ZeropsMateOwner,
      terminals: yield* TerminalManager,
      logsDir: terminalLogsDir,
    });
  }),
);
