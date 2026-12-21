/**
 * The file zcp reads to know which HQ Mate message a provider thread's turn serves
 * (`ZCP_SERVING_FILE`): the bare message id, or empty for a turn serving none. One file per
 * thread under the server's state directory, replaced whole by a rename so zcp never reads half.
 *
 * @module mateServing
 */
import * as Effect from "effect/Effect";

import { writeFileStringAtomically } from "./atomicWrite.ts";

/** Where a thread's serving file lives; the thread id is encoded so it stays one file name. */
export const servingFileOf = (stateDir: string, thread: string): string =>
  `${stateDir}/mate-serving/${encodeURIComponent(thread)}`;

/** Writes `message` as the thread's serving file; a write that fails is logged, never fatal. */
export const writeServing = (stateDir: string, thread: string, message: string) =>
  writeFileStringAtomically({
    filePath: servingFileOf(stateDir, thread),
    contents: message,
    replaceSymlink: true,
  }).pipe(
    Effect.catch((cause) =>
      Effect.logWarning("mate.serving.write-failed", { thread, cause: String(cause) }),
    ),
  );
