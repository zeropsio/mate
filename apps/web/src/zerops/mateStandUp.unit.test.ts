import {
  ConversationId,
  standUpVerdictWakeKey,
  wakeId,
  type StandUpVerdict,
} from "@t3tools/contracts";
import { standUpHandedOver } from "@t3tools/client-runtime/data";
import { engineRun } from "@t3tools/client-runtime/data/fixtures";
import { expect, it } from "vite-plus/test";

import { mateSetupHandOver } from "./mateStandUp";

const verdict: StandUpVerdict = {
  headline: "failed",
  rows: [
    {
      hostname: "webstage",
      kind: "stage",
      commit: "",
      state: "failed",
      appVersionId: "",
      processId: "p-1",
      cause: "the build ran out of memory",
      next: "",
    },
  ],
};
const main = ConversationId.make("main");
const handed = (ordinal: number, attempt: number, of = verdict) =>
  engineRun(main, ordinal, {
    principal: { kind: "standup", startedBy: "wren-owner" },
    trigger: {
      kind: "wake",
      cause: "standup",
      wakeId: wakeId(main, "standup", standUpVerdictWakeKey("2026-12-22T01:00:00Z", of, attempt)),
    },
  });

// witness: apps/web/src/zerops/mateStandUp.ts | if (record?.kind === "went") return record; → if (record?.kind === "failed") return record;
it("CDS-HANDEDOVER: A setup's failure handed to the agent reads as handed over from its run, with the setup still failed and nothing pressed in this tab, and is offered again with the reason once that run ended before its first step; breaks: a second tab or a reload offers what the agent already works on, or the tab that pressed never hears it did not start", () => {
  const went = handed(3, 1);
  const refused = {
    ...handed(4, 2),
    end: { kind: "failed" as const, reason: "no agent is signed in", next: null },
    summary: { ...went.summary, items: 0 },
  };
  const other = handed(5, 1, { ...verdict, rows: [] });
  const failed = {
    kind: "failed",
    words: "The agent's turn ended before it started: no agent is signed in",
  };
  const now = standUpHandedOver([went, other], verdict);
  const again = standUpHandedOver([refused, went], verdict);
  expect(standUpHandedOver([other], verdict)).toBeNull();
  expect(mateSetupHandOver(now, undefined)).toEqual({ kind: "went" });
  expect(mateSetupHandOver(now, { kind: "unreachable" })).toEqual({ kind: "went" });
  expect(mateSetupHandOver(again, { kind: "went" })).toEqual(failed);
  expect(mateSetupHandOver(again, { kind: "sending" })).toEqual({ kind: "sending" });
  expect(mateSetupHandOver(null, { kind: "refused" })).toEqual({ kind: "refused" });
});
