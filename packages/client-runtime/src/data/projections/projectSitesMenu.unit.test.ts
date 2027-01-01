/** The menu's word for each state of a project's places, read from the platform's and HQ's own facts. */
import { expect, it } from "vite-plus/test";

import { applicationPlaceFacts } from "./place/placeLine.ts";
import { applicationSites } from "./project/projectSites.ts";

const AT = "2026-11-23T10:00:00.000Z";
const version = { name: "v1", label: "v1" };
const platform = (status: string, project = "ACTIVE") => ({
  status: project,
  services: { deployedAt: AT, statuses: [{ hostname: "app", status, runtime: true }] },
  addresses: [],
});
const PLATFORM = {
  up: platform("ACTIVE"),
  down: platform("FAILED"),
  stopped: platform("ACTIVE", "STOPPED"),
};
const git = (standing: string, blocked = false) => ({
  standing,
  blocked,
  line: "",
  repositories: [],
});
const lacks = (restarting: boolean) => ({
  missing: [{ id: "x", key: "SMTP", scope: "shared", holder: null, readers: ["app"] }],
  restarting,
});

interface Places {
  /** Production's flow kind; `git` for one a push deploys. */
  readonly production?: string;
  readonly productionGit?: object;
  readonly productionPlatform?: keyof typeof PLATFORM;
  /** How its last release ended, as HQ says. */
  readonly ended?: true | "not-known";
  readonly stage?: object;
  readonly stagePlatform?: keyof typeof PLATFORM;
  /** The state of the deploy a merged change asked of the Stage. */
  readonly merge?: "failed" | "building";
}
type Key = "works" | "refused" | "missing";

/** The menu's tag of an application, from the facts, with every place's deploy key as `key` says. */
function menu(places: Places, key: Key = "works"): string | undefined {
  const { production = "live" } = places;
  const prod = {
    id: "prod",
    name: "Production",
    state:
      { empty: "empty", releasing: "deploying", deploying: "deploying" }[production] ?? "deployed",
    ...(production === "empty" ? {} : { version, served: version }),
    addresses: [],
    ...(places.productionGit === undefined ? {} : { git: places.productionGit }),
  };
  const stage = {
    id: "qa",
    name: "Stage",
    state: "deployed",
    version,
    served: version,
    addresses: [],
    ...places.stage,
  };
  const flow = {
    production: { kind: production, stop: prod, line: "", tag: "v2" },
    stages: [stage],
    creatingStages: [],
    main: { notLive: 0, notLiveAtLeast: false },
  } as never;
  const itemOf = (id: string) =>
    PLATFORM[(id === "prod" ? places.productionPlatform : places.stagePlatform) ?? "up"] as never;
  const environment = (id: string, tier: string) => ({
    id,
    tier,
    keyHeld: key !== "missing",
    keyInvalid: key === "refused",
    services: [],
  });
  const lines = applicationPlaceFacts({
    flow,
    itemOf,
    nameOf: ({ name }: { readonly name: string }) => name,
    deploymentOf: () => undefined,
    releases: {
      releasesRead: "answered",
      releases: [],
      environmentInputs: [environment("prod", "production"), environment("qa", "stage")],
    },
    releaseFailed: places.ended ?? false,
    productionBeingMade: false,
    untold: [],
  } as never);
  const { tag } = applicationSites({
    flow,
    lines,
    itemOf,
    buildingOf: () => production === "releasing" || production === "deploying",
    jobsOf: () =>
      places.merge === undefined
        ? []
        : ([
            {
              id: "m",
              kind: "deploy",
              service: "app",
              sha: null,
              state: places.merge,
              cause: "merge",
              ref: "2".repeat(40),
              reason: null,
              at: AT,
              endedAt: places.merge === "failed" ? AT : null,
              change: { number: 7, title: "Show notes" },
            },
          ] as never),
    setup: [],
    releasing: false,
    removing: [],
  });
  return tag === undefined ? undefined : `${tag.tone} ${tag.quiet ? "quiet " : ""}${tag.word}`;
}

const KEYS: ReadonlyArray<Key> = ["works", "refused", "missing"];

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | ...(releaseEnded === undefined ? {} : { releaseEnded }), → ...(prodChip?.state === "failed" && releaseEnded !== undefined ? { releaseEnded } : {}),
it("PJ-MENU-RELEASE-KEY: The menu says how Production's last release ended while its deploy key is refused too; breaks: a refused key hides a failed release from the menu", () => {
  expect(menu({ ended: true }, "refused")).toBe("amber Release failed");
  expect(menu({ ended: "not-known" }, "refused")).toBe("amber Deploy status unknown");
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | return jobs.length === 0 ? [] → return jobs.length === 0 || placeOf(stop)?.chip.state !== "ok" ? []
it("PJ-MENU-CHANGE-KEY: The menu names the change a Stage did not take while the Stage's deploy key is refused or the Stage is down; breaks: the Stage's worst word hides from the menu that a merged change never reached it", () => {
  const took = 'amber Stage did not take "Show notes"';
  expect(menu({ merge: "failed" }, "refused")).toBe(took);
  expect(menu({ merge: "failed", stagePlatform: "down" })).toBe(took);
});

// witness: packages/client-runtime/src/data/projections/project/projectSites.ts | tagOf("amber", "Push needs attention" → tagOf("amber", "Push failed"
it("PJ-MENU-SAME: The menu keeps its one word for every state of a project's places, and a deploy key that is missing or refused changes none of them; breaks: the menu says something new, or falls silent, because a place's own word changed", () => {
  const noted: ReadonlyArray<readonly [Places, string | undefined]> = [
    [{}, undefined],
    [{ production: "empty" }, undefined],
    [{ production: "checking" }, undefined],
    [{ production: "deploy-failed" }, undefined],
    [{ productionPlatform: "stopped" }, undefined],
    [{ productionPlatform: "stopped", ended: true }, undefined],
    [{ productionPlatform: "down" }, "red Down"],
    [{ productionPlatform: "down", ended: true }, "red Down"],
    [{ production: "releasing", productionPlatform: "down" }, "red Down"],
    [{ ended: true }, "amber Release failed"],
    [{ ended: "not-known" }, "amber Deploy status unknown"],
    [{ production: "releasing" }, "busy Releasing"],
    [{ production: "releasing", ended: true }, "busy Releasing"],
    [{ production: "deploying" }, "busy Deploying"],
    [{ production: "pushed", productionGit: git("refused", true) }, "amber Push needs attention"],
    [{ production: "pushed", productionGit: git("partly") }, "amber Push needs attention"],
    [{ production: "pushed", productionGit: git("pushed", true) }, "amber Push needs attention"],
    [{ production: "pushed", productionGit: git("pushing", true) }, "busy Pushing"],
    [{ production: "pushed", productionGit: git("pushed") }, undefined],
    [{ stage: { state: "failed" } }, undefined],
    [{ stage: { state: "empty", version: undefined, served: undefined } }, undefined],
    [{ stagePlatform: "down" }, undefined],
    [{ stagePlatform: "stopped" }, undefined],
    [{ stage: { lacks: lacks(false) } }, "amber Missing a value"],
    [{ stage: { lacks: lacks(false) }, merge: "failed" }, "amber Missing a value"],
    [{ stage: { lacks: lacks(true) } }, "busy Restarting"],
    [
      { stage: { state: "empty", beingMade: { step: "adding the app", at: 1 } } },
      "busy quiet Being created",
    ],
    [{ merge: "failed" }, 'amber Stage did not take "Show notes"'],
    [{ merge: "failed", ended: true }, 'amber Stage did not take "Show notes"'],
    [{ merge: "building" }, "busy Deploying on Stage"],
  ];
  for (const [places, word] of noted)
    for (const key of KEYS) expect(menu(places, key), JSON.stringify([key, places])).toBe(word);
});
