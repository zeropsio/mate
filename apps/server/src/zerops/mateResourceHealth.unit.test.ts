// @effect-diagnostics nodeBuiltinImport:off -- Temporary files stand in for the kernel counters.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "@effect/vitest";
import { MateResourceHealth } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import recordedHealth from "./mateResourceHealth.fixture.json" with { type: "json" };
import {
  readResourceHealth,
  resourceHealthReport,
  unavailableKernelEvent,
} from "./mateResourceHealth.ts";

// witness: apps/server/src/zerops/mateResourceHealth.ts | "memory.events.local" → "memory.events"
it("RH1: An OOM kill raises the critical memory warning only when the container reaches its own limit", async () => {
  const root = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "mate-resource-health-"));
  const quiet = "some avg10=0.00 avg60=0.00 avg300=0.00 total=0\n";
  const noOom = "high 4318\nmax 0\noom 0\noom_kill 0\n";
  try {
    await Promise.all(
      Object.entries({
        "memory.current": "940000000\n",
        "memory.high": "48900000000\n",
        "memory.max": "51100000000\n",
        "memory.events": noOom,
        "memory.events.local": noOom,
        "memory.pressure": quiet,
        "memory.swap.current": "0\n",
        "memory.swap.max": "536870912\n",
        "pids.current": "30\n",
        "pids.max": "8192\n",
        "io.pressure": quiet,
      }).map(([file, value]) => NodeFSP.writeFile(NodePath.join(root, file), value)),
    );
    const baseline = await readResourceHealth([root], root, undefined, 0);

    await NodeFSP.writeFile(
      NodePath.join(root, "memory.events"),
      "high 4318\nmax 80996\noom 185\noom_kill 504\n",
    );
    const childLimit = await readResourceHealth([root], root, baseline, 1_000);
    expect(resourceHealthReport(childLimit, new Set())).toMatchObject({
      status: "ok",
      resources: [],
      memory: { oomKilledAt: null },
    });

    await Promise.all([
      NodeFSP.writeFile(
        NodePath.join(root, "memory.events"),
        "high 4318\nmax 80997\noom 186\noom_kill 505\n",
      ),
      NodeFSP.writeFile(
        NodePath.join(root, "memory.events.local"),
        "high 4318\nmax 1\noom 1\noom_kill 1\n",
      ),
    ]);
    const containerLimit = await readResourceHealth([root], root, childLimit, 2_000);
    expect(resourceHealthReport(containerLimit, new Set())).toMatchObject({
      status: "strained",
      severity: "critical",
      resources: ["memory"],
      memory: { oomKilledAt: 2_000 },
    });

    await Promise.all([
      NodeFSP.writeFile(
        NodePath.join(root, "memory.events"),
        "high 4318\nmax 80998\noom 187\noom_kill 506\n",
      ),
      NodeFSP.writeFile(
        NodePath.join(root, "memory.events.local"),
        "high 4318\nmax 2\noom 2\noom_kill 1\n",
      ),
    ]);
    const containerLimitWithChildVictim = await readResourceHealth(
      [root],
      root,
      containerLimit,
      3_000,
    );
    expect(resourceHealthReport(containerLimitWithChildVictim, new Set())).toMatchObject({
      status: "strained",
      severity: "critical",
      resources: ["memory"],
      memory: { oomKilledAt: 3_000 },
    });
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});

async function withCgroup(
  files: Readonly<Record<string, string>>,
  check: (directory: string) => Promise<void>,
) {
  const directory = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "mate-resource-health-"));
  try {
    await Promise.all(
      Object.entries(files).map(([file, value]) =>
        NodeFSP.writeFile(NodePath.join(directory, file), value),
      ),
    );
    await check(directory);
  } finally {
    await NodeFSP.rm(directory, { recursive: true, force: true });
  }
}

// witness: apps/server/src/zerops/mateResourceHealth.ts | measured ? "ok" : "unknown" → measured && unavailableEvents.size === 0 ? "ok" : "unknown"
it("RH+2: Missing watches and triggers are reported alongside the verdict from sampled resources", async () => {
  await withCgroup(recordedHealth.cgroup, async (directory) => {
    const sample = await readResourceHealth([directory], directory, undefined, 0);
    const unavailable = new Set(
      recordedHealth.helper.stderr
        .map(unavailableKernelEvent)
        .filter((event) => event !== undefined),
    );
    const decode = Schema.decodeUnknownSync(MateResourceHealth);
    const report = decode(resourceHealthReport(sample, unavailable));
    expect(report).toMatchObject({
      status: "ok",
      resources: [],
      unavailable: ["psi-trigger:io.pressure", "psi-trigger:memory.pressure"],
    });
    expect(resourceHealthReport(sample, new Set([...unavailable, "kernel-events"]))).toMatchObject({
      status: "ok",
      unavailable: ["kernel-events", "psi-trigger:io.pressure", "psi-trigger:memory.pressure"],
    });

    await NodeFSP.writeFile(
      NodePath.join(directory, "io.pressure"),
      "some avg10=65.00 avg60=65.00 avg300=65.00 total=745657\n",
    );
    const sustained = await readResourceHealth([directory], directory, sample, 2_000);
    const watch = unavailableKernelEvent("watch unavailable: memory.high: Permission denied");
    expect(
      resourceHealthReport(sustained, new Set(watch === undefined ? [] : [watch])),
    ).toMatchObject({
      status: "strained",
      resources: ["io"],
      unavailable: ["watch:memory.high"],
    });
  });
});

// witness: apps/server/src/zerops/mateResourceHealth.ts | evidence.disk].every( → evidence.disk].some(
it("RH+3: A resource with no reading leaves a quiet sample unknown and names what is missing", async () => {
  const { "memory.current": _, ...withoutMemory } = recordedHealth.cgroup;
  await withCgroup(withoutMemory, async (directory) => {
    const sample = await readResourceHealth([directory], directory, undefined, 0);
    expect(resourceHealthReport(sample, new Set())).toMatchObject({
      status: "unknown",
      memory: null,
      resources: [],
      unavailable: ["memory.current"],
    });
  });
});
