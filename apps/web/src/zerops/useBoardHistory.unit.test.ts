import type { BoardHistory } from "@t3tools/client-runtime/data/projections/project";
import { expect, it } from "vite-plus/test";

import { standingHistory } from "./useBoardHistory";

// witness: apps/web/src/zerops/useBoardHistory.ts |     changes: last.changes, →     changes: read.changes,
it("CDS-LIVEHELD: While Live's work is asked again, the count and rows read before stand until the new ones land, and a first read has none to show; breaks: Live drops to a few changes for seconds after a release or a merge", () => {
  const change = { number: 29 } as BoardHistory["changes"][number];
  const none = { liveMore: false, releases: [], releasesMore: false };
  const history = (count: number): BoardHistory => ({
    ...none,
    changes: [change],
    live: { count, brought: {} },
    unread: count - 1,
  });
  const asked: BoardHistory = { ...none, changes: [], unread: undefined };
  const said = ({ live, changes, unread }: BoardHistory) => [live?.count, changes.length, unread];
  expect({
    askedAgain: said(standingHistory(asked, history(29))),
    landed: said(standingHistory(history(30), history(29))),
    first: said(standingHistory(asked, undefined)),
  }).toEqual({ askedAgain: [29, 1, 28], landed: [30, 1, 29], first: [undefined, 0, undefined] });
});

// witness: apps/web/src/zerops/useBoardHistory.ts |     ...(last.unreadable === undefined ? {} : { unreadable: last.unreadable }), →
it("CDS-UNREADHELD: What Live's work held that this build cannot read stands with its count while it is asked again; breaks: the sentence of the change left out blinks away at every release", () => {
  const none = { liveMore: false, releases: [], releasesMore: false, changes: [] };
  const last: BoardHistory = {
    ...none,
    live: { count: 2, brought: {} },
    unread: 1,
    unreadable: 1,
  };
  expect(standingHistory({ ...none, unread: undefined }, last).unreadable).toBe(1);
});
