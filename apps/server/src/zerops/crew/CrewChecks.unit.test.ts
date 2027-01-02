import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { classifyExit, make } from "./CrewChecks.ts";
import { ProcessRunner } from "../../processRunner.ts";
import * as ZeropsCli from "../ZeropsCli.ts";
import { CrewShell } from "./CrewShell.ts";

const TAIL = " RUN  v3.2.4 /var/www/.crew/main-sol\n ✓ src/app.test.ts (12 tests) 840ms\n";

// witness: apps/server/src/zerops/crew/CrewChecks.ts | ? elapsed > limit → ? elapsed < limit
it("CM-KILLATTIMEOUT: A check `timeout` had to KILL after its TERM (exit 137, past the limit) is a timeout, and a signal before the limit is a kill, both with the output they printed; breaks: a check that ran out its ten minutes reads as killed, which everyone takes for the host running out of memory", () => {
  expect([classifyExit(137, TAIL, 605, 600), classifyExit(137, TAIL, 240, 600)]).toEqual([
    { _tag: "timed-out", tail: TAIL },
    { _tag: "killed", signal: 9, tail: TAIL },
  ]);
});

/** A check on a service whose `zcp node-heap` prints `measure` and whose copy answers `printed`: its outcome and the script it ran. */
const checked = (measure: string, printed: string) =>
  Effect.gen(function* () {
    const scripts: Array<string> = [];
    const cli = yield* ZeropsCli.make({ command: "zcp", baseArgs: [], cwd: "/var/www" }).pipe(
      Effect.provideService(ProcessRunner, {
        run: ({ args }) =>
          Effect.succeed({
            stdout: args.join(" ") === "node-heap appdev" ? `${measure}\n` : "",
            stderr: "",
            code: ChildProcessSpawner.ExitCode(measure.includes("error") ? 1 : 0),
            timedOut: false,
            stdoutTruncated: false,
            stderrTruncated: false,
            stdoutInvalidUtf8: false,
            stderrInvalidUtf8: false,
          }),
      }),
    );
    const checks = yield* make.pipe(
      Effect.provideService(ZeropsCli.ZeropsCli, cli),
      Effect.provideService(CrewShell, {
        repository: (host) =>
          Effect.succeed({
            host,
            mountPath: `/var/www/${host}`,
            remotePath: "/var/www",
            identity: { projectId: "p-1", serviceId: "svc-1" },
          }),
        onOneContainer: (_host, body) => body,
        run: (_host, script) =>
          Effect.sync(() => {
            scripts.push(script);
            return { code: 0, stdout: printed, stderr: "", timedOut: false };
          }),
      }),
    );
    const outcome = yield* checks.run({
      host: "appdev",
      lane: { crew: "main", handle: "sol" },
      kind: "check",
      command: "npm run build",
    });
    return { outcome, script: scripts.join("\n") };
  });

// witness: apps/server/src/zerops/crew/CrewChecks.ts | yield* zcp.nodeHeap(input.host); → yield* zcp.nodeHeap(input.lane.handle);
it.effect(
  "CM-CHECKHEAP: A check's Node heap follows the RAM its service may grow to by zcp's measure, not what Zerops grants the idle container, unless the project sets its own, and is Node's own where zcp does not say; a heap that ran out anyway, or a kernel kill for memory, says so whatever the exit; breaks: a build of 700 MB dies on a service with RAM for it, and its piece says a signal killed it",
  () =>
    Effect.gen(function* () {
      const marker = "crew-check-exit";
      const measure = '{"maxRamGb":2,"heapMb":1536}';
      const full = yield* checked(measure, `${marker} 134 40 1 1 0\nbuilding\n`);
      const own = yield* checked(measure, `${marker} 1 40 1 0 0\nbuilding\n`);
      const oom = yield* checked(measure, `${marker} 137 40 0 1 1\nbuilding\n`);
      const unread = yield* checked('{"error":"unread"}', `${marker} 0 40 0 0 0\nbuilding\n`);
      expect([
        full.script.includes("--max-old-space-size=1536"),
        full.script.includes("*max[-_]old[-_]space[-_]size*|*max[-_]heap[-_]size*) heap=0"),
        unread.script.includes("--max-old-space-size="),
        full.outcome,
        own.outcome,
        oom.outcome,
        unread.outcome._tag,
      ]).toEqual([
        true,
        true,
        false,
        { _tag: "out-of-heap", heap: { limitMb: 1536, serviceGb: 2 }, tail: "building\n" },
        { _tag: "out-of-heap", heap: null, tail: "building\n" },
        { _tag: "killed", signal: 9, oom: true, tail: "building\n" },
        "passed",
      ]);
    }),
);

// witness: apps/server/src/zerops/crew/CrewChecks.ts | outcome._tag === "passed" && files.length > 0 → outcome._tag === "passed" && files.length > 1
it.effect(
  "CM-CHECKREWROTE: A check that passes but rewrites a file Git tracks fails and names the file, one that writes none passes, and one that fails keeps its own output; breaks: a check that formats the code passes, its piece never lands, and nobody is told which file changed",
  () =>
    Effect.gen(function* () {
      const measure = '{"maxRamGb":2,"heapMb":1536}';
      const said = (exit: number, rewrote: ReadonlyArray<string>) =>
        checked(
          measure,
          [`crew-check-exit ${exit} 4 0 1 0 ${rewrote.length}`, ...rewrote, "built", ""].join("\n"),
        ).pipe(Effect.map(({ outcome }) => outcome));
      const wrote = yield* said(0, ["src/routes.gen.ts"]);
      expect([
        wrote._tag,
        "tail" in wrote && wrote.tail.startsWith("built\n"),
        "tail" in wrote && wrote.tail.includes("src/routes.gen.ts"),
        yield* said(0, []),
        yield* said(2, ["src/routes.gen.ts"]),
      ]).toEqual([
        "failed",
        true,
        true,
        { _tag: "passed", tail: "built\n" },
        { _tag: "failed", code: 2, tail: "built\n" },
      ]);
    }),
);
