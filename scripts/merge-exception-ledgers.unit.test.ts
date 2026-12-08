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
    expires: "never",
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

// witness: scripts/merge-exception-ledgers.ts | const count = (ours.get(name) ?? 0) + (theirs.get(name) ?? 0) - was; → const count = ours.get(name) ?? 0;
it("GA+5: A rebase adds both branches' changes to a raw name's count and drops a name both bring to zero; breaks: a rebase keeps one side's count and banks the other side's lowered uses", () => {
  const result = mergeExceptionLedgers(
    JSON.stringify({ hqAtom: 3, wireType: 5 }, null, 2),
    JSON.stringify({ hqAtom: 2, wireType: 6 }, null, 2),
    JSON.stringify({ hqAtom: 1, wireType: 3 }, null, 2),
  );
  expect("merged" in result && JSON.parse(result.merged)).toEqual({ wireType: 4 });
});
