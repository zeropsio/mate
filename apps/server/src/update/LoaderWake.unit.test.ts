import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type * as ProcessRunner from "../processRunner.ts";
import { LOADER_WAKE_COMMAND, makeLoaderWake } from "./LoaderWake.ts";

const runner = (
  code: number,
  ran: Array<ProcessRunner.ProcessRunInput>,
): ProcessRunner.ProcessRunner["Service"] => ({
  run: (input) =>
    Effect.sync(() => {
      ran.push(input);
      return {
        stdout: "",
        stderr: code === 0 ? "" : "Unit mate-loader-wake.service not found.",
        code: code as never,
        timedOut: false,
        stdoutTruncated: false,
        stderrTruncated: false,
        stdoutInvalidUtf8: false,
        stderrInvalidUtf8: false,
      };
    }),
});

// witness: apps/server/src/update/LoaderWake.ts | args: ["systemctl", "start", "--no-block", LOADER_WAKE_UNIT], → args: ["systemctl", "start", LOADER_WAKE_UNIT],
it.effect(
  "LW-COMMAND: The Mate server wakes the loader as zcp's wakeLoader does, sudo systemctl start --no-block mate-loader-wake.service, and a Mate without the loader's unit only logs it; breaks: HQ's release frame wakes nothing, blocks the link on the loader's whole run, or fails the server where no loader runs",
  () =>
    Effect.gen(function* () {
      const ran: Array<ProcessRunner.ProcessRunInput> = [];
      yield* makeLoaderWake(runner(0, ran));
      yield* makeLoaderWake(runner(5, ran));
      assert.deepStrictEqual(
        ran.map((input) => [input.command, ...input.args].join(" ")),
        [
          "sudo systemctl start --no-block mate-loader-wake.service",
          "sudo systemctl start --no-block mate-loader-wake.service",
        ],
      );
      assert.strictEqual(LOADER_WAKE_COMMAND.command, "sudo");
    }),
);
