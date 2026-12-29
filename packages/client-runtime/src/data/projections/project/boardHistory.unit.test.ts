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
  const page = (before: string | undefined, numbers: ReadonlyArray<number>, more: number) =>
    [
      liveWorkOwner({
        appId: "shop",
        of: "live",
        live: "30",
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
      return value === undefined ? { kind: "reading" } : { kind: "known", value };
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

// witness: packages/client-runtime/src/data/projections/project/boardHistory.ts |   for (const name of unreadable) seen.add(Number(name)); →
it("PD-UNREADLIVE: A live page whose last change this build cannot read is still followed by the page after it, and that change is counted once as unreadable, never as earlier work; breaks: Show earlier stops for good at the unreadable change, or offers a change it never shows", () => {
  const live = { ...change(30), work: { state: "live" } };
  const page = (before?: string) =>
    liveWorkOwner({
      appId: "shop",
      of: "live",
      live: "30",
      ...(before === undefined ? {} : { before }),
    });
  const pages = new Map<string, HqLiveWorkPage>([
    [
      page(),
      {
        of: "live",
        changes: [change(30), change(28)],
        more: 1,
        count: 4,
        brought: {},
        last: "27",
        unread: ["28", "27"],
      },
    ],
    [page("27"), { of: "live", changes: [change(26)], more: 0, count: 4, brought: {} }],
  ]);
  const { owners, history } = boardHistoryOf(
    { appId: "shop", livePages: 2, since: null, releasePages: 0 },
    // The detail holds 28 too, and already counts it.
    { changes: [live], releases: [], unreadChangeNames: ["28"] },
    (owner) => {
      const value = pages.get(owner);
      return value === undefined ? { kind: "failed" } : { kind: "known", value };
    },
  );
  expect({
    owners,
    drawn: history.changes.map(({ number }) => number),
    unread: history.unread,
    unreadable: history.unreadable,
  }).toEqual({ owners: [page(), page("27")], drawn: [30, 28, 26], unread: 0, unreadable: 1 });
});

// witness: packages/client-runtime/src/data/projections/project/boardHistory.ts |     if (change.work?.state !== "live" || at === null) continue; →     if (at === null) continue;
it("PD-LIVESTANDS: A merge asks no page of live work again, so Live's count stands through it, and while the first page is still out Live's unread work is unknown rather than none; breaks: Live's count drops to what the detail holds for seconds after every merge", () => {
  const live = { ...change(30), work: { state: "live" } };
  const merged = {
    ...change(31),
    mergedAt: "2026-12-02T10:00:00Z",
    work: { state: "merged" },
  };
  const read = (changes: ReadonlyArray<typeof live>, answered: boolean) =>
    boardHistoryOf(
      { appId: "shop", livePages: 1, since: null, releasePages: 0 },
      { changes, releases: [] },
      (owner) =>
        answered && owner === liveWorkOwner({ appId: "shop", of: "live", live: "30" })
          ? {
              kind: "known",
              value: { of: "live", changes: [change(30)], more: 0, count: 29, brought: {} },
            }
          : { kind: "reading" },
    );
  expect({
    before: read([live], true).history.unread,
    afterMerge: read([merged, live], true).history.unread,
    stillOut: read([live], false).history.unread,
  }).toEqual({ before: 28, afterMerge: 28, stillOut: undefined });
});

// witness: packages/client-runtime/src/data/projections/project/boardHistory.ts | live: [newest.number, ...held].join(" ") → live: String(newest.number)
it("PD-LIVEOLDER: A change merged before the latest live one that turns Live with no new release asks the live work again, so Live's count takes it in, and one that leaves the detail still live asks nothing; breaks: an open Board keeps the old count until a reload", () => {
  const at = (number: number, state: string) => ({
    ...change(number),
    mergedAt: `2026-12-${String(number)}T10:00:00Z`,
    work: { state },
  });
  const asked = (...changes: ReadonlyArray<ReturnType<typeof at>>) =>
    boardHistoryOf(
      { appId: "shop", livePages: 1, since: null, releasePages: 0 },
      { changes, releases: [] },
      () => ({ kind: "reading" }),
    ).owners;
  const held = asked(at(30, "live"), at(28, "merged"), at(27, "live"));
  const turned = asked(at(30, "live"), at(28, "live"), at(27, "live"));
  const pushedOut = asked(at(30, "live"), at(28, "live"));
  const roll = (owners: ReadonlyArray<string>) => owners.join();
  expect({
    turnedAsksAgain: roll(turned) !== roll(held),
    pushedOutAsksAgain: roll(pushedOut) !== roll(turned),
  }).toEqual({ turnedAsksAgain: true, pushedOutAsksAgain: false });
});
