import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { mateAction } from "../data/operations/mateActions.ts";
import { parseMateSetup } from "./mateSetupModel.ts";

const standup = (step: Record<string, string>) =>
  parseMateSetup({ version: 1, at: "", steps: [{ id: "standup", ...step }] });

// witness: packages/client-runtime/src/zerops/mateSetupModel.ts | if (Number.isFinite(since)) read["standupSince"] = since; → if (Number.isNaN(since)) read["standupSince"] = since;
it("ZV-STANDUPSINCE: A running stand-up keeps since when it runs, as its Mate says it, and one that waits has none; breaks: its bar starts from when the page opened, on every reload again", () => {
  expect(standup({ state: "running", at: "2026-12-22T01:00:00Z" })?.standupSince).toBe(
    Date.parse("2026-12-22T01:00:00Z"),
  );
  expect(standup({ state: "running", at: "" })).not.toHaveProperty("standupSince");
  expect(standup({ state: "waiting", at: "" })).not.toHaveProperty("standupSince");
});

// witness: packages/client-runtime/src/data/operations/mateActions.ts | fact.revision.sequence <= Number(intent.target.setupRevision) || → fact.revision.sequence < 0 ||
it("ZV-RETRYSETTLES: A Try again of the stand-up stays under way until its Mate's setup is read again after it, and ends as that read says; breaks: the setup that failed before the press ends the press, and it reads as stopped again while the Mate starts", () => {
  const intent = {
    kind: "mate-action" as const,
    environmentId: EnvironmentId.make("wren"),
    action: "standUpRetry" as const,
    target: { setupOwner: "https://wren.example", setupRevision: "7" },
  };
  const settled = (sequence: number, setup: ReturnType<typeof parseMateSetup>) =>
    mateAction.settledBy?.(
      {
        fact: () => ({
          kind: "known",
          value: { kind: "setup", setup },
          revision: { kind: "mate-link", sequence },
        }),
        stream: () => ({ fault: null }),
      } as never,
      intent,
      { acceptance: { kind: "accepted" } } as never,
    );
  const failed = standup({ state: "failed", reason: "send_failed" });
  expect(settled(7, failed)).toBeNull();
  expect(settled(8, standup({ state: "running", at: "" }))).toBeNull();
  expect(settled(8, failed)).toEqual({ kind: "failed", reason: "send_failed" });
  expect(settled(9, standup({ state: "done" }))).toEqual({ kind: "succeeded" });
});
