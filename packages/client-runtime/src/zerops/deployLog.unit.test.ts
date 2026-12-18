import { expect, it } from "vite-plus/test";

import { deployLogTarget } from "./hq/deployLog.ts";

// witness: packages/client-runtime/src/zerops/hq/deployLog.ts |   if (job.kind !== "deploy" || job.processId === null) return undefined; →   if (job.kind !== "deploy" || (job.processId === null && job.appVersionId === null)) return undefined;
it("ZV-LOG-PROCESS: A deploy has a log to open only where HQ recorded its Zerops process, never by its version alone; breaks: a build Zerops never started offers Open log, which says its pipeline left Zerops' recent history when it never existed", () => {
  const cases = [
    ["built", { id: "7", kind: "deploy", processId: "process-7", appVersionId: "version-7" }, true],
    ["not built", { id: "8", kind: "deploy", processId: null, appVersionId: "version-8" }, false],
    ["nothing asked", { id: "9", kind: "deploy", processId: null, appVersionId: null }, false],
    ["a creation", { id: "10", kind: "delta", processId: "process-10", appVersionId: null }, false],
  ] as const;
  for (const [name, job, opens] of cases)
    expect([name, deployLogTarget(job) !== undefined]).toEqual([name, opens]);
});
