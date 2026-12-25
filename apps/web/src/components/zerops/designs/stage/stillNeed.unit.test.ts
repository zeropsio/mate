import { expect, it } from "vite-plus/test";

import { stillNeed } from "./stillNeed";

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
