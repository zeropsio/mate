import { expect, it } from "vite-plus/test";
import {
  loadCompletedPhases,
  reconcileExceptions,
  type ExceptionEntry,
} from "@t3tools/oxlint-plugin-t3code/exceptions";

// witness: oxlint-plugin-t3code/migrations.ts |     .filter(([, migration]) => migration.by <= today) →     .filter(([, migration]) => migration.by < today)
it("GA-MIGRATION-ENDS: A ledger row is reported as ended from its ledger's migration day on, whatever finer end it names, and holds the day before; a row that names no end, or a ledger with no migration, is reported at once; breaks: a migration's day passes and its rows stay for good", () => {
  const finding = { path: "apps/web/src/Gate.tsx", kind: "kit-module", fingerprint: "Gate" };
  const row = { ...finding, owner: "kit", reason: "No look.", expires: "kit-module-shown" };
  const finer = { ...row, expires: "surface:gate" };
  const expired = (ruleName: string, entry: ExceptionEntry, today: string) =>
    reconcileExceptions({
      ruleName,
      entries: [entry],
      findings: [finding],
      completedPhases: loadCompletedPhases("/nonexistent", today),
      scope: "ast",
    }).expired.length;
  expect(expired("kit-module-shown", row, "2027-01-30")).toBe(0);
  expect(expired("kit-module-shown", finer, "2027-01-30")).toBe(0);
  expect(expired("kit-module-shown", row, "2027-01-31")).toBe(1);
  expect(expired("kit-module-shown", finer, "2027-01-31")).toBe(1);
  expect(expired("kit-module-shown", { ...row, expires: "never" }, "2027-01-30")).toBe(1);
  expect(expired("no-such-ledger", finer, "2027-01-30")).toBe(1);
});
