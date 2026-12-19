/**
 * The MCP servers of agy's own profile (`<gemini dir>/config/mcp_config.json`; on a Mate, zcp's
 * `zerops`) load in the background after `session/new` answers, so a prompt sent at once runs
 * without their tools. A new agy process waits for them once its session starts, before any
 * prompt: agy's language server, whose port its log names, reports each server's state.
 *
 * Measured on agy 1.5.30 (linux x64, the release agy's installer serves): `agy acp` takes
 * `--log-file` ("Override ACP log file path"), logs "Language server listening on %s port at %d
 * for HTTP", and serves `LanguageServerService/GetMcpServerStates`, whose states carry
 * `spec.serverName` and a `McpServerStatus` (PENDING, READY, ERROR, DISABLED_BY_ADMIN).
 */
import { compareSemverVersions, parseSemver } from "@t3tools/shared/semver";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import { FetchHttpClient, HttpBody, HttpClient, HttpClientResponse } from "effect/http";
import * as Path from "effect/Path";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { parse as parseJsonc } from "jsonc-parser";

/**
 * The oldest agy shown to take `--log-file`. agy refuses a flag it does not know and the session
 * never starts, so an older or unknown agy starts without it and nothing waits.
 */
const LOG_FILE_RELEASE = "1.5.30";

export const antigravityTakesLogFile = (version: string | null): boolean =>
  version !== null &&
  parseSemver(version) !== null &&
  compareSemverVersions(version, LOG_FILE_RELEASE) >= 0;

/** Where a session's agy logs: agy's own log folder, as its default ACP log. */
export const antigravityProfileMcpLogFile = (
  path: Path.Path,
  geminiDirectory: string,
  id: string,
): string => path.join(geminiDirectory, "antigravity-cli", "log", `acp-mate-${id}.log`);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The servers the profile starts: every entry of its `mcp_config.json` not marked disabled. */
export const readAntigravityProfileMcpNames = Effect.fn("readAntigravityProfileMcpNames")(
  function* (geminiDirectory: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const text = yield* fs
      .readFileString(path.join(geminiDirectory, "config", "mcp_config.json"))
      .pipe(Effect.orElseSucceed(() => ""));
    // agy reads the file with comments, trailing commas and a byte-order mark.
    const config: unknown = parseJsonc(text.replace(/^﻿/, ""), [], {
      allowTrailingComma: true,
    });
    const servers = isRecord(config) ? config["mcpServers"] : undefined;
    if (!isRecord(servers)) return [];
    return Object.entries(servers)
      .filter(([, server]) => isRecord(server) && server["disabled"] !== true)
      .map(([name]) => name);
  },
);

/** The port of the language server agy's log names, if it has started. */
function antigravityLanguageServerPort(log: string): number | undefined {
  const port = Number(
    /^I.* server\.go:\d+\] Language server listening on random port at (\d+) for HTTP\r?$/m.exec(
      log,
    )?.[1],
  );
  return Number.isInteger(port) && port > 0 && port < 65_536 ? port : undefined;
}

const McpServerStates = Schema.Struct({
  states: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        spec: Schema.Struct({ serverName: Schema.String }),
        // proto JSON leaves out UNSPECIFIED, the enum's zero.
        status: Schema.optionalKey(Schema.String),
      }),
    ),
  ),
});
type McpServerStates = typeof McpServerStates.Type;

const SETTLED_STATUSES = new Set([
  "MCP_SERVER_STATUS_READY",
  "MCP_SERVER_STATUS_ERROR",
  "MCP_SERVER_STATUS_DISABLED_BY_ADMIN",
]);

/**
 * Every profile server is ready, failed or turned off; one still pending or unreported is not.
 * agy also reports the session's own servers (a Mate's `crew`): those are not waited on.
 */
export function antigravityProfileMcpSettled(
  names: ReadonlyArray<string>,
  { states = [] }: McpServerStates,
): boolean {
  const settled = new Set(
    states
      .filter(({ status }) => status !== undefined && SETTLED_STATUSES.has(status))
      .map(({ spec }) => spec.serverName),
  );
  return names.every((name) => settled.has(name));
}

const PROFILE_MCP_EARLY_POLL_DELAYS: ReadonlyArray<Duration.Duration> = [
  Duration.millis(25),
  Duration.millis(50),
  Duration.millis(75),
  Duration.millis(100),
  Duration.millis(125),
  Duration.millis(125),
];

// Polls soon after the session starts so a fast server never waits out a whole 250 ms tick; the
// early polls land on the 250 ms and 500 ms marks before settling into the 250 ms cadence.
const profileMcpPollSchedule = Schedule.spaced("250 millis").pipe(
  Schedule.modifyDelay(({ attempt, duration }) =>
    Effect.succeed(PROFILE_MCP_EARLY_POLL_DELAYS[attempt - 1] ?? duration),
  ),
);

/**
 * Waits, at most 10 s, until agy reports every profile server settled. Fails open: no log, no
 * port or no answer ends the wait, so a missing signal never holds a turn.
 */
export const waitForAntigravityProfileMcpServers = Effect.fn("waitForAntigravityProfileMcpServers")(
  function* (names: ReadonlyArray<string>, logFile: string) {
    const fs = yield* FileSystem.FileSystem;
    const log = yield* fs.readFileString(logFile).pipe(Effect.orElseSucceed(() => ""));
    const port = antigravityLanguageServerPort(log);
    if (port === undefined) return;
    const settled = HttpClient.post(
      `http://127.0.0.1:${port}/exa.language_server_pb.LanguageServerService/GetMcpServerStates`,
      {
        headers: { "Connect-Protocol-Version": "1" },
        body: HttpBody.text("{}", "application/json"),
      },
    ).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap(HttpClientResponse.schemaBodyJson(McpServerStates)),
      Effect.map((states) => antigravityProfileMcpSettled(names, states)),
      Effect.orElseSucceed(() => true),
    );
    yield* settled.pipe(
      Effect.repeat({ schedule: profileMcpPollSchedule, while: (done) => !done }),
      Effect.timeoutOption("10 seconds"),
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: "error" }),
      Effect.provideService(HttpClient.TracerPropagationEnabled, false),
      Effect.provide(FetchHttpClient.layer),
    );
  },
);
