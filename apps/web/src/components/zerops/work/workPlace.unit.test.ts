import { WORK_PLACE_WORDS, type AppAddress } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { mergedStageStanding } from "./mergedTab.logic";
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

// witness: apps/web/src/components/zerops/work/mergedTab.logic.ts | if (releaseRunBy([production], running) === liveTag) return "same"; → if (releaseRunBy([production], running) === liveTag) return "ahead";
it("WK85: Stage matches Production when its running deploys match the commits in the live release", () => {
  const web = "a".repeat(40);
  const api = "b".repeat(40);
  const release = {
    tag: "v1.0.0",
    verdict: "approved",
    entries: [
      { service: "web", commit: web },
      { service: "api", commit: api },
    ],
  } as const;
  const service = (hostname: string, sha: string) => {
    const job = {
      id: hostname,
      kind: "deploy",
      service: hostname,
      sha,
      ref: sha,
      state: "live",
      cause: "merge",
      reason: null,
      appVersionId: null,
      processId: null,
      requestedBy: null,
      at: "2026-02-19T10:00:00Z",
      endedAt: "2026-02-19T10:01:00Z",
      supersededBy: null,
    } as const;
    return { hostname, deploy: { latest: job, live: job } };
  };
  const stage = { services: [service("web", web), service("api", api)] };
  const read = { stage, liveTag: release.tag, releases: [release] };
  expect(mergedStageStanding(read)).toBe("same");
  expect(mergedStageStanding({ ...read, releases: [] })).toBeUndefined();
  expect(
    mergedStageStanding({ ...read, stage: { services: [service("web", web)] } }),
  ).toBeUndefined();
  expect(
    mergedStageStanding({
      ...read,
      stage: { services: [service("web", "c".repeat(40)), service("api", api)] },
    }),
  ).toBe("ahead");
});
