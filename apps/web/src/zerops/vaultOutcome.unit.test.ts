import { expect, it } from "vite-plus/test";

import { vaultOutcome } from "./useReleaseSheet";

type End = Parameters<typeof vaultOutcome>[0];

// witness: apps/web/src/zerops/useReleaseSheet.ts | return { ...refused(end.reason ?? "Zerops did not say how it ended."), unsure: true }; → return refused(end.reason ?? "Zerops did not say how it ended.");
it("CDS-VAULTUNSURE: A value whose write got no answer is told apart from one Zerops refused; breaks: a lost answer takes the approval back at HQ while the value stands in the vault", () => {
  const unsure = (end: unknown) => {
    const outcome = vaultOutcome(end as End);
    return outcome !== null && !outcome.ok && outcome.unsure === true;
  };
  expect([
    unsure({ stage: "uncertain", next: "look-again" }),
    unsure({ stage: "unresolved" }),
    unsure({ stage: "refused", reason: "No." }),
    unsure({ stage: "unsent" }),
    unsure({ stage: "done", outcome: "failed" }),
  ]).toEqual([true, true, false, false, false]);
});
