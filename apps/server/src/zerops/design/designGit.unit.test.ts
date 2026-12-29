import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import { VcsProcessExitError } from "@t3tools/contracts";

import { VcsProcess } from "../../vcs/VcsProcess.ts";
import { makeDesignGit } from "./designGit.ts";
import { packSteps, saveMessage } from "./designSave.ts";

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

// witness: apps/server/src/zerops/design/designGit.ts |                 : (unpackSteps(steps) ?? []).filter(({ step }) => step.file === file); →                 : [];
it.effect(
  "DG-STEPSON: The steps the saves of one page carry are read from its history, each with whose hand it was, the steps of other files they carry left out, and a save that carries none adds nothing; breaks: who made a page days ago is not known when an agent writes it anew, and she is never told",
  () =>
    Effect.gen(function* () {
      const ana = { kind: "person" as const, id: "u-ana", name: "Ana", mate: "id-Juno" };
      const make = (clock: number, file: string) => ({
        seat: "id-Juno",
        clock,
        file,
        ops: [{ op: "make" as const, file, text: "" }],
      });
      const save = (steps?: string) =>
        saveMessage({
          design: "Shop",
          name: "shop",
          screens: ["p0.html"],
          record: { by: [ana], files: ["p0.html"], ...(steps === undefined ? {} : { steps }) },
        });
      const log = [
        save(),
        save(packSteps([{ step: make(1, "p0.html"), by: ana }, { step: make(2, "home.html") }])),
      ].join("\0");
      const asked: Array<ReadonlyArray<string>> = [];
      const history = Layer.succeed(VcsProcess, {
        run: (input) =>
          Effect.sync(() => {
            asked.push(input.args);
            input.onStdoutChunk?.(new TextEncoder().encode(log));
            return {
              exitCode: 0 as never,
              stdout: "",
              stderr: "",
              stdoutTruncated: false,
              stderrTruncated: false,
            };
          }),
      });
      const read = yield* Effect.flatMap(makeDesignGit({ state: "/nowhere/state" }), (git) =>
        git.stepsOn("abc", "shop", "p0.html", 1_000),
      ).pipe(Effect.provide(Layer.merge(history, NodeServices.layer)));
      assert.deepStrictEqual(
        [read.map(({ step, by }) => [step.file, step.clock, by?.name]), asked.at(-1)?.at(-1)],
        [[["p0.html", 1, "Ana"]], "design/shop/p0.html"],
      );
    }),
);
