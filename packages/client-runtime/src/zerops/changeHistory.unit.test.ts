import { expect, it } from "vite-plus/test";

import { changeLiveRelease } from "./changeHistory.ts";

// witness: packages/client-runtime/src/zerops/changeHistory.ts | work?.state !== "live" || tag == null → tag == null
it("ZV502: A change keeps the tag of its landed release after a newer one while HQ places the change live", () => {
  const firstLiveAt = "2026-12-03T07:11:44Z";
  const work = {
    key: "c:web:3",
    title: "Work title",
    state: "live" as const,
    stands: { stage: true, release: null, reason: null, liveIn: "v0.1.9", since: "v0.1.9" },
  };
  const ended = [
    { tag: "v0.1.11", outcome: "failed", endedAt: "2026-12-03T07:30:12Z" },
    { tag: "v0.1.9", outcome: "live", endedAt: firstLiveAt },
  ] as const;
  expect(changeLiveRelease(work, ended)).toEqual({ tag: "v0.1.9", at: firstLiveAt });
  expect(changeLiveRelease({ ...work, state: "merged" }, ended)).toBeUndefined();
});
