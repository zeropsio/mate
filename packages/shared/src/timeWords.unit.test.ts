import { expect, it } from "vite-plus/test";
import { agoWords } from "./timeWords.ts";

const now = Date.parse("2026-12-01T10:00:00Z");
const ages = (at: string) => [
  agoWords(at, now, { style: "compact" }),
  agoWords(at, now, { style: "sentence" }),
];

// witness: packages/shared/src/timeWords.ts | if (elapsed < MINUTE) return undefined; → if (elapsed < 0) return undefined;
it("SH45: A past event stays just now through the last second of its first minute", () => {
  expect(ages("2026-12-01T09:59:01Z")).toEqual(["just now", "just now"]);
});

// witness: packages/shared/src/timeWords.ts | if (elapsed < HOUR) return MINUTE_WORDS; → if (elapsed < HOUR - MINUTE) return MINUTE_WORDS;
it("SH46: An age before the first full hour counts completed minutes", () => {
  expect(ages("2026-12-01T09:59:00Z")).toEqual(["1m ago", "a minute ago"]);
  expect(ages("2026-12-01T09:00:01Z")).toEqual(["59m ago", "59 minutes ago"]);
});

// witness: packages/shared/src/timeWords.ts | if (elapsed < DAY) return HOUR_WORDS; → if (elapsed < DAY - HOUR) return HOUR_WORDS;
it("SH47: An age before the first full day counts completed hours", () => {
  expect(ages("2026-12-01T08:00:00Z")).toEqual(["2h ago", "2 hours ago"]);
  expect(ages("2026-11-30T10:00:01Z")).toEqual(["23h ago", "23 hours ago"]);
  expect(agoWords("2026-12-01T12:00:00Z", now, { style: "sentence", future: "relative" })).toBe(
    "in 2 hours",
  );
});

// witness: packages/shared/src/timeWords.ts | if (unit === DAY_WORDS && count === 1) return future ? "tomorrow" : "yesterday"; → if (unit === DAY_WORDS && count === 2) return future ? "tomorrow" : "yesterday";
it("SH48: A sentence age says yesterday for the first full day while the compact age shows one day", () => {
  expect(ages("2026-11-30T10:00:00Z")).toEqual(["1d ago", "yesterday"]);
  expect(ages("2026-11-29T10:00:00Z")).toEqual(["2d ago", "2 days ago"]);
});

// witness: packages/shared/src/timeWords.ts | if (elapsed >= 14 * DAY) return WEEK_WORDS; → if (elapsed >= 7 * DAY) return WEEK_WORDS;
it("SH49: A sentence age switches from days to weeks at two full weeks", () => {
  expect(ages("2026-11-18T10:00:00Z")).toEqual(["13d ago", "13 days ago"]);
  expect(ages("2026-11-17T10:00:00Z")).toEqual(["14d ago", "2 weeks ago"]);
});

// witness: packages/shared/src/timeWords.ts | if (options.style === "bare") return parts.suffix === null ? "now" : parts.value; → if (options.style === "bare") return parts.suffix === null ? "just now" : parts.value;
it("SH59: A bare age is the compact age without its ago: now through its first minute, a future time now too, and nothing for a time it cannot read", () => {
  const bare = (at: string | null) => agoWords(at, now, { style: "bare" });
  expect(
    [
      "2026-12-01T10:05:00Z",
      "2026-12-01T09:59:01Z",
      "2026-12-01T09:59:00Z",
      "2026-12-01T08:00:00Z",
      "2026-11-29T10:00:00Z",
      "2025-11-01T10:00:00Z",
    ].map(bare),
  ).toEqual(["now", "now", "1m", "2h", "2d", "395d"]);
  expect([null, "not a time"].map(bare)).toEqual([undefined, undefined]);
});
