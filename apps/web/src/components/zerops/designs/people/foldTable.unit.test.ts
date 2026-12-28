import { expect, it } from "vite-plus/test";

import type { OpStep } from "@t3tools/shared/design/ops";

import { stampKey, stepsToFold } from "../ownSteps";

const F = "home.html";
const ANA = "juno.a";
const BEN = "mira.b";
const TEXT = `s:${ANA}:1:0`;

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     if (between) continue; →     void between;
it("PPL-PAIRBETWEEN: Her words and her undo of them, both unsent, with a colleague's words heard between them on the same words, are folded with his, not dropped as a pair; breaks: his words stand on hers, which every Mate takes back under his", () => {
  const step = (seat: string, clock: number, op: OpStep["ops"][number]): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [op],
  });
  const hers = step(ANA, 3, { op: "runs", id: TEXT, from: ["Text"], to: ["Open at six"] });
  const his = step(BEN, 4, {
    op: "runs",
    id: TEXT,
    from: ["Open at six"],
    to: ["Now Open at six"],
  });
  const back = step(ANA, 5, { op: "undo", of: { seat: ANA, clock: 3 } });
  expect(stepsToFold(F, [hers, his, back], new Map()).map(stampKey)).toEqual(
    [hers, his, back].map(stampKey),
  );
});
