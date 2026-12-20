import { expect, it } from "vite-plus/test";

import { record, servicesRead } from "./flow/__fixtures__/services.ts";
import { deploymentReadFailed, stopServices } from "./flow/deployment.ts";
import type { StopWork } from "./flow/stopWork.ts";

const work = (source: StopWork["source"]): StopWork => ({
  source,
  complete: true,
  builds: [],
  names: {},
  lastBuilds: {},
  active: {},
});

const running = record("api", "api", {
  id: "v1",
  status: "ACTIVE",
  source: "GIT",
  activatedAt: "2026-12-20T10:00:00Z",
  name: "v0.1.1",
  branch: null,
  commit: null,
  tag: null,
  repository: null,
});

// witness: packages/client-runtime/src/zerops/flow/deployment.ts | const CATCHING_UP: SourceState = { kind: "establishing", sinceMs: 0 }; → const CATCHING_UP: SourceState = { kind: "failed", failure: { kind: "transport", detail: "catching up" }, attempts: 1, retryAtMs: null };
it("ZV-CATCHING-UP: A stop whose streams catch up holds what it read as current, never a failed read; breaks: every row of the project page reads Not up to date. Zerops didn't answer. while a Stage is being created", () => {
  for (const [services, source] of [
    [servicesRead([running]), { kind: "catching-up" }],
    [servicesRead([running], { live: false, reconnecting: true }), { kind: "observing" }],
  ] as const) {
    const read = stopServices(
      { services, work: work(source), versions: new Map(), stated: new Map(), detail: false },
      0,
    );
    expect(read.state).toBe("known");
    if (read.state !== "known") continue;
    for (const { deployment } of read.value) expect(deploymentReadFailed(deployment)).toBe(false);
  }
});
