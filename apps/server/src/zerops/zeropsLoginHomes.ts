/**
 * Scratch homes for sign-ins.
 *
 * A login's CLI signs in with a home of its own under `~/.mate/pending/<key>`
 * (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`, or `HOME` itself for the agents that
 * keep their login under it — `ZeropsLogins.mateLoginEnvironment`), never the
 * one the login works with: Codex drops the credential it holds the moment its
 * login starts, so an attempt abandoned, cancelled or cut short by a restart
 * would leave the login with none. Only a sign-in that succeeded moves its
 * credential into the login's own home, as the last step of its move: a failure
 * before that step leaves the old credential in place.
 *
 * @module zeropsLoginHomes
 */
import { type ZeropsAgentId, ZeropsAgentLoginError } from "@t3tools/contracts";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { codexShadowHome } from "../spi/driverHomes.ts";
import { watchFiles, type WatchFiles } from "./fileWatch.ts";
import {
  mateLoginCompanions,
  mateLoginCredentialPath,
  mateLoginEnvironment,
  ownLoginHome,
  seedClaudeConfig,
} from "./ZeropsLogins.ts";

/** The login a sign-in is for. */
export interface LoginHomeTarget {
  readonly agentId: ZeropsAgentId;
  /** The agent id for a default login, the login's own id for any other. */
  readonly key: string;
  /** A login beyond the defaults: its own environment, the home that makes it that login. */
  readonly env?: Readonly<Record<string, string>>;
}

export interface LoginHomes {
  /** A fresh scratch home for the sign-in, and the environment its CLI runs with. */
  readonly prepare: (
    target: LoginHomeTarget,
  ) => Effect.Effect<Readonly<Record<string, string>>, ZeropsAgentLoginError>;
  /**
   * Hands `install` the move of the credential the sign-in wrote into the login's own home;
   * fails when it wrote none.
   */
  readonly commit: (
    target: LoginHomeTarget,
    install: (
      move: Effect.Effect<void, ZeropsAgentLoginError>,
    ) => Effect.Effect<void, ZeropsAgentLoginError>,
  ) => Effect.Effect<void, ZeropsAgentLoginError>;
  /** Drops the login's scratch home, whatever it holds. */
  readonly discard: (key: string) => Effect.Effect<void>;
}

/**
 * How long a success waits for the credential its CLI writes: Codex writes it before it prints its
 * success (measured), Claude stages it and renames it in, and nobody measured which comes first.
 */
const CREDENTIAL_WAIT = Duration.seconds(5);

interface LoginHomesOptions {
  /** Defaults to {@link CREDENTIAL_WAIT}; shortened by tests on a live clock. */
  readonly credentialWait?: Duration.Duration;
  /** Defaults to the live {@link watchFiles}; a test fires its changes itself. */
  readonly watch?: (files: ReadonlyArray<string>) => WatchFiles;
}

/** Where every sign-in's scratch home lives. */
const pendingRoot = (homeDir: string): string => `${homeDir}/.mate/pending`;

const decodeUnknownJson = Schema.decodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));
const encodeJson = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The scratch homes under `homeDir`. A server starts with none: whatever an earlier process left
 * there was an attempt it never finished.
 */
export const makeLoginHomes = (
  homeDir: string,
  { credentialWait = CREDENTIAL_WAIT, watch = watchFiles }: LoginHomesOptions = {},
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const pending = (key: string): string => `${pendingRoot(homeDir)}/${key}`;
    /**
     * The home the login works with: the agent's default one, or the one its environment names
     * (only Claude Code and Codex have logins beyond the defaults).
     */
    const ownHome = (target: LoginHomeTarget): string => {
      const named =
        target.agentId === "claude-code"
          ? target.env?.["CLAUDE_CONFIG_DIR"]
          : target.agentId === "codex"
            ? target.env?.["CODEX_HOME"]
            : undefined;
      return named ?? ownLoginHome(target.agentId, homeDir);
    };
    /** Claude's global config: the default login's beside its home, any other's inside it. */
    const claudeConfig = (target: LoginHomeTarget): string => {
      const dir = target.env?.["CLAUDE_CONFIG_DIR"];
      return dir === undefined ? `${homeDir}/.claude.json` : `${dir}/.claude.json`;
    };
    const unavailable = (detail: string) =>
      new ZeropsAgentLoginError({ reason: "unavailable", detail });

    /** A JSON object on disk; anything else — absent, unreadable, not an object — is undefined. */
    const readRecord = (file: string) =>
      fs.readFileString(file).pipe(
        Effect.flatMap(decodeUnknownJson),
        Effect.map((value) => (isRecord(value) ? value : undefined)),
        Effect.orElseSucceed(() => undefined),
      );
    const drop = (dir: string) =>
      fs.remove(dir, { recursive: true, force: true }).pipe(Effect.ignore);

    yield* drop(pendingRoot(homeDir));

    const prepare: LoginHomes["prepare"] = (target) =>
      Effect.gen(function* () {
        const scratch = pending(target.key);
        yield* drop(scratch);
        yield* fs.makeDirectory(scratch, { recursive: true, mode: 0o700 });
        if (target.agentId === "claude-code") {
          // The login's own MCP servers, trust and finished onboarding, never its account.
          const config = yield* readRecord(claudeConfig(target));
          yield* fs.writeFileString(
            `${scratch}/.claude.json`,
            encodeJson(seedClaudeConfig(config)),
            {
              mode: 0o600,
            },
          );
        } else if (target.agentId === "codex") {
          // Every Codex login shares `~/.codex` but its `auth.json` — so does its sign-in.
          const shared = `${homeDir}/.codex`;
          yield* codexShadowHome({
            mode: "authOverlay",
            sharedHomePath: shared,
            effectiveHomePath: scratch,
            continuationKey: `codex:home:${shared}`,
          }).pipe(
            Effect.provideService(FileSystem.FileSystem, fs),
            Effect.provideService(Path.Path, path),
          );
        } else {
          // The scratch home is the login terminal's `HOME` too: zsh started in a home without a
          // startup file opens its first-run menu, which takes the login command as its answer
          // (measured).
          yield* fs.writeFileString(`${scratch}/.zshenv`, "", { mode: 0o600 });
        }
        return { ...target.env, ...mateLoginEnvironment({ agent: target.agentId, home: scratch }) };
      }).pipe(Effect.mapError((error) => unavailable(error.message)));

    const commit: LoginHomes["commit"] = (target, install) =>
      Effect.gen(function* () {
        const agent = target.agentId;
        const scratch = pending(target.key);
        const written = mateLoginCredentialPath({ agent, home: scratch });
        // Looked at once, then at each change of the file, until the wait's deadline.
        const landed = yield* Effect.scoped(
          Effect.gen(function* () {
            const changes = yield* watch([written]);
            while (!(yield* fs.exists(written))) yield* changes.next;
          }),
        ).pipe(Effect.timeoutOption(credentialWait), Effect.map(Option.isSome));
        if (!landed) {
          return yield* unavailable(
            "The sign-in finished without leaving a credential. Start it again.",
          );
        }
        const home = ownHome(target);
        const move = Effect.gen(function* () {
          // A companion describes the credential beside it: it lands before the credential, and
          // one the sign-in did not write goes rather than describe the new credential.
          for (const companion of mateLoginCompanions(agent, scratch, home)) {
            if (yield* fs.exists(companion.from)) {
              yield* fs.makeDirectory(path.dirname(companion.to), { recursive: true });
              yield* fs.rename(companion.from, companion.to);
            } else {
              yield* fs.remove(companion.to, { force: true });
            }
          }
          const credential = mateLoginCredentialPath({ agent, home });
          yield* fs.makeDirectory(path.dirname(credential), { recursive: true });
          if (agent === "claude-code") {
            // Claude keeps the account it signed in with in its global config: that alone moves,
            // into a config that reads as one.
            const account = (yield* readRecord(`${scratch}/.claude.json`))?.["oauthAccount"];
            const configPath = claudeConfig(target);
            const config = yield* readRecord(configPath);
            if (account !== undefined && config !== undefined) {
              yield* writeFileStringAtomically({
                filePath: configPath,
                contents: encodeJson({ ...config, oauthAccount: account }),
                directoryMode: 0o777,
                replaceSymlink: true,
              }).pipe(
                Effect.provideService(FileSystem.FileSystem, fs),
                Effect.provideService(Path.Path, path),
              );
            }
          }
          // One rename: the login holds its old credential or its new one, never neither.
          yield* fs.rename(written, credential);
        });
        yield* install(move.pipe(Effect.mapError((error) => unavailable(error.message))));
      }).pipe(
        Effect.catchTags({ PlatformError: (error) => Effect.fail(unavailable(error.message)) }),
      );

    const discard: LoginHomes["discard"] = (key) => drop(pending(key));

    return { prepare, commit, discard } satisfies LoginHomes;
  });
