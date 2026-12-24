import { expect, it } from "vite-plus/test";

import { creationReadsTrouble } from "./creationReads";
import type { HqOutage } from "./hqNavigation";

const outage = (kind: HqOutage["kind"]): HqOutage => ({ kind, line: kind, again: false });

// witness: apps/web/src/zerops/creationReads.ts | if (awaited.zerops && zeropsSilent) → if (zeropsSilent)
it("CDS-PRESS-SOURCE: A pressed Start or Add is ended only by the source it waits on, and by that source's slowness never; breaks: Add waiting on a recipe that is coming is lost because Zerops is silent", () => {
  const names = { hq: true, zerops: false };
  const places = { hq: false, zerops: true };
  expect(creationReadsTrouble(names, null, true)).toBeUndefined();
  expect(creationReadsTrouble(places, outage("unavailable"), false)).toBeUndefined();
  expect(creationReadsTrouble(names, outage("syncing"), false)).toBeUndefined();
  expect(creationReadsTrouble(names, outage("slow"), true)).toEqual({ line: "slow", ends: false });
  for (const kind of ["last-known", "unavailable", "refused"] as const)
    expect(creationReadsTrouble(names, outage(kind), false)).toEqual({ line: kind, ends: true });
  expect(creationReadsTrouble(places, null, true)?.ends).toBe(true);
  expect(creationReadsTrouble({ hq: true, zerops: true }, outage("slow"), true)?.ends).toBe(true);
});
