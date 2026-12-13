import { expect, it } from "vite-plus/test";
import { MINIMUM_MATE_SERVER_VERSION } from "../../zerops/serverCompatibility.ts";
import { upgradeRecoveryFromEvidence } from "./mateUpgradeRecovery.ts";
const accepted = { stage: "accepted", operationId: "restart" } as const;
// witness: packages/client-runtime/src/data/projections/mateUpgradeRecovery.ts | returned && verdict.level === "ready" → verdict.level === "ready"
it("PJ61: An old ready descriptor cannot complete a restart whose return is not proved", () => {
  expect(
    upgradeRecoveryFromEvidence({
      progress: accepted,
      verdict: { level: "ready" },
      serverVersion: MINIMUM_MATE_SERVER_VERSION,
      returned: false,
    }),
  ).toEqual({ state: "waiting" });
});

// witness: packages/client-runtime/src/data/projections/mateUpgradeRecovery.ts | ? (afterLoaderBoot(update) ?? { → ? (undefined ?? {
it("PJ-LOADERBOOT: Under the release loader an old Mate back from the upgrade restart keeps the person waiting while the loader has a version to install, says a hold or why the new version waits, and fails as before only when nothing is coming; breaks: every loader Mate fails the restart, since the loader always starts the old committed version first", () => {
  const old = "0.0.1";
  const back = (update: Parameters<typeof upgradeRecoveryFromEvidence>[0]["update"]) =>
    upgradeRecoveryFromEvidence({
      progress: accepted,
      verdict: { level: "ready" },
      serverVersion: old,
      returned: true,
      update,
    });
  const line = (
    loader: Partial<NonNullable<NonNullable<Parameters<typeof back>[0]>["loader"]>>,
    available = true,
  ) => ({
    installed: old,
    latest: available ? MINIMUM_MATE_SERVER_VERSION : old,
    available,
    checkedAt: "2026-12-13T09:00:00Z",
    loader: {
      phase: "idle" as const,
      policy: "auto" as const,
      enabled: true,
      waiting: {},
      requests: [],
      ...loader,
    },
  });
  expect(back(line({}))).toEqual({ state: "waiting" });
  expect(back(line({ phase: "exiting" }, false))).toEqual({ state: "waiting" });
  expect(back(line({ policy: "hold" }))).toMatchObject({ state: "failed" });
  expect(back(line({ waiting: { mate: "no space left" } }))).toEqual({
    state: "unresolved",
    reason: "The compatible Mate version waits: no space left.",
  });
  expect(back(line({}, false))).toMatchObject({ state: "failed" });
  expect(back(undefined)).toMatchObject({ state: "failed" });
});
