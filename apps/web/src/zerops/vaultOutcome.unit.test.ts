import { expect, it } from "vite-plus/test";

import { vaultOutcome } from "./useReleaseSheet";
import { readWhetherItStands } from "./vaultRun";

type End = Parameters<typeof vaultOutcome>[0];

// witness: apps/web/src/zerops/useReleaseSheet.ts | return { ...refused(reason ?? "Zerops did not say how it ended."), unsure: true }; → return refused(reason ?? "Zerops did not say how it ended.");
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

// witness: apps/web/src/zerops/useReleaseSheet.ts | case "unobserved": → case "unobserved": return { ok: true };
it("CDS-VAULTUNOBSERVED: If the link stops observing a Vault save or restart, its outcome stays unknown", () => {
  expect(vaultOutcome({ stage: "unobserved" })).toMatchObject({ ok: false, unsure: true });
});

// witness: apps/web/src/zerops/vaultRun.ts | vaultOutcome(operations.readProgress(requestId)) ?? outcome → vaultOutcome(operations.readProgress(requestId)) ?? { ok: true }
it("CDS-VAULTREADBACK: If the link loses sight of a write, the Vault checks again when the first read still shows it pending", async () => {
  const lost = vaultOutcome({ stage: "unobserved" });
  if (lost === null) throw new Error("The wait did not end.");
  let reads = 0;
  const outcome = await readWhetherItStands(
    {
      askAgain: async () => {},
      readProgress: () =>
        reads < 2
          ? { stage: "accepted", operationId: "op" }
          : { stage: "done", operationId: "op", outcome: "succeeded" },
    },
    "r",
    lost,
    async () => {
      reads++;
    },
    async () => {},
  );
  expect([reads, outcome.ok]).toEqual([2, true]);
});
