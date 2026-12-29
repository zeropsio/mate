import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as NetService from "@t3tools/shared/Net";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { Command } from "effect/cli";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import * as TestConsole from "effect/testing/TestConsole";

import { cli } from "../../cli.ts";
import { type CliServerFlags, resolveServerConfig } from "../../cli/config.ts";
import * as ProcessRunner from "../../processRunner.ts";
import { PersistedServerRuntimeState } from "../../serverRuntimeState.ts";
import * as ZeropsCli from "../ZeropsCli.ts";
import { make as makeMateUpdate } from "../ZeropsMateUpdate.ts";
import { type MateStatusResult, parseMateStatusOutput } from "../zeropsMateUpdateParse.ts";

const noFlags: CliServerFlags = {
  port: Option.none(),
  host: Option.none(),
  basePath: Option.none(),
  baseDir: Option.none(),
  cwd: Option.none(),
  devUrl: Option.none(),
  noBrowser: Option.none(),
  autoBootstrapProjectFromCwd: Option.none(),
  logWebSocketEvents: Option.none(),
};

/** What `resolveServerConfig` writes into the process's own environment. */
const PROCESS_ENV_KEYS = ["ZCP_MATE_STATE_FILE", "T3CODE_ZEROPS_HQ_ORIGIN"] as const;

/**
 * Resolves the server's configuration from flags and a literal environment, on an explicit port in
 * a scoped temporary base directory unless the flags name one, and puts back what it wrote into
 * `process.env`.
 */
const resolveIn = (
  flags: CliServerFlags,
  env: Record<string, string>,
  options?: Parameters<typeof resolveServerConfig>[2],
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const baseDir = Option.isSome(flags.baseDir)
      ? flags.baseDir
      : Option.some(yield* fs.makeTempDirectoryScoped({ prefix: "mate-zc-" }));
    const saved = PROCESS_ENV_KEYS.map((key) => [key, process.env[key]] as const);
    return yield* resolveServerConfig(
      { ...flags, port: Option.some(3773), baseDir },
      Option.none(),
      options,
    ).pipe(
      Effect.provide(
        Layer.mergeAll(ConfigProvider.layer(ConfigProvider.fromEnv({ env })), NetService.layer),
      ),
      Effect.ensuring(
        Effect.sync(() => {
          for (const [key, value] of saved) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
          }
        }),
      ),
    );
  });

type ZcpAnswer =
  | { readonly stdout?: string; readonly stderr?: string; readonly code?: number }
  | ProcessRunner.ProcessSpawnError
  | ProcessRunner.ProcessTimeoutError;

const missingZcp = () =>
  new ProcessRunner.ProcessSpawnError({
    command: "zcp",
    argumentCount: 0,
    cause: Object.assign(new Error("spawn zcp ENOENT"), { code: "ENOENT" }),
  });

const ranOut = (answer: {
  readonly stdout?: string;
  readonly stderr?: string;
  readonly code?: number;
}): ProcessRunner.ProcessRunOutput => ({
  stdout: answer.stdout ?? "",
  stderr: answer.stderr ?? "",
  code: ChildProcessSpawner.ExitCode(answer.code ?? 0),
  timedOut: false,
  stdoutTruncated: false,
  stderrTruncated: false,
  stdoutInvalidUtf8: false,
  stderrInvalidUtf8: false,
});

/**
 * A `ZeropsCli` over an in-process zcp: `version` prints `zcp v<version> (…)`, every other verb
 * gives the row's answer; each call's `args` and `stdin` are recorded.
 */
const zcpAnswering = (
  answer: ZcpAnswer,
  version: string | ProcessRunner.ProcessSpawnError = "9.223.0",
) => {
  const calls: Array<{ readonly args: ReadonlyArray<string>; readonly stdin?: string }> = [];
  const runner = Layer.succeed(ProcessRunner.ProcessRunner, {
    run: (input) =>
      Effect.suspend(() => {
        calls.push({
          args: input.args,
          ...(input.stdin === undefined ? {} : { stdin: input.stdin }),
        });
        if (input.args[0] === "version") {
          if (typeof version !== "string") return Effect.fail(version);
          return Effect.succeed(ranOut({ stdout: `zcp v${version} (0869cf51a, 2026-10-27)\n` }));
        }
        return "_tag" in answer ? Effect.fail(answer) : Effect.succeed(ranOut(answer));
      }),
  });
  return {
    calls,
    cli: ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
      Effect.provide(runner),
    ),
  };
};

const releaseHolding = { leaseId: "webpool-3/2026-11-28T08:42:00.123456789Z" };

const STATUS_RESULT: MateStatusResult = {
  installed: "0.8.0",
  latest: "0.8.1",
  contract: 1,
  updateAvailable: true,
  checkedAt: "2026-09-09T00:00:00Z",
};

const stubCli = (
  mateStatus: (options?: {
    readonly local?: boolean;
  }) => Effect.Effect<MateStatusResult, ZeropsCli.ZeropsCliNotFound | ZeropsCli.ZeropsCliFailed>,
) => ({
  mateStatus,
  mateUpdate: () => Effect.die("zcp mate update was not asked"),
});

// witness: apps/server/src/cli/config.ts | export const basePathFlag = Flag.String("base-path").pipe( → export const basePathFlag = Flag.String("basepath").pipe(
it.effect(
  "ZC1: `mate serve --help` advertises every flag of zcp's launch contract: `--mode`, `--host`, `--port`, `--base-path`, `--base-dir`, `--no-browser` and `--auto-bootstrap-project-from-cwd`",
  () =>
    Effect.gen(function* () {
      yield* Command.runWith(cli, { version: "0.0.0" })(["serve", "--help"]);
      const output = (yield* TestConsole.logLines)
        .filter((line): line is string => typeof line === "string")
        .join("\n");
      for (const flag of [
        "--mode",
        "--host",
        "--port",
        "--base-path",
        "--base-dir",
        "--no-browser",
        "--auto-bootstrap-project-from-cwd",
      ]) {
        expect(output).toContain(flag);
      }
    }).pipe(
      Effect.provide(
        Layer.mergeAll(NodeServices.layer, NodeCrypto.layer, NetService.layer, TestConsole.layer),
      ),
    ),
);

// witness: apps/server/src/cli/config.ts | zeropsPublicOrigin: Config.String("zeropsSubdomain").pipe( → zeropsPublicOrigin: Config.String("T3CODE_ZEROPS_PUBLIC_ORIGIN").pipe(
it.effect(
  "ZC2: A Mate whose container zcp launched takes its public origin from the platform's `zeropsSubdomain`, with no variable set by hand",
  () =>
    Effect.gen(function* () {
      // What zcp's launch hands the server: the platform's live env store plus zcp's T3CODE_* file.
      const resolved = yield* resolveIn(noFlags, {
        T3CODE_ZEROPS_PROJECT_ID: "TEST000000000000000024",
        T3CODE_ZEROPS_API_HOST: "api.app-prg1.zerops.io",
        ZCP_API_KEY: "mate-key",
        serviceId: "TEST000000000000000025",
        hostname: "zcp",
        zeropsSubdomain: "https://zcp-56c3-8080.prg1.zerops.app",
        zeropsSubdomainString: "https://zcp-56c3-${port}.prg1.zerops.app",
      });
      expect(resolved.zerops?.publicOrigin).toBe("https://zcp-56c3-8080.prg1.zerops.app");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/cli/config.ts | resolveOptionPrecedence(normalizedFlags.basePath, Option.fromUndefinedOr(env.basePath)), → resolveOptionPrecedence(Option.fromUndefinedOr(env.basePath), normalizedFlags.basePath),
it.effect(
  "ZC4: The base path, from `--base-path` or `T3CODE_BASE_PATH`, reads with one leading slash and no trailing one, the flag winning, and empty when neither names one",
  () =>
    Effect.gen(function* () {
      const fromFlag = yield* resolveIn({ ...noFlags, basePath: Option.some("mate/") }, {});
      expect(fromFlag.basePath).toBe("/mate");

      const fromEnv = yield* resolveIn(noFlags, { T3CODE_BASE_PATH: "/mate/" });
      expect(fromEnv.basePath).toBe("/mate");

      const flagWins = yield* resolveIn(
        { ...noFlags, basePath: Option.some("/flag") },
        { T3CODE_BASE_PATH: "/env" },
      );
      expect(flagWins.basePath).toBe("/flag");

      const unset = yield* resolveIn(noFlags, {});
      expect(unset.basePath).toBe("");
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/cli/config.ts | isHeadlessStartup ? Option.some(true) : Option.none(), → isHeadlessStartup ? Option.none() : Option.none(),
it.effect(
  "ZC5: `mate serve` never opens a browser and bootstraps a project from its working directory only on its own flag, whatever the environment says",
  () =>
    Effect.gen(function* () {
      const headless = yield* resolveIn(
        noFlags,
        { T3CODE_NO_BROWSER: "false", T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD: "true" },
        { startupPresentation: "headless" },
      );
      expect(headless.noBrowser).toBe(true);
      expect(headless.startupPresentation).toBe("headless");
      expect(headless.autoBootstrapProjectFromCwd).toBe(false);

      // `serve`'s own options: headless, and opted out of bootstrapping unless its flag says so.
      const serveOptions = {
        startupPresentation: "headless",
        forceAutoBootstrapProjectFromCwd: false,
      } as const;
      const withFlag = yield* resolveIn(
        { ...noFlags, autoBootstrapProjectFromCwd: Option.some(true) },
        {},
        serveOptions,
      );
      expect(withFlag.autoBootstrapProjectFromCwd).toBe(true);

      const withoutFlag = yield* resolveIn(noFlags, {}, serveOptions);
      expect(withoutFlag.autoBootstrapProjectFromCwd).toBe(false);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/cli/config.ts | zeropsCrew: Config.Boolean("T3CODE_ZEROPS_CREW").pipe(Config.withDefault(true)), → zeropsCrew: Config.Boolean("T3CODE_ZEROPS_CREW").pipe(Config.withDefault(false)),
it.effect("ZC6: Crew mode is on unless `T3CODE_ZEROPS_CREW` turns it off", () =>
  Effect.gen(function* () {
    for (const [env, expected] of [
      [{}, true],
      [{ T3CODE_ZEROPS_CREW: "false" }, false],
      [{ T3CODE_ZEROPS_CREW: "true" }, true],
    ] as const) {
      const resolved = yield* resolveIn(noFlags, env);
      expect(resolved.zeropsCrew).toBe(expected);
    }
  }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

const encodeRuntimeState = Schema.encodeEffect(Schema.fromJsonString(PersistedServerRuntimeState));

// witness: apps/server/src/cli/config.ts | if (options?.rejectRunningServer) { → if (options !== undefined) {
it.effect(
  "ZC7: A manual start over a live server's runtime record is refused before its working directory is made, while a stale record or the supervised `serve` goes on",
  () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "mate-zc-preflight-" });
      for (const [name, pid, rejectRunningServer, expected] of [
        ["live", process.pid, true, "Failure"],
        ["stale", 2_147_483_647, true, "Success"],
        ["serve", process.pid, false, "Success"],
      ] as const) {
        const baseDir = path.join(root, name);
        const stateDir = path.join(baseDir, "userdata");
        yield* fs.makeDirectory(stateDir, { recursive: true });
        yield* fs.writeFileString(
          path.join(stateDir, "server-runtime.json"),
          yield* encodeRuntimeState({
            version: 1,
            pid,
            port: 3773,
            origin: "http://127.0.0.1:3773",
            startedAt: "2026-10-01T00:00:00.000Z",
          }),
        );
        const cwd = path.join(root, `${name}-project`);
        const result = yield* resolveIn(
          {
            ...noFlags,
            baseDir: Option.some(baseDir),
            cwd: Option.some(cwd),
          },
          {},
          { rejectRunningServer },
        ).pipe(Effect.result);
        expect(result._tag).toBe(expected);
        expect(yield* fs.exists(cwd)).toBe(expected === "Success");
      }
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") { → if (cause instanceof Error && "code" in cause && cause.code === "ENOTFOUND") {
it.effect(
  "ZC8: zcp's `mate status` is read from its stdout, an `error` field in it included, while a missing zcp reads not-found and a non-zero exit reads failed",
  () =>
    Effect.gen(function* () {
      const status = yield* zcpAnswering({
        stdout:
          '{"installed":"0.8.0","latest":"0.8.1","contract":1,"updateAvailable":true,"checkedAt":"2026-09-09T00:00:00Z"}',
      }).cli;
      expect(yield* status.mateStatus()).toEqual({
        installed: "0.8.0",
        latest: "0.8.1",
        contract: 1,
        updateAvailable: true,
        checkedAt: "2026-09-09T00:00:00Z",
      });

      const degraded = yield* zcpAnswering({
        stdout:
          '{"installed":"0.8.0","latest":"0.8.0","contract":1,"updateAvailable":false,"checkedAt":"2026-09-09T00:00:00Z","error":"manifest unreachable"}',
      }).cli;
      expect((yield* degraded.mateStatus()).error).toBe("manifest unreachable");

      const missing = yield* zcpAnswering(missingZcp()).cli;
      expect((yield* Effect.flip(missing.mateStatus()))._tag).toBe("ZeropsCliNotFound");

      const exited = yield* zcpAnswering({
        stderr: "mate status: not inside a Zerops container\n",
        code: 1,
      }).cli;
      expect((yield* Effect.flip(exited.mateStatus()))._tag).toBe("ZeropsCliFailed");
    }),
);

// witness: apps/server/src/zerops/zcpVersion.ts | export const zcpVersionText = (version: string): string => version.replace(/^v(?=\d)/u, ""); → export const zcpVersionText = (version: string): string => version;
it("ZC9: zcp's status relays its own version reading without a leading v, and a status from an older zcp carries none", () => {
  for (const [line, expected] of [
    [
      '{"installed":"0.15.200","latest":"0.15.200","contract":1,"updateAvailable":false,"checkedAt":"2026-10-27T00:00:00Z","zcp":{"installed":"9.225.0","latest":"9.226.0","behind":true}}',
      {
        zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
      },
    ],
    [
      '{"installed":"0.15.200","latest":"0.15.200","contract":1,"updateAvailable":false,"checkedAt":"2026-10-27T00:00:00Z","zcp":{"installed":"v9.225.0","latest":"v9.226.0","behind":true}}',
      {
        zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
      },
    ],
    [
      '{"installed":"0.15.200","latest":"0.15.200","contract":1,"updateAvailable":false,"checkedAt":"2026-10-27T00:00:00Z","zcp":{"installed":"v9.226.0","latest":"","behind":false}}',
      {
        zcp: { installed: "9.226.0", latest: "", behind: false },
      },
    ],
    [
      '{"installed":"0.14.0","latest":"0.16.1","contract":1,"updateAvailable":true,"checkedAt":"2026-10-27T00:00:00Z","zcp":{"installed":"v9.226.0","latest":"v9.226.0","behind":false}}',
      {
        zcp: { installed: "9.226.0", latest: "9.226.0", behind: false },
      },
    ],
    [
      '{"installed":"0.15.200","latest":"0.15.200","contract":1,"updateAvailable":false,"checkedAt":"2026-10-27T00:00:00Z"}',
      { zcp: undefined },
    ],
  ] as const) {
    const result = parseMateStatusOutput(line);
    expect({ zcp: result?.zcp }).toEqual(expected);
  }
});

// witness: apps/server/src/zerops/ZeropsCli.ts | const parsed = parseMateUpdateOutput(result.stdout); → const parsed = result.code === 0 ? parseMateUpdateOutput(result.stdout) : undefined;
it.effect(
  "ZC10: zcp's `mate update` answer is returned even on a non-zero exit, a refusal that names no versions included, while stdout that is no answer reads failed",
  () =>
    Effect.gen(function* () {
      // zcp's answer, or the tag of the error the call ended in.
      const answerOf = (cli: ZeropsCli.ZeropsCli["Service"]) =>
        Effect.match(cli.mateUpdate(), {
          onFailure: (error) => error._tag,
          onSuccess: (answer) => answer,
        });
      const updated = yield* zcpAnswering({
        stdout: '{"action":"updated","from":"0.8.0","to":"0.8.1","restarted":true}',
      }).cli;
      expect(yield* answerOf(updated)).toEqual({
        action: "updated",
        from: "0.8.0",
        to: "0.8.1",
        restarted: true,
      });

      const failed = yield* zcpAnswering({
        stdout:
          '{"action":"none","from":"0.8.0","to":"0.8.0","restarted":false,"error":"manifest unreachable"}',
        code: 1,
      }).cli;
      expect(yield* answerOf(failed)).toEqual({
        action: "none",
        from: "0.8.0",
        to: "0.8.0",
        restarted: false,
        error: "manifest unreachable",
      });

      const refused = yield* zcpAnswering({
        stdout: '{"action":"none","restarted":false,"error":"ZCP_MATE_ENABLED is off"}',
        code: 1,
      }).cli;
      expect(yield* answerOf(refused)).toEqual({
        action: "none",
        restarted: false,
        error: "ZCP_MATE_ENABLED is off",
      });

      const unreadable = yield* zcpAnswering({ stdout: "not json", code: 1 }).cli;
      expect(yield* answerOf(unreadable)).toBe("ZeropsCliFailed");
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | ? new ZeropsCliTimedOut({ command, reason: cause.message }) → ? new ZeropsCliFailed({ command, reason: cause.message })
it.effect(
  "ZC-UPDATE-TIMEOUT: a person's Update that zcp does not finish in time fails as timed out, naming the timeout, while zcp printing no answer fails as zcp failed and an absent zcp as not found; breaks: an update still under way is reported as a failed one",
  () =>
    Effect.gen(function* () {
      const reasonOf = (answer: ZcpAnswer) =>
        Effect.gen(function* () {
          const cli = yield* zcpAnswering(answer).cli;
          const service = yield* makeMateUpdate({ cli, isZeropsEnvironment: true });
          return yield* Effect.match(service.update({}), {
            onFailure: (error) => ({ reason: error.reason, message: error.message }),
            onSuccess: () => ({ reason: "answered", message: "" }),
          });
        });
      const late = yield* reasonOf(
        new ProcessRunner.ProcessTimeoutError({
          command: "zcp",
          argumentCount: 3,
          timeoutMs: 300000,
        }),
      );
      expect(late.reason).toBe("timed-out");
      expect(late.message).toContain("timed out after 300000ms");
      expect((yield* reasonOf({ stdout: "not json", code: 1 })).reason).toBe("zcp-failed");
      expect((yield* reasonOf(missingZcp())).reason).toBe("zcp-not-found");
    }),
);

const releaseAnswering = (answer: ZcpAnswer, version = "9.320.1") => zcpAnswering(answer, version);

// witness: apps/server/src/zerops/ZeropsCli.ts | runRelease(["--lease-id", leaseId]) → runRelease(["--branch", leaseId])
it.effect(
  "ZC11: zcp is asked to release one holding as `lease release --lease-id` with its exact ID and `--json`, with stdin closed and force omitted",
  () =>
    Effect.gen(function* () {
      const zcp = releaseAnswering({ stdout: '{"released":[]}' });
      const result = yield* (yield* zcp.cli).leaseRelease(releaseHolding);
      expect(result.outcome).toBe("released");
      expect(zcp.calls).toEqual([
        { args: ["version"], stdin: "" },
        {
          args: ["lease", "release", "--lease-id", releaseHolding.leaseId, "--json"],
          stdin: "",
        },
      ]);
    }),
);

const heldAnswering = (version: string, release: string) => {
  const calls: Array<ReadonlyArray<string>> = [];
  const runner = Layer.succeed(ProcessRunner.ProcessRunner, {
    run: (input) =>
      Effect.sync(() => {
        calls.push(input.args);
        if (input.args[0] === "version")
          return ranOut({ stdout: `zcp v${version} (0869cf51a, 2026-12-13)\n` });
        return ranOut({ stdout: release });
      }),
  });
  return {
    calls,
    cli: ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
      Effect.provide(runner),
    ),
  };
};

// witness: apps/server/src/zerops/ZeropsCli.ts | const ZCP_LEASE_RELEASE_IF_HELD_SINCE = "9.429.0"; → const ZCP_LEASE_RELEASE_IF_HELD_SINCE = "9.271.0";
it.effect(
  "ZC-HELD: a crew lease whose id the Mate never recorded is released as `lease release --pool --branch --if-held`, never acquired; none held reads ended; an older zcp releases nothing",
  () =>
    Effect.gen(function* () {
      const seat = { pool: "apppool", branch: "crewtree/crew2-bo" };
      const held = heldAnswering(
        "9.429.0",
        '{"released":[{"lease":"apppool-7","outcome":"kept-warm"}]}',
      );
      expect((yield* (yield* held.cli).leaseReleaseHeld(seat)).outcome).toBe("released");
      expect(held.calls.filter((args) => args[0] === "lease")).toEqual([
        [
          "lease",
          "release",
          "--pool",
          "apppool",
          "--branch",
          "crewtree/crew2-bo",
          "--if-held",
          "--json",
        ],
      ]);
      const none = heldAnswering("9.429.0", '{"released":[],"none":"nothing held"}');
      expect((yield* (yield* none.cli).leaseReleaseHeld(seat)).outcome).toBe("ended");
      const old = heldAnswering("9.428.0", "{}");
      expect(yield* (yield* old.cli).leaseReleaseHeld(seat)).toEqual(
        expect.objectContaining({ outcome: "failed" }),
      );
      expect(old.calls.some((args) => args[0] === "lease")).toBe(false);
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | ...(read.refused.code === LEASE_POOL_FULL ? { full: true as const } : {}), → ...(read.refused.code !== LEASE_POOL_FULL ? { full: true as const } : {}),
it.effect(
  "ZC-ROOM: An acquire zcp refuses for a full pool reads as full, another refusal does not, and only a release says a copy may be free, never an acquire; breaks: a crew waiting for a copy asks again on its own refusal, for ever",
  () =>
    Effect.gen(function* () {
      // zcp refuses every acquire with `code` (exit 3) and releases what it is asked to.
      const refusing = (code: string) =>
        ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
          Effect.provide(
            Layer.succeed(ProcessRunner.ProcessRunner, {
              run: (input) =>
                Effect.succeed(
                  input.args[0] === "version"
                    ? ranOut({ stdout: "zcp v9.429.0 (0869cf51a, 2026-12-13)\n" })
                    : input.args[1] === "acquire"
                      ? ranOut({
                          stdout: JSON.stringify({
                            refused: { code, message: "All 3 copies are taken.", suggestion: "" },
                          }),
                          code: 3,
                        })
                      : ranOut({ stdout: '{"released":[]}' }),
                ),
            }),
          ),
        );
      const seat = { pool: "apppool", branch: "crewtree/crew2-bo" };
      const other = yield* (yield* refusing("API_ERROR")).leaseAcquire(seat);
      const cli = yield* refusing("LEASE_POOL_FULL");
      const signals = yield* Ref.make(0);
      yield* cli.roomMayBeMade.pipe(
        Stream.runForEach(() => Ref.update(signals, (n) => n + 1)),
        Effect.forkScoped,
      );
      yield* Effect.yieldNow;
      const full = yield* cli.leaseAcquire(seat);
      yield* cli.leaseReleaseHeld(seat);
      yield* Effect.yieldNow;
      expect([other, full, yield* Ref.get(signals)]).toEqual([
        { outcome: "refused", detail: "All 3 copies are taken." },
        { outcome: "refused", detail: "All 3 copies are taken.", full: true },
        1,
      ]);
    }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if ((yield* Ref.get(roomCount)) === before) return answer; → if ((yield* Ref.get(roomCount)) >= before) return answer;
it.effect(
  "ZC-ROOMRACE: A full pool's refusal of an acquire during which a copy was given back is asked once more, and one with no copy given back meanwhile is answered at once; breaks: a crew stops and gives its copies back while the next one asks, and the next crew's builder waits for a copy for ever",
  () =>
    Effect.gen(function* () {
      const seat = { pool: "apppool", branch: "crewtree/crew2-bo" };
      // zcp refuses every acquire as full; `during` runs inside the first acquire, before it answers.
      const asking = (during: (cli: ZeropsCli.ZeropsCli["Service"]) => Effect.Effect<unknown>) =>
        Effect.gen(function* () {
          let acquires = 0;
          const cli: ZeropsCli.ZeropsCli["Service"] = yield* ZeropsCli.make({
            command: "zcp",
            baseArgs: [],
            cwd: "/var/www",
          }).pipe(
            Effect.provide(
              Layer.succeed(ProcessRunner.ProcessRunner, {
                run: (input) =>
                  Effect.gen(function* () {
                    if (input.args[0] === "version")
                      return ranOut({ stdout: "zcp v9.429.0 (0869cf51a, 2026-12-13)\n" });
                    if (input.args[1] !== "acquire") return ranOut({ stdout: '{"released":[]}' });
                    if ((acquires += 1) === 1) yield* during(cli);
                    return ranOut({
                      stdout: JSON.stringify({
                        refused: { code: "LEASE_POOL_FULL", message: "Full.", suggestion: "" },
                      }),
                      code: 3,
                    });
                  }),
              }),
            ),
          );
          const answer = yield* cli.leaseAcquire(seat);
          return [answer.outcome, acquires] as const;
        });
      expect(yield* asking((cli) => cli.leaseReleaseHeld(seat))).toEqual(["refused", 2]);
      expect(yield* asking(() => Effect.void)).toEqual(["refused", 1]);
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | leased ? ableToReadLeaseHolds : ableToReadServiceHolds → ableToReadLeaseHolds
it.effect(
  "ZC-HOLDS: What only a crew's copy holds is read as `lease holds` on a lease or a dev service; an older zcp, an error and an answer that is none read as unread, never as nothing held; breaks: a copy with uploads in it is deleted as empty",
  () =>
    Effect.gen(function* () {
      const path = "/var/www/.crew/main-bo";
      const read = (version: string, answer: string, leased: boolean) =>
        Effect.gen(function* () {
          const zcp = heldAnswering(version, answer);
          const got = yield* (yield* zcp.cli).leaseHolds({ host: "appdev", leased, path });
          return { got, asked: zcp.calls.filter((args) => args[0] === "lease") };
        });
      const service = yield* read("9.796.0", `{"holds":["${path}/uploads/","dev.db"]}`, false);
      expect(service.got).toEqual({ outcome: "holds", files: ["uploads/", "dev.db"] });
      expect(service.asked).toEqual([
        ["lease", "holds", "--service", "appdev", "--path", path, "--json"],
      ]);
      const lease = yield* read("9.795.0", '{"holds":[]}', true);
      expect(lease.got).toEqual({ outcome: "holds", files: [] });
      expect(lease.asked[0]).toContain("--lease");
      for (const [version, leased] of [
        ["9.794.0", true],
        ["9.795.0", false],
      ] as const) {
        const old = yield* read(version, '{"holds":[]}', leased);
        expect([old.got.outcome, old.asked]).toEqual(["unread", []]);
      }
      for (const answer of ['{"error":"no such checkout"}', ""])
        expect((yield* read("9.796.0", answer, true)).got.outcome).toBe("unread");
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if (at !== 0 && at !== 3) return line; → if (at !== 0) return line;
it.effect(
  "ZC-HELDNAMES: A file only a copy holds is named by its path in the copy, without git's status letters or quoting, a renamed one by its new name; breaks: a person is asked about ?? /var/www/.crew/main-bo/new.txt",
  () =>
    Effect.gen(function* () {
      const path = "/var/www/.crew/main-bo";
      const holds = [
        `A  ${path}/k.yaml`,
        ` M ${path}/zerops.yaml`,
        `?? ${path}/"my dir/"`,
        `?? ${path}/"\\305\\276lu\\305\\245.txt"`,
        `R  ${path}/old.yaml -> new.yaml`,
        // As git writes them: a name with a space is quoted.
        `RM ${path}/mapping.csv -> "EUR -> USD.csv"`,
        `R  ${path}/"a -> \\"b" -> c.csv`,
        `${path}/dev.db`,
      ];
      const zcp = heldAnswering("9.796.0", JSON.stringify({ holds }));
      expect(yield* (yield* zcp.cli).leaseHolds({ host: "appdev", leased: false, path })).toEqual({
        outcome: "holds",
        files: [
          "k.yaml",
          "zerops.yaml",
          "my dir/",
          "žluť.txt",
          "new.yaml",
          "EUR -> USD.csv",
          "c.csv",
          "dev.db",
        ],
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if ("refused" in read && result.code === LEASE_REFUSED_EXIT) { → if ("refused" in read && result.code === 1) {
it.effect(
  "ZC12: A single holding's release reads released on exit 0, refused on exit 3 with its unsaved files and commits or other sessions, and failed with zcp's error otherwise",
  () =>
    Effect.gen(function* () {
      const released = yield* releaseAnswering({
        stdout: '{"released":[{"lease":"webpool-3","outcome":"kept-warm"}]}',
      }).cli;
      expect(yield* released.leaseRelease(releaseHolding)).toEqual({
        outcome: "released",
        leases: [{ lease: "webpool-3", outcome: "kept-warm" }],
      });

      const unsaved = yield* releaseAnswering({
        stdout:
          '{"refused":[{"lease":"webpool-3","unsaved":{"files":["src/app.ts"],"commits":["abc1234 wip"]}}]}',
        code: 3,
      }).cli;
      expect(yield* unsaved.leaseRelease(releaseHolding)).toEqual({
        outcome: "refused",
        leases: [
          { lease: "webpool-3", unsaved: { files: ["src/app.ts"], commits: ["abc1234 wip"] } },
        ],
      });

      const inUse = yield* releaseAnswering({
        stdout: '{"refused":[{"lease":"webpool-3","inUse":{"sessions":2}}]}',
        code: 3,
      }).cli;
      expect(yield* inUse.leaseRelease(releaseHolding)).toEqual({
        outcome: "refused",
        leases: [{ lease: "webpool-3", inUse: { sessions: 2 } }],
      });

      const failed = yield* releaseAnswering({
        stdout: '{"error":"the pool did not answer"}',
        code: 1,
      }).cli;
      expect(yield* failed.leaseRelease(releaseHolding)).toEqual({
        outcome: "failed",
        reason: "the pool did not answer",
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | const lines = stdout.split("\n"); → const lines = [stdout];
it.effect(
  "ZC13: zcp's answer is the last line of its stdout that reads as one, past any notice printed before it",
  () =>
    Effect.gen(function* () {
      const zcp = yield* releaseAnswering({
        stdout:
          'zcp v9.224.0 is available\n{"released":[{"lease":"webpool-3","outcome":"removed"}]}\n',
      }).cli;
      expect(yield* zcp.leaseRelease(releaseHolding)).toEqual({
        outcome: "released",
        leases: [{ lease: "webpool-3", outcome: "removed" }],
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | return unanswered(NOTHING_TO_READ); → return unanswered(result.stderr);
it.effect("ZC14: A release zcp gave no answer to never carries what zcp wrote to stderr", () =>
  Effect.gen(function* () {
    const zcp = yield* releaseAnswering({ stderr: "panic at /var/www/.zcp/state\n", code: 2 }).cli;
    const result = yield* zcp.leaseRelease(releaseHolding);
    expect(result).toEqual({ outcome: "unanswered", reason: "zcp gave no answer to read" });
  }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | Effect.catch(Effect.succeed), → Effect.catch(Effect.die),
it.effect(
  "ZC15: Only the archive retries a timeout or temporary spawn failure. A missing zcp or its own error ends the attempt; breaks: the archive abandons a copy on timeout or retries a refusal",
  () =>
    Effect.gen(function* () {
      const outcomes = [];
      for (const answer of [
        new ProcessRunner.ProcessTimeoutError({ command: "zcp", argumentCount: 0, timeoutMs: 200 }),
        new ProcessRunner.ProcessSpawnError({
          command: "zcp",
          argumentCount: 0,
          cause: Object.assign(new Error("spawn zcp EAGAIN"), { code: "EAGAIN" }),
        }),
        { stdout: '{"error":"the pool did not answer"}', code: 1 },
        missingZcp(),
      ]) {
        const zcp = yield* releaseAnswering(answer).cli;
        const exit = yield* Effect.exit(zcp.leaseRelease(releaseHolding));
        outcomes.push(Exit.isSuccess(exit) ? exit.value.outcome : "not an answer");
        expect((yield* zcp.leaseReleaseCopy(releaseHolding)).outcome).toBe("failed");
      }
      expect(outcomes).toEqual(["unanswered", "unanswered", "failed", "failed"]);
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if (have[index]! !== want[index]!) return have[index]! > want[index]!; → if (have[index]! !== want[index]!) return true;
it.effect(
  "ZC16: A zcp older than 9.320.1, a dev build of one, or one whose version cannot be read is asked only its version for an archive release, which releases nothing",
  () =>
    Effect.gen(function* () {
      for (const [version, outcome] of [
        ["9.320.0", "failed"],
        ["9.320.0-818-g0869cf51a", "failed"],
        ["dev", "unanswered"],
      ] as const) {
        const zcp = releaseAnswering({ stdout: '{"released":[]}' }, version);
        const result = yield* (yield* zcp.cli).leaseRelease(releaseHolding);
        expect(result.outcome).toBe(outcome);
        expect(zcp.calls.map((call) => call.args[0])).toEqual(["version"]);
      }

      const withoutRelease = yield* releaseAnswering(
        { stderr: 'unknown command "lease"\n', code: 2 },
        "9.320.0",
      ).cli;
      expect((yield* withoutRelease.leaseRelease(releaseHolding)).outcome).toBe("failed");
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | ? Effect.succeed(true) → ? Effect.map(version, (installed) => zcpAtLeast(installed, since))
it.effect("ZC17: A zcp once found able to release is not asked its version again", () =>
  Effect.gen(function* () {
    const zcp = releaseAnswering({ stdout: '{"released":[]}' });
    const cli = yield* zcp.cli;
    yield* cli.leaseRelease(releaseHolding);
    yield* cli.leaseRelease(releaseHolding);
    expect(zcp.calls.map((call) => call.args[0])).toEqual(["version", "lease", "lease"]);
  }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | able.failure === "missing" ? NOT_INSTALLED : unanswered(VERSION_UNREAD) → unanswered(VERSION_UNREAD)
it.effect(
  "ZC-VERSIONUNREAD: Only an unreadable version leaves a release unanswered when checking zcp support; breaks: the archive retries a release on a Mate without zcp",
  () =>
    Effect.gen(function* () {
      const unread = yield* releaseAnswering({ stdout: '{"released":[]}' }, "dev").cli;
      expect(yield* unread.leaseRelease(releaseHolding)).toEqual({
        outcome: "unanswered",
        reason: "Mate cannot read zcp's version now. Try again.",
      });
      const old = yield* releaseAnswering({ stdout: '{"released":[]}' }, "9.320.0").cli;
      expect(yield* old.leaseRelease(releaseHolding)).toEqual({
        outcome: "failed",
        reason: "this zcp can't release yet",
      });
      const absent = yield* zcpAnswering({}, missingZcp()).cli;
      expect(yield* absent.leaseRelease(releaseHolding)).toEqual({
        outcome: "failed",
        reason: "zcp is not installed here",
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | if (!options.isZeropsEnvironment) return Effect.undefined; → if (options.isZeropsEnvironment) return Effect.undefined;
it.effect(
  "ZC18: Outside a Zerops project the Mate's update line is absent and zcp is never asked; inside one it holds zcp's answer, and stays absent when zcp is missing",
  () =>
    Effect.gen(function* () {
      let called = false;
      const outside = yield* Effect.scoped(
        makeMateUpdate({
          cli: stubCli(() => {
            called = true;
            return Effect.succeed(STATUS_RESULT);
          }),
          isZeropsEnvironment: false,
        }),
      );
      expect(yield* outside.current).toBeUndefined();
      expect(called).toBe(false);

      const inside = yield* Effect.scoped(
        makeMateUpdate({
          cli: stubCli(() => Effect.succeed(STATUS_RESULT)),
          isZeropsEnvironment: true,
        }),
      );
      expect(yield* inside.current).toEqual({
        installed: "0.8.0",
        latest: "0.8.1",
        available: true,
        checkedAt: "2026-09-09T00:00:00Z",
      });

      const missing = yield* Effect.scoped(
        makeMateUpdate({
          cli: stubCli(() => Effect.fail(new ZeropsCli.ZeropsCliNotFound({ command: "zcp" }))),
          isZeropsEnvironment: true,
        }),
      );
      expect(yield* missing.current).toBeUndefined();
    }),
);

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | status?.error === undefined → true
it.effect(
  "ZC19: A failed check reports its failure and keeps the last good update line in the descriptor",
  () =>
    Effect.gen(function* () {
      let call = 0;
      const service = yield* Effect.scoped(
        makeMateUpdate({
          cli: stubCli(() => {
            call += 1;
            if (call === 1) return Effect.succeed(STATUS_RESULT);
            if (call === 2)
              return Effect.succeed({
                ...STATUS_RESULT,
                latest: "",
                error: "release source failed",
              });
            return Effect.fail(
              new ZeropsCli.ZeropsCliFailed({ command: "zcp", reason: "timed out" }),
            );
          }),
          isZeropsEnvironment: true,
        }),
      );
      const lastGood = {
        installed: "0.8.0",
        latest: "0.8.1",
        available: true,
        checkedAt: "2026-09-09T00:00:00Z",
      };
      const checked = service.check.pipe(
        Effect.match({ onFailure: (error) => error.message, onSuccess: () => "answered" }),
      );
      expect(yield* service.current).toEqual(lastGood);
      expect(yield* checked).toBe("The release source didn't answer.");
      expect(yield* checked).toBe("zcp couldn't check for updates.");
      expect(yield* service.current).toEqual(lastGood);
    }),
);

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | ...(status.zcp === undefined ? {} : { zcp: status.zcp }), → ...{},
it.effect("ZC20: The update line relays zcp's reading of itself", () =>
  Effect.gen(function* () {
    const service = yield* makeMateUpdate({
      cli: stubCli(() =>
        Effect.succeed({
          installed: "0.15.200",
          latest: "0.15.200",
          contract: 1,
          updateAvailable: false,
          checkedAt: "2026-10-27T00:00:00Z",
          zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
        }),
      ),
      isZeropsEnvironment: true,
    });
    expect(yield* service.current).toMatchObject({
      zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
    });
  }).pipe(Effect.scoped),
);

// witness: apps/server/src/zerops/ZeropsMateUpdate.ts | const readLocal = localStatus.pipe(Effect.flatMap(hold), Effect.asVoid); → const readLocal = Effect.void;
it.effect(
  "ZC21: A local re-read of zcp's status relays what changed since the last read, and the update line publishes it",
  () =>
    Effect.gen(function* () {
      const moved = yield* Effect.fromNullishOr(
        parseMateStatusOutput(
          JSON.stringify({
            installed: "0.8.0",
            latest: "0.8.1",
            contract: 1,
            updateAvailable: true,
            checkedAt: "2026-09-09T01:00:00Z",
            zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
          }),
        ),
      );
      const reads: Array<boolean | undefined> = [];
      const service = yield* makeMateUpdate({
        cli: stubCli((options) => {
          reads.push(options?.local);
          return Effect.succeed(reads.length === 1 ? STATUS_RESULT : moved);
        }),
        isZeropsEnvironment: true,
      });
      const heard = yield* Stream.runCollect(Stream.take(service.changes, 2)).pipe(
        Effect.forkScoped({ startImmediately: true }),
      );
      yield* service.readLocal;
      const relayed = {
        installed: "0.8.0",
        latest: "0.8.1",
        available: true,
        checkedAt: "2026-09-09T01:00:00Z",
        zcp: { installed: "9.225.0", latest: "9.226.0", behind: true },
      };
      expect(reads).toEqual([true, true]);
      expect(yield* service.current).toEqual(relayed);
      expect([...(yield* Fiber.join(heard))][1]).toEqual(relayed);
    }).pipe(Effect.scoped),
);

const whereText =
  "Where the work stands, read by zcp at 2026-11-25T21:56:00Z. A tool result you received after that is newer.\nwebpool-1 (this conversation's): branch feat-x, 1 unsaved file";
const whereAnswer = JSON.stringify({
  where: whereText,
  readAt: "2026-11-25T21:56:00Z",
  tookMs: 42,
});

// witness: apps/server/src/zerops/ZeropsCli.ts | ...leases.flatMap((alias) => ["--lease", alias]), → ...leases.slice(0, 1).flatMap((alias) => ["--lease", alias]),
it.effect(
  "ZC22: zcp is asked where the work stands as `where --json`, with one `--lease` per bound alias and stdin closed. Several aliases require zcp 9.320.1 or later.",
  () =>
    Effect.gen(function* () {
      const plain = zcpAnswering({ stdout: whereAnswer }, "9.275.0");
      expect(yield* (yield* plain.cli).where([])).toBe(whereText);
      expect(plain.calls).toEqual([
        { args: ["version"], stdin: "" },
        { args: ["where", "--json"], stdin: "" },
      ]);
      const leased = zcpAnswering({ stdout: whereAnswer }, "9.275.0");
      expect(yield* (yield* leased.cli).where(["webpool-1"])).toBe(whereText);
      expect(leased.calls).toEqual([
        { args: ["version"], stdin: "" },
        { args: ["where", "--lease", "webpool-1", "--json"], stdin: "" },
      ]);

      const leases = ["webpool-1", "apipool-2"];
      const multiple = zcpAnswering({ stdout: whereAnswer }, "9.320.1");
      expect(yield* (yield* multiple.cli).where(leases)).toBe(whereText);
      expect(multiple.calls).toEqual([
        { args: ["version"], stdin: "" },
        { args: ["where", "--lease", "webpool-1", "--lease", "apipool-2", "--json"], stdin: "" },
      ]);
      const older = zcpAnswering({ stdout: whereAnswer }, "9.320.0");
      expect(yield* (yield* older.cli).where(leases)).toBeNull();
      expect(older.calls).toEqual([{ args: ["version"], stdin: "" }]);
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if (code !== 0) return { outcome: "none", reason: `exit ${code}` } as const; → if (false && code !== 0) return { outcome: "none", reason: `exit ${code}` } as const;
it.effect(
  "ZC23: A where answer reads its text only on exit 0 with a text; an empty text, an error answer, an exit of a zcp without the verb, stdout that is no answer, a zcp that did not answer in time and a missing zcp all read none and never fail; breaks: a zcp that cannot answer fails or holds a person's message",
  () =>
    Effect.gen(function* () {
      const timeout = new ProcessRunner.ProcessTimeoutError({
        command: "zcp",
        argumentCount: 0,
        timeoutMs: 5000,
      });
      const answers: ReadonlyArray<readonly [ZcpAnswer, string | null]> = [
        [{ stdout: `notice\n${whereAnswer}\n` }, whereText],
        [
          { stdout: JSON.stringify({ where: "", readAt: "2026-11-25T21:56:00Z", tookMs: 1 }) },
          null,
        ],
        [{ stdout: '{"error":"unavailable"}', code: 1 }, null],
        [{ stderr: "unknown command", code: 2 }, null],
        [{ stdout: "not an answer" }, null],
        [{ stdout: whereAnswer, code: 1 }, null],
        [timeout, null],
        [missingZcp(), null],
      ];
      for (const [answer, expected] of answers) {
        const cli = yield* zcpAnswering(answer, "9.275.0").cli;
        const exit = yield* Effect.exit(cli.where([]));
        expect(Exit.isSuccess(exit) ? exit.value : "failed").toBe(expected);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | const ZCP_WHERE_SINCE = "9.275.0"; → const ZCP_WHERE_SINCE = "0.0.0";
it.effect(
  "ZC24: A zcp older than 9.275.0, a dev build of one, or one whose version cannot be read is asked only its version, never where; breaks: an old zcp starts its MCP server on the verb it does not know",
  () =>
    Effect.gen(function* () {
      for (const version of ["9.274.0", "9.274.0-3-gabc", "dev"]) {
        const zcp = zcpAnswering({ stdout: whereAnswer }, version);
        expect(yield* (yield* zcp.cli).where([])).toBeNull();
        expect(zcp.calls).toEqual([{ args: ["version"], stdin: "" }]);
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | const ZCP_LEASE_TASK_SINCE = "9.304.0"; → const ZCP_LEASE_TASK_SINCE = ZCP_LEASE_ACQUIRE_SINCE;
it.effect(
  "ZC26: Only zcp 9.304.0 or later is asked to keep a lease's task, with the holding's exact ID, the task ID and stdin closed.",
  () =>
    Effect.gen(function* () {
      const leaseId = "webpool-3/2026-11-28T08:42:00.123456789Z";
      const input = { leaseId, taskId: "task-7" };
      const old = zcpAnswering({ code: 1 }, "9.303.0");
      expect(yield* (yield* old.cli).leaseTask(input)).toEqual({
        outcome: "failed",
        reason: "zcp too old",
      });
      expect(old.calls).toEqual([{ args: ["version"], stdin: "" }]);

      const supported = zcpAnswering({ code: 1 }, "9.304.0");
      yield* (yield* supported.cli).leaseTask(input);
      expect(supported.calls.at(-1)).toEqual({
        args: ["lease", "task", "--lease-id", leaseId, "--task", "task-7", "--json"],
        stdin: "",
      });
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | ...(value.replace === true ? ["--replace"] : []), → ...[],
it.effect(
  "ZC-ASKHELD: Whether an asked value is there is `ask held` with its key, its service, its stage's project and whether it replaces one, stdin closed; only zcp's own held answer says so, or that a person left it empty, and an error, a usage of an older zcp, a timeout or a missing zcp says nothing; breaks: a card closes on a value nobody read",
  () =>
    Effect.gen(function* () {
      const held = zcpAnswering({ stdout: '{"held":true}' }, "9.676.0");
      const cli = yield* held.cli;
      expect(yield* cli.askHeld({ key: "K", service: "api", environment: "p1" })).toBe(true);
      expect(held.calls.at(-1)).toEqual({
        args: ["ask", "held", "--key", "K", "--service", "api", "--environment", "p1", "--json"],
        stdin: "",
      });
      yield* cli.askHeld({ key: "K", replace: true });
      expect(held.calls.at(-1)?.args).toEqual(["ask", "held", "--key", "K", "--replace", "--json"]);
      const cases: ReadonlyArray<readonly [ZcpAnswer, boolean | "leftEmpty" | "recipe" | null]> = [
        [{ stdout: '{"held":false}' }, false],
        [{ stdout: '{"held":false,"recipe":true}' }, "recipe"],
        [{ stdout: '{"held":true,"leftEmpty":true}' }, "leftEmpty"],
        [{ stdout: '{"error":"HQ did not answer","code":"unread"}', code: 1 }, null],
        [{ stdout: "usage: zcp", code: 2 }, null],
        [missingZcp(), null],
      ];
      for (const [answer, expected] of cases)
        expect(yield* (yield* zcpAnswering(answer, "9.676.0").cli).askHeld({ key: "K" })).toBe(
          expected,
        );
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | reason: "zcp does not know the decline" → reason: ""
it.effect(
  "ZC-ASKDECLINED: A declined value is told by `ask declined` with its key, its service, the project of its stage or production and when, stdin closed; zcp's answer reads told, an error and an older zcp's usage read failed, so the agent hears at once, and no answer reads unreachable, which the effect retries; breaks: an older zcp holds the agent through every retry",
  () =>
    Effect.gen(function* () {
      const input = { key: "K", service: "api", at: 1_766_534_400_000 };
      const cases: ReadonlyArray<readonly [ZcpAnswer, unknown]> = [
        [{ stdout: '{"key":"K","declined":true}' }, { outcome: "told", declined: true }],
        [
          { stdout: '{"error":"no such service","code":"unknown_service"}', code: 1 },
          { outcome: "failed", reason: "no such service" },
        ],
        [
          { stdout: "usage: zcp", code: 2 },
          { outcome: "failed", reason: "zcp does not know the decline" },
        ],
        [missingZcp(), { outcome: "unreachable", reason: "zcp did not answer" }],
      ];
      const there = zcpAnswering({ stdout: '{"key":"K","declined":true}' }, "9.676.0");
      yield* (yield* there.cli).askDeclined({ ...input, environment: "p-stage" });
      expect(there.calls.at(-1)?.args).toEqual([
        ...["ask", "declined", "--key", "K", "--service", "api", "--environment", "p-stage"],
        ...["--at", "2025-12-24T00:00:00.000Z", "--json"],
      ]);
      for (const [answer, expected] of cases) {
        const zcp = zcpAnswering(answer, "9.676.0");
        expect(yield* (yield* zcp.cli).askDeclined(input)).toEqual(expected);
        expect(zcp.calls.at(-1)).toEqual({
          args: [
            ...["ask", "declined", "--key", "K", "--service", "api"],
            ...["--at", "2025-12-24T00:00:00.000Z", "--json"],
          ],
          stdin: "",
        });
      }
    }),
);

// witness: apps/server/src/zerops/ZeropsCli.ts | if (code === LEASE_REFUSED_EXIT && answer !== undefined && "refused" in answer) → if (false)
it.effect(
  "ZC-ORIGINTELL: The origin tell runs `origin answered --repo --url --json` with stdin closed; exit 0 reads told (ended as zcp says), exit 3 with a refusal reads refused with its code, an error answer reads failed, and no answer, a timeout or a missing zcp read unreachable, which the effect retries; breaks: a refusal is retried forever, or an unanswered tell is dropped",
  () =>
    Effect.gen(function* () {
      const input = { repo: "apidev", url: "https://gitlab.com/acme/kiln" };
      const timeout = new ProcessRunner.ProcessTimeoutError({
        command: "zcp",
        argumentCount: 0,
        timeoutMs: 5000,
      });
      const cases: ReadonlyArray<readonly [ZcpAnswer, string]> = [
        [{ stdout: JSON.stringify({ ...input, ended: true }) }, "told:true"],
        [{ stdout: JSON.stringify({ ...input, ended: false }) }, "told:false"],
        [
          { stdout: JSON.stringify({ refused: { code: "on_github", message: "x" } }), code: 3 },
          "refused:on_github",
        ],
        [{ stdout: JSON.stringify({ error: "no such ask" }), code: 1 }, "failed"],
        [{ stdout: "not an answer" }, "unreachable"],
        [timeout, "unreachable"],
        [missingZcp(), "unreachable"],
      ];
      for (const [answer, expected] of cases) {
        const zcp = zcpAnswering(answer, "9.613.0");
        const result = yield* (yield* zcp.cli).originAnswered(input);
        const read =
          result.outcome === "told"
            ? `told:${String(result.ended)}`
            : result.outcome === "refused"
              ? `refused:${result.code}`
              : result.outcome;
        expect(read).toBe(expected);
        expect(zcp.calls.at(-1)).toEqual({
          args: ["origin", "answered", "--repo", "apidev", "--url", input.url, "--json"],
          stdin: "",
        });
      }
    }),
);
