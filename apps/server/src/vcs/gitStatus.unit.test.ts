import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Sink from "effect/Sink";
import * as Stream from "effect/Stream";
import { ChildProcessSpawner } from "effect/process";
import { makeGitProcess } from "./gitProcess.ts";
import { makeGitRemotes } from "./gitRemotes.ts";
import { makeGitStatus } from "./gitStatus.ts";
import { makeGitPull } from "./gitPull.ts";

// witness: apps/server/src/vcs/gitProcess.ts | if (head && head !== "(detached)") return head; → if (head) return head;
it.effect(
  "GIT-ATTACHED: Status and pull distinguish a branch named (detached) from a detached checkout",
  () =>
    Effect.gen(function* () {
      let output: Record<string, string> = {};
      const spawner = ChildProcessSpawner.make((command) => {
        const args = command._tag === "StandardCommand" ? command.args.join(" ") : "";
        const stdout = output[args];
        const code = ChildProcessSpawner.ExitCode(stdout === undefined ? 1 : 0);
        return Effect.succeed(
          ChildProcessSpawner.makeHandle({
            pid: ChildProcessSpawner.ProcessId(1),
            exitCode: Effect.succeed(code),
            exitStatus: Effect.succeed({ _tag: "Exited", code }),
            isRunning: Effect.succeed(false),
            kill: () => Effect.void,
            unref: Effect.succeed(Effect.void),
            stdin: Sink.drain,
            stdout: Stream.make(new TextEncoder().encode(stdout ?? "")),
            stderr: Stream.empty,
            all: Stream.empty,
            getInputFd: () => Sink.drain,
            getOutputFd: () => Stream.empty,
          }),
        );
      });
      const runner = yield* makeGitProcess().pipe(
        Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
      );
      const git = { ...runner, ...(yield* makeGitRemotes(runner)) };
      const status = makeGitStatus(git);
      const pull = makeGitPull({ ...git, ...status });
      const cwd = "/checkout";
      const results = [];
      for (const [head, current, abbreviated] of [
        ["(fix)", "(fix)\n", "(fix)\n"],
        ["(detached)", "(detached)\n", "(detached)\n"],
        ["(detached)", "", "HEAD\n"],
        ["(detached)", "(detached)\n", "(detached)\n"],
        ["(fix)", "(fix)\n", "heads/(fix)\n"],
      ] as const) {
        output = {
          "rev-parse --git-path index": ".git/index\n",
          "rev-parse --git-common-dir": ".git\n",
          "rev-parse --show-toplevel": "/checkout\n",
          "symbolic-ref --quiet --short HEAD": current ? abbreviated : "",
          "rev-parse --abbrev-ref HEAD": abbreviated,
          "branch --show-current": current,
          "status --porcelain=2 --branch -z": `# branch.head ${head}\0`,
          "diff-index -M --numstat -z HEAD --": "",
        };
        results.push([
          (yield* status.statusDetailsLocal(cwd)).branch,
          (yield* status.statusDetailsRemote(cwd)).branch,
          (yield* runner.resolveRepositoryPathsUncached(cwd))?.currentBranch,
          (yield* Effect.flip(pull.pullCurrentBranch(cwd))).detail.includes("upstream"),
        ]);
      }
      expect(results).toEqual([
        ["(fix)", "(fix)", "(fix)", true],
        ["(detached)", "(detached)", "(detached)", true],
        [null, null, null, false],
        ["(detached)", "(detached)", "(detached)", true],
        ["(fix)", "(fix)", "(fix)", true],
      ]);
    }).pipe(Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer))),
);
