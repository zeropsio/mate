import { assert, it } from "@effect/vitest";

import { afterBringIn, landingDesign } from "./ProjectDesigns.ts";

// witness: apps/server/src/zerops/design/ProjectDesigns.ts |   pushed._tag !== "behind" ? pushed : tries < MERGE_TRIES ? { _tag: "again" } : { _tag: "busy" }; →   pushed;
it("DG-BRINGINRACE: Bring it in answers that main is in only where HQ took its save; one another Mate's save got in ahead of is made again on that save, four goes in all, and then says it is busy; breaks: the press says main's pages came in, and they never reach the design", () => {
  assert.deepStrictEqual(
    [
      afterBringIn({ _tag: "pushed" }, 1),
      afterBringIn({ _tag: "behind" }, 1),
      afterBringIn({ _tag: "behind" }, 3),
      afterBringIn({ _tag: "behind" }, 4),
      afterBringIn({ _tag: "refused", reason: "denied" }, 1),
    ],
    [
      { _tag: "pushed" },
      { _tag: "again" },
      { _tag: "again" },
      { _tag: "busy" },
      { _tag: "refused", reason: "denied" },
    ],
  );
});

// witness: apps/server/src/zerops/design/ProjectDesigns.ts | /^(.+)-[0-9a-f]{10}$/u → /^(.+?)-/u
it("DG-LANDINGOF: A change opened to merge a design belongs to that design alone, never to another whose name it begins with; breaks: Shop says Merging while its duplicate Shop 2 merges", () => {
  assert.deepStrictEqual(
    [
      "design-merge/shop-0123456789",
      "design-merge/shop-2-0987654321",
      "design-merge/shop-red-0987654321",
      "design-merge/shop-0123456789-abcdef0123",
      "fix/shop-0123456789",
    ].map(landingDesign),
    ["shop", "shop-2", "shop-red", "shop-0123456789", null],
  );
});
