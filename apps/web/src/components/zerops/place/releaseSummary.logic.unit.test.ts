import { expect, it } from "vite-plus/test";

import { makersOf, nextReleaseSummary } from "./releaseSummary.logic";

const by = (...mates: ReadonlyArray<string | undefined>) =>
  mates.map((mateProjectId) => ({ mateProjectId }));

// witness: apps/web/src/components/zerops/place/releaseSummary.logic.ts | ? PLACE_STATE_WORDS.notLive → ? RELEASE_SUMMARY_WORDS.same
it("PDR-RELEASESUM: A place row sums the next release up as how many changes and each Mate who made one once, named by the version its slide makes or, while that is unread, First release before anything is live, and with nothing waiting says Not live yet before anything is live and Same as Live after; breaks: a project with nothing live claims its Stage runs the same as Live", () => {
  const live = { kind: "ahead", live: "v0.1.22", count: 3 } as const;
  const cases = [
    [{ standing: undefined, carries: [], tag: undefined }, { kind: "reading" }],
    [
      { standing: { kind: "same", live: "v0.1.22" }, carries: [], tag: undefined },
      { kind: "idle", words: "Same as Live" },
    ],
    [
      { standing: { kind: "first", count: 0 }, carries: [], tag: undefined },
      { kind: "idle", words: "Not live yet" },
    ],
    [
      { standing: live, carries: by("axel", "willa", "axel", undefined), tag: "v0.1.23" },
      { kind: "waits", name: "Release v0.1.23", count: 4, makers: [] },
    ],
    [
      { standing: live, carries: by("axel", "willa", "axel"), tag: undefined },
      { kind: "waits", name: "Release", count: 3, makers: ["axel", "willa"] },
    ],
    [
      { standing: { kind: "first", count: 2 }, carries: by("axel", "axel"), tag: undefined },
      { kind: "waits", name: "First release", count: 2, makers: ["axel"] },
    ],
    [
      { standing: { kind: "first", count: 2 }, carries: by("axel"), tag: "v0.1.0" },
      { kind: "waits", name: "Release v0.1.0", count: 1, makers: ["axel"] },
    ],
    [
      { standing: { kind: "ahead", live: "v0.1.22", count: 5 }, carries: [], tag: undefined },
      { kind: "waits", name: "Release", count: 5, makers: [] },
    ],
  ] as const;
  for (const [input, expected] of cases) expect(nextReleaseSummary(input)).toEqual(expected);
});

// witness: apps/web/src/components/zerops/place/releaseSummary.logic.ts |   if (makers.some((maker) => maker === undefined)) return []; →   if (makers.every((maker) => maker === undefined)) return [];
it("PDR-MAKERS: A release's makers are each Mate who made one of its changes once, so N changes never have more than N faces, and none at all where any change's maker is unknown; breaks: a release of one change shows three faces, or a release shows two of its three makers as if they were all", () => {
  const cases = [
    [by("axel"), ["axel"]],
    [by("axel", "willa", "axel"), ["axel", "willa"]],
    [by("axel", "willa", "juno", "odin"), ["axel", "willa", "juno", "odin"]],
    [by("axel", undefined, "willa"), []],
    [by(undefined), []],
    [by(), []],
  ] as const;
  for (const [changes, makers] of cases) {
    expect(makersOf(changes)).toEqual(makers);
    expect(makersOf(changes).length).toBeLessThanOrEqual(changes.length);
  }
});
