import { expect, it } from "vite-plus/test";
import { mergeExceptionLedgers } from "./merge-exception-ledgers.ts";

// witness: scripts/merge-exception-ledgers.ts | const count = currentChanged ? currentCount : incomingCount; → const count = currentCount;
it("GA32: A rebase keeps both branches' edits to different exception rows and retains repeated findings", () => {
  const entry = {
    path: "apps/web/src/features/sample.ts",
    kind: "verdict",
    fingerprint: "x",
    owner: "Sample",
    reason: "Reviewed",
    expires: "owner-map",
  };
  const x = { ...entry, reason: "First use" };
  const y = { ...entry, reason: "Second use" };
  const repeated = { ...entry, fingerprint: "retained" };
  const z = { ...entry, fingerprint: "z" };
  const result = mergeExceptionLedgers(
    JSON.stringify([repeated, repeated, x, y], null, 2),
    JSON.stringify([repeated, repeated, x, z]),
    JSON.stringify([repeated, repeated, y]),
  );
  expect("merged" in result && JSON.parse(result.merged)).toEqual([repeated, repeated, z]);
});
