import type { DesignSummary } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { standingDesignList, type DesignListView } from "./designList.ts";

const design = (name: string, by: string): DesignSummary => ({
  path: `app-designs/design/${name}`,
  name,
  screens: 2,
  changedAt: "2026-12-24T09:00:00.000Z",
  saved: {
    _tag: "saved",
    at: "2026-12-24T09:00:00.000Z",
    by: [{ kind: "person", id: `u-${by}`, name: by }],
  },
});

/** A Mate new to the project: two of its four designs brought in so far. */
const bringing: DesignListView = {
  state: "known",
  designs: [design("cart", "Ana"), design("hall", "Ana")],
  elsewhere: [],
  home: "app-designs",
  guide: "guide",
  pages: false,
  whole: false,
};
const named = (
  by: ReadonlyArray<{
    readonly kind: "person" | "mate";
    readonly id: string;
    readonly name: string;
  }>,
) => by;

// witness: packages/client-runtime/src/zerops/designList.ts | here.has(design.path) ? [] : [withNames(design, named)], → [],
it("ZV-HQBESIDE: While the Mate still brings the project's designs in, the list holds every design HQ holds from the start, each once, the Mate's own where both hold it, with the Mate's way to start one; breaks: a new Mate's list shows its first few designs and grows one by one for minutes", () => {
  const hq = {
    state: "known" as const,
    designs: [
      design("cart", "Ben"),
      design("deck", "Mira"),
      design("hall", "Ben"),
      design("menu", "Ben"),
    ],
  };
  const list = standingDesignList(bringing, hq, named);
  expect(
    list.state === "known" &&
      list.designs.map((one) => [
        one.name,
        one.saved?._tag === "saved" ? one.saved.by[0]?.name : null,
      ]),
  ).toEqual([
    ["cart", "Ana"],
    ["hall", "Ana"],
    ["deck", "Mira"],
    ["menu", "Ben"],
  ]);
  expect(list.state === "known" && list.home).toBe("app-designs");
  expect(list.saved).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/designList.ts | if (hq.state === "reading") return { state: "reading" }; → if (hq.state === "reading") return own;
it("ZV-HQFIRST: While the Mate still brings the project's designs in and HQ's list is still read, the list is still being read; breaks: the Mate's first few designs stand alone and the rest come in after them", () => {
  expect(standingDesignList(bringing, { state: "reading" }, named).state).toBe("reading");
});
