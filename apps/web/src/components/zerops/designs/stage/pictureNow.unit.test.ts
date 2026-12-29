import { expect, it } from "vite-plus/test";

import { frameShows, PAGE_RESTS_MS, pictureIsNow } from "./pictureNow";

/** Far out at 16 %: the view shows pages as their pictures. */
const farOut = { framed: true, up: true, whole: true, picturesShown: true } as const;

// witness: apps/web/src/components/zerops/designs/stage/pictureNow.ts | if (kept === undefined || kept.key !== input.key || kept.drawn < input.drawn) return false; → if (kept === undefined || kept.drawn < input.drawn) return false;
it("STG-PICTURENOW: Far out at 16 %, the phone page's picture of the day theme, the page now in the night theme and its frame up and whole, shows its live frame; its picture of the night page stands over it again; breaks: the day picture stands over the live frame for good, whatever the zoom", () => {
  const shows = (picture: string) =>
    frameShows({
      ...farOut,
      pictureNow: pictureIsNow({
        kept: { key: picture, drawn: 4 },
        key: "night",
        drawn: 4,
        changedAt: undefined,
        now: 60_000,
      }),
    });
  expect([shows("day"), shows("night")]).toEqual([true, false]);
});

// witness: apps/web/src/components/zerops/designs/stage/pictureNow.ts | if (!page.pictureNow) return page.up || page.whole; → if (!page.pictureNow) return page.whole;
it("STG-GROUNDNEVER: A page with no picture yet, or only an old one, whose frame is up but not yet whole (a face still coming) shows its frame, never its bare ground or the old picture; a frame not up yet does not show; breaks: after a reload a page stands as bare ground until its frame is whole, for many seconds", () => {
  const shows = (up: boolean) => frameShows({ ...farOut, up, whole: false, pictureNow: false });
  expect([shows(true), shows(false)]).toEqual([true, false]);
});

// witness: apps/web/src/components/zerops/designs/stage/pictureNow.ts | return input.changedAt === undefined || input.now - input.changedAt >= PAGE_RESTS_MS; → return true;
it("STG-PICTURERESTS: A page an agent writes every 500 ms keeps its live frame far out while it changes: its picture of the newest text stands over the frame only once the page rested 2 s; breaks: the page takes turns between frame and picture at each write", () => {
  const stands = (since: number) =>
    pictureIsNow({
      kept: { key: "write 7", drawn: 7 },
      key: "write 7",
      drawn: 7,
      changedAt: 10_000,
      now: 10_000 + since,
    });
  expect([stands(500), stands(PAGE_RESTS_MS - 1), stands(PAGE_RESTS_MS)]).toEqual([
    false,
    false,
    true,
  ]);
});
