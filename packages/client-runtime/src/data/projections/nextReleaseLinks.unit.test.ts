import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { liveProjects } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { makeAccountStore } from "../store.ts";
import { mateMainPreviewOf, nextReleaseLinksOf } from "./work/index.ts";

const orgId = "org";
const main = {
  slot: "main",
  repo: "app",
  part: "appstage",
  host: "appstage",
  commit: null,
  address: "https://appstage-a001-3000.prg1.zerops.app",
  state: "running",
} as const;
const lark = {
  projectId: "lark",
  name: "Lark",
  mate: { face: "", runs: { at: "", runs: [main] } },
};

/** Where the next release runs, as the project page and the release's sheet read it. */
const shown = (store: ReturnType<typeof makeAccountStore>, registry: AtomRegistry.AtomRegistry) => {
  const { where } = registry.get(
    store.data.project(nextReleaseLinksOf, { orgId, appId: "shop", viewer: undefined }),
  );
  return where.kind === "stage" ? ["stage", where.projectId] : ["none", where.reading];
};

/** A Mate's main preview: whether it is still reading, and the parts its tiles open. */
const mainPreview = (
  store: ReturnType<typeof makeAccountStore>,
  registry: AtomRegistry.AtomRegistry,
  mateProjectId: string,
) => {
  const { standing, sites } = registry.get(
    store.data.project(mateMainPreviewOf, { orgId, appId: "shop", mateProjectId }),
  );
  return [standing === "reading", sites?.changed.map((part) => part.name) ?? []];
};

// witness: packages/client-runtime/src/data/projections/work/index.ts |         read.coverage(matePartsScope(orgId)) === "complete" →         false
it("PJ-MATEMAINREAD: A Mate's main preview is reading only while HQ's runs reports may still come; once its list is whole, a Mate it names no main's preview for has none yet; breaks: a Mate's main preview stays loading for good, or says nothing is merged before HQ's list came", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  expect(mainPreview(store, registry, "lark")).toEqual([true, []]);
  seedHqNavigation(store, orgId, { structure: { apps: [], ungrouped: [lark] } });
  expect([mainPreview(store, registry, "lark"), mainPreview(store, registry, "wren")]).toEqual([
    [false, ["app"]],
    [false, []],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts |         ? hqVerb(offers.edit) →         ? "offered"
it("PJ-MATEMAINWRITER: A held Mate's main preview offers its Update to whoever may edit the Mate's record alone, held while their roles are not read; breaks: a colleague who may only work in the Mate's project presses Update and HQ refuses it", () => {
  const offered = (role?: string) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    for (const input of [
      ...liveProjects(orgId, [{ id: "lark" }]),
      ...(role === undefined ? [] : membershipInputs(role)),
    ])
      store.dispatch(input);
    const stage = { follows: false, may: ["follow", "update"], behind: true };
    const held = { ...lark, mate: { ...lark.mate, stage } };
    seedHqNavigation(store, orgId, { structure: { apps: [], ungrouped: [held] } });
    return registry.get(
      store.data.project(mateMainPreviewOf, { orgId, appId: "shop", mateProjectId: "lark" }),
    ).update;
  };
  expect([offered("ADMIN"), offered("BASIC_USER"), offered()]).toEqual(["offered", "no", "held"]);
});

// witness: packages/client-runtime/src/data/families/hqMateDetail.ts |   return { known: false }; → return { known: true, runs: undefined };
it("PJ-MATERUNSDETAIL: A Mate navigation lists without its runs (wire 8 leaves them to its mate-detail) has a main preview still reading until its detail answers, never one that runs nothing; breaks: its main preview says nothing merged yet before its runs are read", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const withoutRuns = { ...lark, mate: { face: "" } };
  seedHqNavigation(store, orgId, { structure: { apps: [], ungrouped: [withoutRuns] } });
  expect(mainPreview(store, registry, "lark")).toEqual([true, []]);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts | where: { kind: "none", reading: environments.environments === undefined }, → where: { kind: "none", reading: false },
it("PJ-NEXTWHERE: The next release runs on the project's Stage that follows main wherever it has one, and nowhere where it has none, which is said only once HQ told its places; breaks: a project with a Stage offers to add one, or one whose places are not read yet offers Add stage", () => {
  const seeded = (stage: boolean | undefined) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    if (stage === undefined) return shown(store, registry);
    seedHqNavigation(store, orgId, {
      structure: {
        apps: [
          {
            id: "shop",
            name: "Shop",
            projects: [{ ...lark, kind: "mate" as const }],
            environments: stage
              ? [
                  {
                    name: "stage",
                    tier: "stage",
                    id: HqEnvironmentId.make("env-stage"),
                    target: { kind: "zerops", projectId: ProjectId.make("shop-stage") },
                    sources: ["main"],
                    order: 1,
                    keyHeld: true,
                    keyInvalid: false,
                    jobs: [],
                    release: null,
                    birth: null,
                  },
                ]
              : [],
          },
        ],
        ungrouped: [],
      },
    });
    return shown(store, registry);
  };
  expect([seeded(true), seeded(false), seeded(undefined)]).toEqual([
    ["stage", "shop-stage"],
    ["none", false],
    ["none", true],
  ]);
});
