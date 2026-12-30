// @effect-diagnostics nodeBuiltinImport:off - Codex's own config.toml is read as Codex reads it, outside the Effect platform.
/**
 * The file zcp reads to know which HQ Mate message a provider thread's turn serves
 * (`ZCP_SERVING_FILE`): the bare message id on its first line, or empty for a turn serving none,
 * and `ask` on a second line when that message is another Mate's ask the turn answers (an answer's,
 * a follow-up's or a notice's turn chains to its message but answers nobody). Line three names the
 * person who asked for the turn while that person is known. One file per thread
 * under the server's state directory, replaced whole by a rename so zcp never reads half.
 *
 * Beside it stands `<that file>.unread` for an agent whose running turn takes a person's message in:
 * the id of the message that waits unread, empty when none does. On an id zcp hands back the call
 * that the agent waits in, and the agent reads the message at once. zcp's docs/mate-contract.md,
 * C-17, says what zcp does with both.
 *
 * @module mateServing
 */
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import { writeFileStringAtomically } from "./atomicWrite.ts";
import { expandHomePath } from "./pathExpansion.ts";
import { readTomlServers } from "./zerops/mcp/mcpToml.ts";

/** Where a thread's serving file lives; the thread id is encoded so it stays one file name. */
export const servingFileOf = (stateDir: string, thread: string): string =>
  `${stateDir}/mate-serving/${encodeURIComponent(thread)}`;

interface Served {
  readonly message: string;
  readonly asks: boolean;
  readonly askedBy?: string | null;
}

/** What a serving file holds; a line is there only while what it says is known. */
export const servingContents = ({ message, asks, askedBy }: Served) => {
  if (/[\r\n]/u.test(message)) return "";
  const ask = asks && message !== "";
  if (!askedBy || /[\r\n]/u.test(askedBy)) return ask ? `${message}\nask` : message;
  return `${message}\n${ask ? "ask" : ""}\n${askedBy}`;
};

/**
 * Writes the thread's serving file; `false`, logged, when it could not be written, so the turn
 * does not start on what zcp would read from an earlier one.
 */
export const writeServing = (stateDir: string, thread: string, served: Served) =>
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

/** Only a new turn may restore an asker after a mixed turn. */
export const retainServingAsker = Effect.fnUntraced(function* (
  stateDir: string,
  thread: string,
  askedBy: string | null,
  starting = false,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = servingFileOf(stateDir, thread);
  const contents = yield* fs
    .readFileString(path)
    .pipe(Effect.catch((error) => Effect.succeed(error.reason._tag === "NotFound" ? "" : null)));
  if (contents !== null) {
    const [message = "", flag, asker] = contents.split("\n");
    const next = starting || asker === askedBy ? askedBy : null;
    if ((asker || null) === next) return;
    if (yield* writeServing(stateDir, thread, { message, asks: flag === "ask", askedBy: next }))
      return;
  }
  yield* fs.remove(path, { force: true }).pipe(Effect.ignore({ log: true }));
});

/** Where zcp reads whether a person's message waits for the thread's agent. */
export const unreadFileOf = (stateDir: string, thread: string): string =>
  `${servingFileOf(stateDir, thread)}.unread`;

/**
 * A session's messages sent into its running turn, each by the key its driver knows it by. While
 * the agent has one in its queue, the thread's unread file holds the newest one's id, and a zcp
 * call the agent waits in hands itself back: no agent reads a message before its call returned.
 * The file stands empty otherwise, which tells zcp that a wait may hold: a message would end it.
 */
export interface UnreadMessages {
  readonly sent: (key: string, message: string) => void;
  /** The agent has it in its queue. One it read meanwhile stays read. */
  readonly held: (key: string) => Effect.Effect<void>;
  /** The agent read it, or it never came to the agent. */
  readonly gone: (key: string) => Effect.Effect<void>;
  /** The turn ended, or a session starts and what stands is an earlier server's. */
  readonly none: Effect.Effect<void>;
}

/** A failed write is logged and the message goes all the same: the call then holds to its end. */
export const makeUnreadMessages = (stateDir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return (thread: string): UnreadMessages => {
      const filePath = unreadFileOf(stateDir, thread);
      const messages = new Map<string, { readonly message: string; held: boolean }>();
      const lock = Semaphore.makeUnsafe(1);
      // What the file holds, null until this session's first word on it.
      let written: string | null = null;
      const tell = lock
        .withPermit(
          Effect.suspend(() => {
            const unread = [...messages.values()].findLast(({ held }) => held)?.message ?? "";
            if (unread === written) return Effect.void;
            return writeFileStringAtomically({
              filePath,
              contents: unread,
              replaceSymlink: true,
            }).pipe(
              Effect.andThen(
                Effect.sync(() => {
                  written = unread;
                }),
              ),
              Effect.catch((cause) =>
                Effect.logWarning("mate.unread.write-failed", { thread, cause: String(cause) }),
              ),
            );
          }),
        )
        .pipe(
          Effect.uninterruptible,
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
        );
      return {
        sent: (key, message) => {
          messages.set(key, { message, held: false });
        },
        held: (key) =>
          Effect.suspend(() => {
            const sent = messages.get(key);
            if (sent === undefined) return Effect.void;
            sent.held = true;
            return tell;
          }),
        gone: (key) => Effect.suspend(() => (messages.delete(key) ? tell : Effect.void)),
        none: Effect.suspend(() => {
          messages.clear();
          return tell;
        }),
      };
    };
  });

/** zcp's MCP server, as `zcp init` registers it in Codex's `config.toml`. */
const ZCP_MCP_SERVER = "zerops";

/** The home a session's Codex runs in, as `CodexSessionRuntime` gives it `CODEX_HOME`. */
const codexHomeOf = (codex: {
  readonly homePath: string | undefined;
  readonly environment: NodeJS.ProcessEnv | undefined;
}): string =>
  codex.homePath
    ? expandHomePath(codex.homePath)
    : ((codex.environment ?? process.env).CODEX_HOME ?? NodePath.join(NodeOS.homedir(), ".codex"));

/**
 * zcp's server told where the thread's serving file is (`ZCP_SERVING_FILE`, mateServing.ts), as a
 * setting laid over the thread's start: Codex hands a server only the environment its config names,
 * and zcp's config names none of the server's own, so the variable is set there for this thread.
 * Only where the Codex home's `config.toml` has zcp's server: laid over a home without it, the
 * setting is a server with no command, and Codex refuses the thread's start (codex-cli 0.179.0).
 */
export const codexServingConfig = (
  codex: {
    readonly homePath: string | undefined;
    readonly environment: NodeJS.ProcessEnv | undefined;
  },
  file: string,
): Effect.Effect<Record<string, string> | undefined> =>
  Effect.promise(() =>
    NodeFSP.readFile(NodePath.join(codexHomeOf(codex), "config.toml"), "utf8").then(
      (text) =>
        ZCP_MCP_SERVER in readTomlServers(text, "mcp_servers")
          ? { [`mcp_servers.${ZCP_MCP_SERVER}.env.ZCP_SERVING_FILE`]: file }
          : undefined,
      () => undefined,
    ),
  );
