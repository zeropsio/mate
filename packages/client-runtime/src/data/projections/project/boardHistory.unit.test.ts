import { expect, it } from "vite-plus/test";

import { liveWorkOwner, type HqLiveWorkPage } from "../../families/hqLiveWork.ts";
import { boardHistoryOf, type BoardHistoryChange } from "./boardHistory.ts";

const change = (number: number) =>
  ({ number, mergedAt: "2026-12-01T10:00:00Z", closedAt: null }) as BoardHistoryChange;

// witness: packages/client-runtime/src/data/projections/project/boardHistory.ts |       ask = after === undefined ? undefined : { ...first, before: after }; →       ask = after === undefined ? undefined : { ...first };
it("PD-BOARDHISTORY: A Board reads its live work a page at a time, each page after the last change the page before it read, as many pages as the reader asked, and every page of a picked release's; it counts as unread the live changes HQ holds that neither its detail nor a page holds, and offers older releases only past the detail's newest ten; breaks: the Board reads the first page again and again, or says it holds every live change while older ones are missing", () => {
  const detail = {
    changes: [
      { ...change(30), work: { state: "live" } },
      { ...change(29), work: { state: "live" } },
    ],
    releases: Array.from({ length: 10 }, (_, at) => ({ tag: `v0.1.${String(20 - at)}` })),
  };
  const settled = "2026-12-01T10:00:00Z";
  const page = (before: string | undefined, numbers: ReadonlyArray<number>, more: number) =>
    [
      liveWorkOwner({
        appId: "shop",
        of: "live",
        settled,
        ...(before === undefined ? {} : { before }),
      }),
      { of: "live", changes: numbers.map(change), more, count: 45, brought: { "v0.1.20": 45 } },
    ] as const;
  const pages = new Map<string, HqLiveWorkPage>([
    page(undefined, [30, 29, 28], 42),
    page("28", [27, 26, 25], 39),
  ]);
  const read = (livePages: number, releasePages = 0) =>
    boardHistoryOf({ appId: "shop", livePages, since: null, releasePages }, detail, (owner) => {
      const value = pages.get(owner);
      return value === undefined ? { kind: "unknown" } : { kind: "known", value };
    });
  const opened = read(1);
  const asked = read(2);
  const third = read(3);
  expect({
    opened: [
      opened.owners.length,
      opened.history.changes.length,
      opened.history.unread,
      opened.history.liveMore,
    ],
    asked: [
      asked.owners.length,
      asked.history.changes.map(({ number }) => number),
      asked.history.unread,
    ],
    third: [third.owners.length, third.history.liveMore],
    releasesMore: opened.history.releasesMore,
    olderAsked: JSON.parse(read(1, 1).owners.at(-1)!),
  }).toEqual({
    opened: [1, 3, 42, true],
    asked: [2, [30, 29, 28, 27, 26, 25], 39],
    // The third page is asked, and stands unread until it lands.
    third: [3, false],
    releasesMore: true,
    olderAsked: { appId: "shop", of: "releases", before: "v0.1.11" },
  });
});
