import { hqOperationOf } from "@t3tools/client-runtime/data";
import type { HqOperation } from "@t3tools/client-runtime/zerops/hq";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { ZeropsEnvironmentCreation } from "./ZeropsEnvironmentCreation";

const STARTED = "2026-12-27T10:00:00.000Z";

// witness: apps/web/src/components/zerops/ZeropsEnvironmentCreation.tsx | ? { state: "waiting" } → ? undefined
it("MN-SETUP-WAIT: A setup that waits for its maker says it stopped, with no clock and no estimate; breaks: the card says it takes longer than usual while nothing runs", () => {
  const card = (more: Partial<HqOperation>) => {
    const standing = hqOperationOf(
      {
        id: "op-1",
        kind: "environment",
        phase: "key_requested",
        at: STARTED,
        acceptedAt: STARTED,
        ...more,
      },
      "environment",
    );
    if (standing.kind === "none") throw new Error("HQ shows no setup");
    const html = renderToStaticMarkup(
      createElement(ZeropsEnvironmentCreation, {
        name: "Shop - stage",
        kind: "environment",
        standing,
        phase: "key_requested",
        startedAtMs: Date.parse(STARTED),
        nowMs: Date.parse(STARTED) + 180_000,
        onDismiss: () => undefined,
      }),
    );
    return {
      stopped: html.includes("Setting up Shop - stage stopped"),
      late: html.includes("Taking longer than usual"),
      clock: html.includes("3:00"),
    };
  };
  const failure = { step: "deploy_key", code: "token_expired", at: STARTED, origin: "zerops" };

  expect({ going: card({}), waiting: card({ failure, continueBy: "u-1" }) }).toEqual({
    going: { stopped: false, late: true, clock: true },
    waiting: { stopped: true, late: false, clock: false },
  });
});
