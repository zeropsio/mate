import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { workRowLine } from "./work.logic";

const row: AppWorkRow = {
  key: "c:web:1",
  task: null,
  change: { repo: "web", number: 1 },
  title: "Add help",
  state: "making",
  ask: null,
  mine: false,
  holder: { kind: "mate", id: "mate" },
  holderName: "Robin",
  holderOwner: "Alex",
  busy: [],
  failed: [],
  stands: null,
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | let owner = holder === null ? undefined : holderName; → let owner = holderName;
it("WK+4: A Work row without a holder does not attribute it to a Mate", () => {
  expect(workRowLine({ ...row, holder: null }).owner).toBeUndefined();
  expect(workRowLine(row).owner).toBe("Alex’s Robin");
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | words: workWords({ state, ask: ask?.kind }).row, → words: workWords({ state, ask: ask?.kind }).bar,
it("WK+5: A row omits the state already named by its head", () => {
  for (const state of ["making", "merged", "live"])
    expect(workRowLine({ ...row, state }).words).toBeUndefined();
  expect(workRowLine({ ...row, ask: { kind: "accept", since: "" } }).words).toBe("ready");
});
