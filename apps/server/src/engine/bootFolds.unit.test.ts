import { expect, it } from "vite-plus/test";
import { ConversationId } from "@t3tools/contracts";

import { bootFolds, SLOW_READS_LISTED, type FoldRead } from "./bootFolds.ts";

const read = (name: string, from: number, head: number, ms: number): FoldRead => ({
  fold: { owner: ConversationId.make(name), from, head },
  ms,
});

// witness: apps/server/src/engine/bootFolds.ts | .filter((read) => read.ms > SLOW_READ_MS) → .filter((read) => read.ms >= 0)
it("BOOT-FOLDS: The boot line counts every owner read and the events they folded, and names only reads over 50 ms, slowest first, with the seq each started from and its head; breaks: a slow boot does not say which owner's fold took its time", () => {
  const reads = [
    read("quick", 0, 150, 3),
    read("slow", 9_000, 10_050, 80),
    read("slowest", 0, 200_000, 1_400),
    read("edge", 100, 230, 50),
  ];
  expect(bootFolds(reads)).toEqual({
    owners: 4,
    events: 150 + 1_050 + 200_000 + 130,
    ms: 1_533,
    slow: [
      { owner: "slowest", from: 0, head: 200_000, ms: 1_400 },
      { owner: "slow", from: 9_000, head: 10_050, ms: 80 },
    ],
  });
  const many = Array.from({ length: SLOW_READS_LISTED + 3 }, (_, n) =>
    read(`o${n}`, 0, 100, 60 + n),
  );
  expect(bootFolds(many).slow.map((slow) => slow.ms)).toEqual(
    many
      .map((r) => r.ms)
      .toReversed()
      .slice(0, SLOW_READS_LISTED),
  );
});
