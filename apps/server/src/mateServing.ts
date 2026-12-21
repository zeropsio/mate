// @effect-diagnostics nodeBuiltinImport:off - Codex's own config.toml is read as Codex reads it, outside the Effect platform.
/**
 * The file zcp reads to know which HQ Mate message a provider thread's turn serves
 * (`ZCP_SERVING_FILE`): the bare message id on its first line, or empty for a turn serving none,
 * and `ask` on a second line when that message is another Mate's ask the turn answers (an answer's,
 * a follow-up's or a notice's turn chains to its message but answers nobody). One file per thread
 * under the server's state directory, replaced whole by a rename so zcp never reads half.
 *
 * @module mateServing
 */
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";

import { writeFileStringAtomically } from "./atomicWrite.ts";
import { expandHomePath } from "./pathExpansion.ts";
import { readTomlServers } from "./zerops/mcp/mcpToml.ts";

/** Where a thread's serving file lives; the thread id is encoded so it stays one file name. */
export const servingFileOf = (stateDir: string, thread: string): string =>
  `${stateDir}/mate-serving/${encodeURIComponent(thread)}`;

/**
 * Whether the committed zcp reads the second line (its `serving-ask` capability): an older zcp
 * reads the whole file as the id, so it is given the id alone.
 */
export const zcpReadsServingAsk = (capabilities: ReadonlyArray<string> | undefined) =>
  capabilities?.includes("serving-ask") === true;

/** Whether the committed zcp hears an origin kept in Mate outside GitHub (`origin answered`). */
export const zcpHearsOriginAnswered = (capabilities: ReadonlyArray<string> | undefined) =>
  capabilities?.includes("origin-answered") === true;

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
