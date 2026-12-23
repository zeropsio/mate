import { expect, it } from "vite-plus/test";

import { changedLately } from "./changedLately";

const ana = { kind: "person", id: "ana", name: "Ana" } as const;
const opal = { kind: "mate", id: "p-opal", name: "Opal" } as const;
const now = Date.parse("2026-12-23T12:00:00.000Z");

// witness: apps/web/src/components/zerops/designs/people/changedLately.ts | if (!Number.isFinite(ago) || ago < -60_000 || ago > LATELY_MS) return []; → if (!Number.isFinite(ago)) return [];
it("PPL-LATELY: With the room silent, somebody else's save of the last three minutes says they changed the design and when; one's own save, a Mate's, an older one and a person the room shows say nothing; breaks: an hour-old save still says Ana changed this", () => {
  const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
  const words = (minutes: number, by = [ana, opal], viewer = "ben", here = new Set<string>()) =>
    changedLately({ save: { at: at(minutes), by }, viewer, here, now }).map((one) => one.words);
  expect(words(0)).toEqual(["Ana changed this just now"]);
  expect(words(2)).toEqual(["Ana changed this 2 minutes ago"]);
  expect(words(60)).toEqual([]);
  expect(words(1, [ana], "ana")).toEqual([]);
  expect(words(1, [opal])).toEqual([]);
  expect(words(1, [ana], "ben", new Set(["ana"]))).toEqual([]);
  expect(changedLately({ save: null, viewer: "ben", here: new Set(), now })).toEqual([]);
});
