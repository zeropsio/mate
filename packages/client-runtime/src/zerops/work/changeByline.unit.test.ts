import { describe, expect, it } from "vite-plus/test";

import { changeByline, mergedByOf } from "./changeByline.ts";

const NAMES: Record<string, string> = { "u-rhea": "Rhea", "u-ivo": "Ivo" };
const reader = {
  userId: "u-mara",
  person: (id: string) => NAMES[id],
  mateName: "Wren",
};

describe("changeByline", () => {
  // witness: packages/client-runtime/src/zerops/work/changeByline.ts | userId === undefined || userId === author ? [] : → userId === undefined ? [] :
  it("WSA-BYLINE: a row names who asked for a change, and another person only where they accepted or merged it", () => {
    expect(
      [
        changeByline(
          {
            authorUserId: "u-rhea",
            acceptedVersion: { acceptedBy: "u-rhea" },
            mergedBy: "u-rhea",
          },
          reader,
        ),
        changeByline(
          {
            authorUserId: "u-rhea",
            acceptedVersion: { acceptedBy: "u-rhea" },
            mergedBy: "u-mara",
          },
          reader,
        ),
        changeByline(
          {
            authorUserId: "u-rhea",
            acceptedVersion: { acceptedBy: "u-ivo" },
            mergedBy: "u-mara",
          },
          reader,
        ),
        changeByline(
          {
            authorUserId: "u-rhea",
            acceptedVersion: { acceptedBy: "u-ivo", byRule: true },
            mergedBy: "u-ivo",
          },
          reader,
        ),
        changeByline({ authorUserId: null, mergedBy: "u-gone" }, reader),
      ].map((byline) => byline.words),
    ).toEqual([
      "Rhea",
      "Rhea · merged by You",
      "Rhea · accepted by Ivo · merged by You",
      "Rhea · merged by Ivo",
      "Wren · merged by Someone",
    ]);
  });

  // witness: packages/client-runtime/src/zerops/work/changeByline.ts | merge?.state === "merged" && merge.by !== "" → merge !== undefined
  it("WSA-BYLINE-MERGE: a change is merged by the person on its Merge only once that Merge landed", () => {
    expect([
      mergedByOf(undefined),
      mergedByOf({ state: "claimed", by: "u-ivo" }),
      mergedByOf({ state: "refused", by: "u-ivo" }),
      mergedByOf({ state: "merged", by: "" }),
      mergedByOf({ state: "merged", by: "u-ivo" }),
    ]).toEqual([undefined, undefined, undefined, undefined, "u-ivo"]);
  });
});
