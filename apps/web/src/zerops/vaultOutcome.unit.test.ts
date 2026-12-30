import type { VaultView } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { givenMeanwhile, valueWriteOf } from "./releaseSheet.logic";
import { releaseValueRefused, vaultOutcome } from "./useReleaseSheet";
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

// witness: apps/web/src/zerops/useReleaseSheet.ts | if (now.kind === "stands" && now.given) → if (now.kind === "stands" && !now.given)
it("CDS-VAULTDUPLICATE: After a duplicate add, the release sheet reports a value given meanwhile only when the refreshed vault shows it", async () => {
  for (const [scope, code, family] of [
    ["shared", "projectEnvDuplicateKey", "projectVariables"],
    ["s1", "userDataDuplicateKey", "serviceVariable"],
  ] as const) {
    const gap = {
      id: "x",
      key: "K",
      scope,
      holder: scope === "shared" ? null : "api",
      readers: ["api"],
    };
    const view = (row?: object) =>
      ({
        scopes: [{ id: scope, values: row ? [{ id: "r", key: "k", createdAt: "t", ...row }] : [] }],
      }) as unknown as VaultView;
    const failed = { kind: "failed", words: "Refused" };
    const given = { kind: "given", words: givenMeanwhile(gap.key) };
    const filled = view({ sensitive: true, value: null });
    for (const [reason, value, fresh, expected] of [
      [code, "mine", filled, given],
      [code, "", filled, { kind: "saved" }],
      [code, "mine", view({ sensitive: false, value: "" }), failed],
      [code, "mine", view(), failed],
      [code, "mine", null, failed],
      ["invalid", "mine", filled, failed],
    ] as const) {
      const write = valueWriteOf(view(), gap, value, true);
      if (write.kind !== "add") throw new Error("Expected an add");
      const reads: string[] = [];
      const result = await releaseValueRefused(
        gap,
        write,
        { ok: false, code: reason, message: failed.words },
        async (requested) => {
          reads.push(requested);
          return fresh;
        },
      );
      expect([reads, result]).toEqual([reason === code ? [family] : [], expected]);
    }
  }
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
