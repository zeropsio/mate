// @effect-diagnostics nodeBuiltinImport:off -- Vitest worker environment.
import * as NodeFS from "node:fs";
import { builtinEnvironments, type Environment } from "vite-plus/test/runtime";

const node = builtinEnvironments.node;

export default {
  ...node,
  async setup(global, options) {
    const report = process.env.MATE_T1_CPU_REPORT;
    if (!report) throw new Error("T1 worker has no CPU report path");
    const started = process.cpuUsage();
    const environment = await node.setup(global, options);
    return {
      async teardown(global) {
        await environment.teardown(global);
        const { user, system } = process.cpuUsage(started);
        NodeFS.appendFileSync(report, `${user} ${system}\n`);
      },
    };
  },
} satisfies Environment;
