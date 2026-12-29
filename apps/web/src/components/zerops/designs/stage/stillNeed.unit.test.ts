import { expect, it } from "vite-plus/test";

import { pictureFailed, stillNeed, stillWidths } from "./stillNeed";

// witness: apps/web/src/components/zerops/designs/stage/stillNeed.ts | const live = input.live && input.missed !== input.drawn; → const live = input.live;
it("STG-STILLOWED: At rest every page wanted has a picture of its text at its width, or one is made: a page's first picture, a page changed, a sharper one; a live frame that could not picture itself is pictured by a worker, never left blurred until it draws again; a page that failed is tried once more, then owes nothing (its last picture, or its frame, stands); breaks: after a fit every page stays blurred, or a page just drawn by another never shows", () => {
  const page = { width: 1440, height: 900 };
  const base = {
    key: "k1",
    width: 1024,
    live: false,
    drawn: 3,
    missed: undefined,
    failures: 0,
    lacks: false,
    again: false,
    kept: { key: "k1", drawn: 3, width: 1024, page },
  } as const;
  const need = (over: Partial<Parameters<typeof stillNeed>[0]>) => {
    const one = stillNeed({ ...base, ...over });
    return one === null ? null : [one.width, one.first, one.live];
  };
  expect([
    need({}),
    need({ kept: undefined }),
    need({ kept: { ...base.kept, key: "k0" } }),
    need({ kept: { ...base.kept, width: 512 } }),
    need({ live: true, kept: { ...base.kept, width: 512 } }),
    need({ live: true, missed: 3, kept: { ...base.kept, width: 512 } }),
    need({ live: true, missed: 2, kept: { ...base.kept, width: 512 } }),
    need({ kept: undefined, failures: 1 }),
    need({ kept: undefined, failures: 2 }),
    need({ kept: undefined, lacks: true }),
    need({ again: true }),
  ]).toEqual([
    null,
    [512, true, false],
    [512, true, false],
    [1024, false, false],
    [1024, false, true],
    [1024, false, false],
    [1024, false, true],
    [512, true, false],
    null,
    null,
    [512, true, false],
  ]);
});

// witness: apps/web/src/components/zerops/designs/stage/stillNeed.ts | room(each) >= Math.max(most, size(each)) → room(each) >= 0
it("STG-STILLBUDGET: The design's pictures together stay within one budget, with room for one being replaced beside its old one: the pages nearest the view are as sharp as they stand, the farther ones step down to smaller pictures, and every page keeps at least a small one; breaks: a design of eighty pages held 850 MB of pictures at 100 % and the tab died reloading it", () => {
  // Square pages, so a picture `w` wide holds w × w × 4 bytes: 256 → 262 144, 128 → 65 536, 64 → 16 384.
  const page = (screen: string, width: number) => ({ screen, width, tall: 1 });
  // Room for all, and for one of them twice.
  expect(stillWidths([page("a", 256), page("b", 256)], 10_000_000)).toEqual(
    new Map([
      ["a", 256],
      ["b", 256],
    ]),
  );
  // Three of 256 within 600 000: the nearest is sharp (262 144 and its replacement beside it);
  // the next at 256 or 128 would leave no room for that replacement, so it and the last keep 64.
  expect(stillWidths([page("a", 256), page("b", 256), page("c", 256)], 600_000)).toEqual(
    new Map([
      ["a", 256],
      ["b", 64],
      ["c", 64],
    ]),
  );
  // Nearest first: the same pages, the other way round.
  expect(stillWidths([page("c", 256), page("b", 256), page("a", 256)], 600_000)).toEqual(
    new Map([
      ["c", 256],
      ["b", 64],
      ["a", 64],
    ]),
  );
  // A step between: within 650 000 the second is 128 (262 144 + 65 536 + 16 384, and 262 144 of
  // room: 606 208); the last at 128 would need 655 360, so it keeps 64.
  expect(stillWidths([page("a", 256), page("b", 256), page("c", 256)], 650_000)).toEqual(
    new Map([
      ["a", 256],
      ["b", 128],
      ["c", 64],
    ]),
  );
  // A page shown smaller than the least step keeps its own width.
  expect(stillWidths([page("a", 40)], 1)).toEqual(new Map([["a", 40]]));
});

// witness: apps/web/src/components/zerops/designs/stage/stillNeed.ts | return input.lacking === input.key && input.kept !== input.key; → return false;
it("STG-LACKINGLIVE: The photos page's night picture lacked its photo while its day picture stands: the page has no true picture, so in sight its frame shows it, never the day colours for good; once the photo's read ends its picture is asked again, and a whole night picture ends it; breaks: the photos page keeps the day colours until a reload", () => {
  const page = { width: 390, height: 2439 };
  const failed = (kept: string, lacking: string | undefined) =>
    pictureFailed({ key: "night", givenUp: undefined, partial: undefined, lacking, kept });
  const asked = (lacks: boolean) =>
    stillNeed({
      key: "night",
      width: 512,
      live: true,
      drawn: 4,
      missed: undefined,
      failures: 0,
      lacks,
      again: true,
      kept: { key: "day", drawn: 4, width: 512, page },
    }) !== null;
  expect([failed("day", "night"), asked(true), asked(false), failed("night", undefined)]).toEqual([
    true,
    false,
    true,
    false,
  ]);
});
