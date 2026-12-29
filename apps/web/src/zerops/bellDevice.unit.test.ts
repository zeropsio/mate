import { expect, it } from "vite-plus/test";

import { bellUpkeep } from "./bellDevice.logic";

const day = 24 * 60 * 60_000;
const listed = { id: "phone", kind: "web", label: "Safari on iOS", addedAt: "", seenAt: "" };
const upkeep = (over: Partial<Parameters<typeof bellUpkeep>[0]>) =>
  bellUpkeep({
    kept: { id: "phone", keptAtEpochMs: 0 },
    ringing: true,
    view: { key: "key", devices: [listed] },
    nowEpochMs: 2 * day,
    ...over,
  });

// witness: apps/web/src/zerops/bellDevice.logic.ts | ringing && !listed && !forgotten → ringing && !listed && false
it("CDS-BELL-REMOVED: A device its person removed in another place stays removed when it opens Mate again, while one whose subscription the browser dropped, or HQ forgot by age, is kept again; breaks: a lost phone comes back to the list by itself.", () => {
  const gone = { key: "key", devices: [] };
  expect(upkeep({})).toBe("keep");
  expect(upkeep({ view: gone })).toBe("removed");
  expect(upkeep({ view: gone, ringing: false })).toBe("keep");
  expect(upkeep({ view: gone, nowEpochMs: 61 * day })).toBe("keep");
});
