import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { classifyExit, make } from "./CrewChecks.ts";
import { ZeropsServiceMemory, maximumGbOf } from "../ZeropsServiceMemory.ts";
import { CrewShell } from "./CrewShell.ts";

const TAIL = " RUN  v3.2.4 /var/www/.crew/main-sol\n ✓ src/app.test.ts (12 tests) 840ms\n";

// witness: apps/server/src/zerops/crew/CrewChecks.ts | ? elapsed > limit → ? elapsed < limit
it("CM-KILLATTIMEOUT: A check `timeout` had to KILL after its TERM (exit 137, past the limit) is a timeout, and a signal before the limit is a kill, both with the output they printed; breaks: a check that ran out its ten minutes reads as killed, which everyone takes for the host running out of memory", () => {
  expect([classifyExit(137, TAIL, 605, 600), classifyExit(137, TAIL, 240, 600)]).toEqual([
    { _tag: "timed-out", tail: TAIL },
    { _tag: "killed", signal: 9, tail: TAIL },
  ]);
});

/** A check on a service of `serviceGb`, whose copy answers `printed`: its outcome and the script it ran. */
const checked = (serviceGb: number | null, printed: string) =>
  Effect.gen(function* () {
    const scripts: Array<string> = [];
    const checks = yield* make.pipe(
      Effect.provideService(ZeropsServiceMemory, {
        maximumGb: (serviceId) => Effect.succeed(serviceId === "svc-1" ? serviceGb : null),
      }),
      Effect.provideService(CrewShell, {
        repository: (host) =>
          Effect.succeed({
            host,
            mountPath: `/var/www/${host}`,
            remotePath: "/var/www",
            identity: { projectId: "p-1", serviceId: "svc-1" },
          }),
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

// witness: apps/server/src/zerops/crew/CrewChecks.ts | const HEAP_SHARE = 0.75; → const HEAP_SHARE = 0.1;
it.effect(
  "CM-CHECKHEAP: A check's Node heap follows the RAM its service may grow to, not what Zerops grants the idle container, unless the project sets its own; a heap that ran out anyway, or a kernel kill for memory, says so whatever the exit; breaks: a build of 700 MB dies on a service with RAM for it, and its piece says a signal killed it",
  () =>
    Effect.gen(function* () {
      const marker = "crew-check-exit";
      const full = yield* checked(2, `${marker} 134 40 1 1 0\nbuilding\n`);
      const own = yield* checked(2, `${marker} 1 40 1 0 0\nbuilding\n`);
      const oom = yield* checked(2, `${marker} 137 40 0 1 1\nbuilding\n`);
      const unread = yield* checked(null, `${marker} 0 40 0 0 0\nbuilding\n`);
      expect([
        full.script.includes("--max-old-space-size=1536"),
        full.script.includes("*max-old-space-size*|*max_old_space_size*) heap=0"),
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

// witness: apps/server/src/zerops/ZeropsServiceMemory.ts | "maxResource" → "minResource"
it("CM-SERVICERAM: A service's RAM maximum is its effective autoscaling's, and an answer without one is unread, never zero; breaks: a check gets the heap of the service's smallest size, or none at all", () => {
  const vertical = { minResource: { memoryGBytes: 0.25 }, maxResource: { memoryGBytes: 6 } };
  expect([
    maximumGbOf({ currentAutoscaling: { verticalAutoscaling: vertical } }),
    maximumGbOf({ currentAutoscaling: null }),
  ]).toEqual([6, null]);
});
