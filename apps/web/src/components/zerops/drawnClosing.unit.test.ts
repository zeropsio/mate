import type { ZeropsOperation } from "@t3tools/client-runtime/zerops/model";
import { expect, it } from "vite-plus/test";

import { drawnClosing } from "./operation/drawnClosing";

const settled = (overrides: Partial<ZeropsOperation>): ZeropsOperation => ({
  key: "op",
  kind: "scale",
  phase: "done",
  anchorAt: "2026-12-09T10:00:00.000Z",
  settledAt: "2026-12-09T10:00:30.000Z",
  anchorActivityId: "op",
  turnId: "turn-1",
  subject: "appdev",
  kicker: "Scale · appdev",
  voice: "Scaling appdev.",
  voiceSource: "mate",
  statusWord: "Scaled",
  steps: [],
  links: [],
  callIds: ["op"],
  target: { hostname: "appdev" },
  hasResult: true,
  ...overrides,
});

// witness: apps/web/src/components/zerops/operation/drawnClosing.ts | return reason !== undefined && said(reason.split("\n")[0] ?? "") === words ? undefined : closing; → return closing;
it("MN556: An operation's card says under its body only what its head and its body do not: no closing that is its state's word alone or the reason its explanation already draws; breaks: a failed card reads its reason twice, once under its steps and again as its closing", () => {
  const reason = "The project's disk quota is used up.";
  expect(
    drawnClosing(
      settled({
        kind: "import",
        phase: "failed",
        statusWord: "Import failed",
        closing: reason,
        explanation: { reason },
      }),
    ),
  ).toBeUndefined();
  expect(
    drawnClosing(settled({ kind: "subdomain", statusWord: "Enabled", closing: "Enabled." })),
  ).toBeUndefined();
  expect(
    drawnClosing(
      settled({
        kind: "deploy",
        phase: "failed",
        statusWord: "Cancelled",
        closing: "The deploy was cancelled.",
      }),
    ),
  ).toBeUndefined();
  expect(drawnClosing(settled({ closing: "appdev now runs 2 containers." }))).toBe(
    "appdev now runs 2 containers.",
  );
});
