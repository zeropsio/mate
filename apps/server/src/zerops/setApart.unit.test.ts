// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import * as ServerConfig from "../config.ts";
import * as ProcessRunner from "../processRunner.ts";
import { resolveZeropsEnvironment } from "./ZeropsEnvironment.ts";
import { makeLinkCommands } from "./zeropsLinkCommand.ts";

const config = {
  cwd: NodeOS.tmpdir(),
  zerops: resolveZeropsEnvironment({ projectId: "TEST000000000000000023", apiHost: undefined }),
};
const command = { type: "command", id: "c1", command: "touch", args: ["made"] } as const;
const answer = Effect.fnUntraced(function* (
  sent: Parameters<Effect.Success<typeof makeLinkCommands>>[0],
) {
  const answers = yield* makeLinkCommands;
  return yield* answers(sent, () => Effect.void);
});

// witness: apps/server/src/zerops/setApart.ts | "$1" >&2; exit 1; }', → "$1" >&2; }',
it.effect(
  "RH-APART: An operator's command that cannot be moved out of the Mate's service is not run, and the answer says so; breaks: it runs as the Mate's own work and reaches the owner's computer",
  () =>
    Effect.gen(function* () {
      const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "apart-"));
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => NodeFS.rmSync(dir, { recursive: true, force: true })),
      );
      // A systemd that refuses; where there is no /proc, the unit is unknown before it is asked.
      NodeFS.writeFileSync(
        NodePath.join(dir, "sudo"),
        "#!/bin/sh\necho Access denied >&2\nexit 1\n",
        {
          mode: 0o755,
        },
      );
      const real = yield* ProcessRunner.ProcessRunner;
      const refusing = {
        run: (input: ProcessRunner.ProcessRunInput) =>
          real.run({ ...input, env: { PATH: `${dir}:/usr/bin:/bin` } }),
      };
      const said = yield* answer({ ...command, cwd: dir }).pipe(
        Effect.provideService(ProcessRunner.ProcessRunner, refusing),
      );
      expect(said).toEqual({
        type: "command-result",
        id: "c1",
        ran: false,
        reason: "not_set_apart",
      });
      expect(NodeFS.existsSync(NodePath.join(dir, "made"))).toBe(false);
    }).pipe(
      Effect.scoped,
      Effect.provideService(ServerConfig.ServerConfig, config as never),
      Effect.provide(ProcessRunner.layer.pipe(Layer.provide(NodeServices.layer))),
    ),
);

// witness: apps/server/src/zerops/setApart.ts | why.startsWith("apart ") → why !== ""
it.effect(
  "RH-APARTENDS: An operator's command set apart answers its own output and exit code, also when it prints what a refusal prints, and one that systemd moved but that cannot be started is a spawn failure as before; breaks: a missing program reads as a Mate that cannot set commands apart",
  () =>
    Effect.gen(function* () {
      const asked: Array<ProcessRunner.ProcessRunInput> = [];
      const ends = (
        code: number,
        stderr: (word: string) => string,
      ): ProcessRunner.ProcessRunner["Service"] => ({
        run: (input) => {
          asked.push(input);
          return Effect.succeed({
            stdout: "out",
            stderr: stderr(input.args[4] ?? ""),
            code: ChildProcessSpawner.ExitCode(code),
            timedOut: false,
            stdoutTruncated: false,
            stderrTruncated: false,
            stdoutInvalidUtf8: false,
            stderrInvalidUtf8: false,
          });
        },
      });
      const through = (runner: ProcessRunner.ProcessRunner["Service"]) =>
        answer(command).pipe(Effect.provideService(ProcessRunner.ProcessRunner, runner));
      expect(yield* through(ends(3, () => "\nsome-word apart no"))).toMatchObject({
        ran: true,
        exitCode: 3,
        stdout: "out",
        stderr: "\nsome-word apart no",
      });
      expect(asked[0]?.args.slice(5)).toEqual(["touch", "made"]);
      expect(
        yield* through(ends(1, (word) => `exec: touch: not found\n\n${word} start`)),
      ).toMatchObject({ ran: false, reason: "spawn_failed" });
      expect(yield* through(ends(1, (word) => `\n${word} apart denied`))).toMatchObject({
        ran: false,
        reason: "not_set_apart",
      });
    }).pipe(Effect.provideService(ServerConfig.ServerConfig, config as never)),
);
