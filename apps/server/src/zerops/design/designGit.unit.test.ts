import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { VcsProcessExitError } from "@t3tools/contracts";

import { VcsProcess } from "../../vcs/VcsProcess.ts";
import { makeDesignGit } from "./designGit.ts";

// A Mate new to the project: its repository has no commit yet, and git asked to read anything
// without a commit named reads HEAD and fails.
const newRepository = Layer.succeed(VcsProcess, {
  run: (input) =>
    Effect.fail(
      new VcsProcessExitError({
        operation: input.operation,
        command: input.command,
        cwd: input.cwd,
        exitCode: 128,
        detail: "fatal: your current branch 'main' does not have any commits yet",
      }),
    ),
});

// witness: apps/server/src/zerops/design/designGit.ts | if (tips.size === 0) → if (tips.size < 0)
it.effect(
  "DG-MAINONLY: A group of designs that stand only on main, none with a branch of its own, is read as having no tips, so a Mate new to the project still brings them in; breaks: the read asks git for the tips of no branch at all, and a new repository's git fails the whole group",
  () =>
    Effect.gen(function* () {
      const git = yield* makeDesignGit({ state: "/nowhere/state" });
      const read = yield* Effect.exit(git.tipsOf(new Map()));
      assert.isTrue(Exit.isSuccess(read));
      if (Exit.isSuccess(read)) assert.strictEqual(read.value.size, 0);
    }).pipe(Effect.provide(Layer.merge(newRepository, NodeServices.layer))),
);
