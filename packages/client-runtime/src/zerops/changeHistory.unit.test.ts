import { expect, it } from "vite-plus/test";

import { changeReleaseHistory } from "./changeHistory.ts";

const work = (state: "merged" | "live", liveIn: string | null, since: string | null) => ({
  key: "c:37",
  title: "Work title",
  state,
  stands: { stage: true, release: null, reason: null, liveIn, since },
});

// witness: packages/client-runtime/src/zerops/changeHistory.ts | const tag = work.stands?.since ?? current?.tag; → const tag = work.stands?.liveIn ?? current?.tag;
it("ZV502: A change keeps the tag of its landed release after a newer one while HQ places the change live", () => {
  const firstLiveAt = "2026-12-19T23:25:00Z";
  const landed = [
    { tag: "v0.1.27", at: firstLiveAt, took: [36, 37], removed: [] },
    { tag: "v0.1.28", at: "2026-12-19T23:40:00Z", took: [40, 41], removed: [] },
  ];
  expect(changeReleaseHistory(37, work("live", "v0.1.28", "v0.1.27"), landed)).toEqual({
    before: [],
    live: { tag: "v0.1.27", at: firstLiveAt },
  });
});

// witness: packages/client-runtime/src/zerops/changeHistory.ts | move("rolled-back"); → move("live");
it("ZV-TAKENOUT: A change a roll back took out keeps the release it went live in and the roll back, then is live again in the release that brought it back", () => {
  const landed = [
    { tag: "v0.1.27", at: "2026-12-19T23:25:00Z", took: [37], removed: [] },
    { tag: "v0.1.28", at: "2026-12-19T23:40:00Z", took: [40, 41], removed: [] },
    { tag: "v0.1.29", at: "2026-12-19T23:44:00Z", took: [], removed: [40, 41] },
  ];
  const wentLive = { kind: "live", tag: "v0.1.28", at: "2026-12-19T23:40:00Z" };
  const rolledBack = { kind: "rolled-back", tag: "v0.1.29", at: "2026-12-19T23:44:00Z" };
  expect(changeReleaseHistory(40, work("merged", null, null), landed)).toEqual({
    before: [wentLive, rolledBack],
  });
  const back = [
    ...landed,
    { tag: "v0.1.30", at: "2026-12-19T23:47:00Z", took: [40, 41, 42], removed: [] },
  ];
  expect(changeReleaseHistory(40, work("live", "v0.1.30", "v0.1.30"), back)).toEqual({
    before: [wentLive, rolledBack],
    live: { tag: "v0.1.30", at: "2026-12-19T23:47:00Z", again: true },
  });
});
