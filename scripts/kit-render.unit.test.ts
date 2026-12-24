import { expect, it } from "vite-plus/test";
import { kitShard } from "./kit-render.ts";

// witness: scripts/kit-render.ts | index % parts === part - 1 → index % parts === part
it("GA-KIT-SPLIT: The parts of a split kit render draw every page exactly once and a wrong part is refused; breaks: CI's kit jobs are green while a design state or the signed-out app is drawn by none of them", () => {
  const pages = ["", "a", "b", "c", "d", "e", "f"];
  const drawn = ["1/3", "2/3", "3/3"].flatMap((shard) => kitShard(pages, shard));
  expect(drawn.toSorted()).toEqual(pages);
  expect(kitShard(pages, undefined)).toEqual(pages);
  for (const wrong of ["", "0/3", "4/3", "1"]) expect(() => kitShard(pages, wrong)).toThrow();
});
