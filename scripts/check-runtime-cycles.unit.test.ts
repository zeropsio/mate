import { expect, it } from "vite-plus/test";
import { cycleGrowth } from "./check-runtime-cycles.ts";

// witness: scripts/check-runtime-cycles.ts |   if (now.length <= then.length) return undefined; →   if (now.length <= then.length + 1) return undefined;
it("GA-CYCLE-GROWTH: A tree with more runtime cyclic components than its merge base is refused and names the new one, while an equal or lower count passes; breaks: a change adds an import cycle and CI stays green", () => {
  const base = [["a.ts", "b.ts"]];
  expect(cycleGrowth([["a.ts", "b.ts"]], base)).toBeUndefined();
  expect(cycleGrowth([], base)).toBeUndefined();
  const refusal = cycleGrowth(
    [
      ["a.ts", "b.ts"],
      ["c.ts", "d.ts"],
    ],
    base,
  );
  expect(refusal?.includes("c.ts ↔ d.ts")).toBe(true);
  expect(refusal?.includes("a.ts ↔ b.ts")).toBe(false);
});
