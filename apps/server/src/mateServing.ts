/**
 * The file zcp reads to know which HQ Mate message a provider thread's turn serves
 * (`ZCP_SERVING_FILE`): the bare message id on its first line, or empty for a turn serving none,
 * and `ask` on a second line when that message is another Mate's ask the turn answers (an answer's,
 * a follow-up's or a notice's turn chains to its message but answers nobody). One file per thread
 * under the server's state directory, replaced whole by a rename so zcp never reads half.
 *
 * @module mateServing
 */
import * as Effect from "effect/Effect";

import { writeFileStringAtomically } from "./atomicWrite.ts";

/** Where a thread's serving file lives; the thread id is encoded so it stays one file name. */
export const servingFileOf = (stateDir: string, thread: string): string =>
  `${stateDir}/mate-serving/${encodeURIComponent(thread)}`;

/**
 * Whether the committed zcp reads the second line (its `serving-ask` capability): an older zcp
 * reads the whole file as the id, so it is given the id alone.
 */
export const zcpReadsServingAsk = (capabilities: ReadonlyArray<string> | undefined) =>
  capabilities?.includes("serving-ask") === true;

/** What a serving file holds: the message id, and `ask` below it for an ask's turn. */
export const servingContents = (served: { readonly message: string; readonly asks: boolean }) =>
  served.asks && served.message !== "" ? `${served.message}\nask` : served.message;

/**
 * Writes the thread's serving file; `false`, logged, when it could not be written, so the turn
 * does not start on what zcp would read from an earlier one.
 */
export const writeServing = (
  stateDir: string,
  thread: string,
  served: { readonly message: string; readonly asks: boolean },
) =>
  writeFileStringAtomically({
    filePath: servingFileOf(stateDir, thread),
    contents: servingContents(served),
    replaceSymlink: true,
  }).pipe(
    Effect.as(true),
    Effect.catch((cause) =>
      Effect.logWarning("mate.serving.write-failed", { thread, cause: String(cause) }).pipe(
        Effect.as(false),
      ),
    ),
  );
