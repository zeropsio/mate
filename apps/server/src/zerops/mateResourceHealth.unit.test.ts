// @effect-diagnostics nodeBuiltinImport:off -- Temporary files stand in for the kernel counters.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { expect, it } from "@effect/vitest";
import { readResourceHealth } from "./mateResourceHealth.ts";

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
    expect(childLimit.evidence).toMatchObject({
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
    expect(containerLimit.evidence).toMatchObject({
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
    expect(containerLimitWithChildVictim.evidence).toMatchObject({
      status: "strained",
      severity: "critical",
      resources: ["memory"],
      memory: { oomKilledAt: 3_000 },
    });
  } finally {
    await NodeFSP.rm(root, { recursive: true, force: true });
  }
});
