import { expect, it } from "vite-plus/test";

import { bellUpkeep, deviceBell } from "./bellDevice.logic";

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

// witness: apps/web/src/zerops/bellDevice.logic.ts | stopped === null && (heard || alerts) → heard
it("CDS-BELL-ONE-SWITCH: Notifications are On where HQ lists this device or the window shows its own, and Off where the browser refuses them; breaks: the menu says Off over a switch that is on", () => {
  const rung = {
    ability: "can",
    permission: "granted",
    alerts: false,
    heard: true,
  } as const;
  const on = (over: Partial<Parameters<typeof deviceBell>[0]>) =>
    deviceBell({ ...rung, ...over }).on;
  expect({
    listed: on({}),
    "the desktop window's own": on({ ability: "none", alerts: true, heard: false }),
    "the browser's own, not HQ's yet": on({ alerts: true, heard: false }),
    "refused since": on({ ability: "blocked", permission: "denied", alerts: true }),
    never: on({ heard: false }),
  }).toEqual({
    listed: true,
    "the desktop window's own": true,
    "the browser's own, not HQ's yet": true,
    "refused since": false,
    never: false,
  });
});
