import type { GroupFlowStop } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { productionChip } from "./SidebarProductionChip.logic.ts";

const version = {
  name: "v0.1.1",
  commit: "1858aec",
  sha: "1858aec",
  taggedBy: undefined,
  label: "v0.1.1",
};

const stop = {
  id: "prod",
  name: "production",
  state: "failed",
  version,
  served: version,
  source: "release",
  addresses: [],
} satisfies GroupFlowStop;

const chipState = (releaseFailed: boolean) => {
  const view = productionChip({
    production: { kind: "deploy-failed", stop, line: "v0.1.1", candidate: undefined },
    building: undefined,
    waiting: 0,
    waitingAtLeast: false,
    untold: [],
    serving: { kind: "serving" },
    releases: { kind: "answered", failure: undefined },
    releaseFailed,
  });
  return view.kind === "chip" ? view.chip.state : view.kind;
};

// witness: apps/web/src/components/zerops/SidebarProductionChip.logic.ts | if (input.releaseFailed) return chipOf("prod", "failed", → if (input.releaseFailed || production.kind === "deploy-failed") return chipOf("prod", "failed",
it("MN544: Production's chip says failed only where HQ says its last release ended without landing, as Overview reads it; breaks: a production whose last release landed wears an amber failed chip in the menu because a platform deploy on it failed, while Overview says nothing failed", () => {
  expect([chipState(false), chipState(true)]).toEqual(["ok", "failed"]);
});
