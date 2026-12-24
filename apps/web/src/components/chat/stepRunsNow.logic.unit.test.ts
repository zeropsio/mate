import { expect, it } from "vite-plus/test";
import type { RunningLine } from "@t3tools/client-runtime/zerops/activity/runningNow";

import {
  operationWaitsOnPlatform,
  setupSaysRuns,
  stepRunsNow,
  waitsOnPlatform,
} from "./stepRunsNow.logic";

const line = (over: Partial<RunningLine>): RunningLine =>
  ({
    id: "p1",
    service: "docs",
    words: "Building main",
    doing: "is building main",
    waiting: false,
    since: "2026-12-20T14:50:05.348Z",
    kind: "build",
    rank: 2,
    ...over,
  }) as RunningLine;

const STARTED = "2026-12-20T14:50:01.000Z";

// witness: apps/web/src/components/chat/stepRunsNow.logic.ts |   const mine = lines.filter((line) => Date.parse(line.since) >= began - SKEW_MS); →   const mine = lines;
it("CS-STEPRUNS: A running Zerops step says the processes its call started, begun at most 5 s before it, a build before an address that only waits behind it, and a service's waiting line only where nothing of it moves; breaks: an import builds for minutes under its title and a clock alone, or the step names work that ran before it", () => {
  const build = line({});
  const address = line({ id: "p2", words: "Waiting", waiting: true, kind: "other", rank: 0 });
  const earlier = line({ id: "p0", since: "2026-12-20T14:40:00.000Z" });
  const skewed = line({ id: "p3", service: "api", since: "2026-12-20T14:49:58.000Z" });
  expect(stepRunsNow([earlier, build, address], STARTED)).toEqual([build]);
  expect(stepRunsNow([address], STARTED)).toEqual([address]);
  expect(stepRunsNow([skewed], STARTED)).toEqual([skewed]);
});

// witness: apps/web/src/components/chat/stepRunsNow.logic.ts | const OPERATION_WAITS = new Set(["bootstrap", "import", "subdomain", "scale", "manage"]); → const OPERATION_WAITS = new Set(["import", "subdomain", "scale", "manage"]);
it("CS-STEPWAITS: The calls that wait on a Zerops process say what it runs, by Claude's name or the bare one, and a deploy's and a stand-up's line keep what they read themselves; breaks: a read call gains a line, or a deploy says its build twice", () => {
  expect(waitsOnPlatform("zerops_import")).toBe(true);
  expect(waitsOnPlatform("mcp__zerops__zerops_deploy")).toBe(true);
  expect(waitsOnPlatform("zerops_discover")).toBe(false);
  expect(waitsOnPlatform(undefined)).toBe(false);
  expect(operationWaitsOnPlatform("import")).toBe(true);
  expect(operationWaitsOnPlatform("bootstrap")).toBe(true);
  expect(operationWaitsOnPlatform("deploy")).toBe(false);
  expect(operationWaitsOnPlatform("standup")).toBe(false);
});

// witness: apps/web/src/components/chat/stepRunsNow.logic.ts | operations[0]?.kind === "bootstrap" → operations[0]?.kind === "import"
it("CS-SETUPRUNS: A set-up's row in the tray says what the platform runs for it, unless another operation's row beside it does; breaks: a new Mate's services build for minutes under \"Plan and create the services\" and a clock alone, or one build stands there twice", () => {
  expect(setupSaysRuns([{ kind: "bootstrap" }])).toBe(true);
  expect(setupSaysRuns([{ kind: "bootstrap" }, { kind: "deploy" }])).toBe(false);
  expect(setupSaysRuns([{ kind: "deploy" }])).toBe(false);
});
