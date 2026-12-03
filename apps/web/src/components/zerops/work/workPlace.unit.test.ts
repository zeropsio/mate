import { WORK_PLACE_WORDS, type AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { workPlace } from "./workPlace.logic";

// witness: apps/web/src/components/zerops/work/workPlace.logic.ts | (stage === "ahead" || stage === "building") → (stage === "ahead" || stage === "same")
it("WK79: Only a different Stage or a Stage being built leads with a picture", () => {
  const address: AppAddress = {
    key: "stage",
    host: "stage.example.com",
    url: "https://stage.example.com",
    place: "stage",
    kind: "stage",
    answers: "serves",
    tab: "Stage",
    line: ["Stage"],
    versionKey: undefined,
  };
  for (const liveTag of [null, "v1.0.0"]) {
    for (const [stage, picture, words] of [
      ["same", false, liveTag === null ? undefined : WORK_PLACE_WORDS.same(liveTag)],
      ["ahead", true, liveTag === null ? undefined : WORK_PLACE_WORDS.ahead(2, liveTag)],
      ["building", true, WORK_PLACE_WORDS.building],
      ["failed", false, undefined],
      ["none", false, WORK_PLACE_WORDS.none],
      [undefined, false, undefined],
    ] as const) {
      for (const target of [address, undefined]) {
        expect(workPlace({ kind: "stage", stage, liveTag, carries: 2, address: target })).toEqual(
          picture && target !== undefined
            ? { kind: "picture", address: target, words }
            : { kind: "quiet", words },
        );
      }
    }
  }
  expect(workPlace({ kind: "live", live: false, address })).toBeNull();
  expect(workPlace({ kind: "work", view: { kind: "empty" } })?.kind).toBe("quiet");
});
