import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { nextReleaseLinksOf } from "./work/index.ts";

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

/** What the next release's links say for a Mate (`mateProjectId`) or the project page (`null`). */
const shown = (
  store: ReturnType<typeof makeAccountStore>,
  registry: AtomRegistry.AtomRegistry,
  mateProjectId: string | null,
) => {
  const { where } = registry.get(
    store.data.project(nextReleaseLinksOf, {
      orgId,
      appId: "shop",
      mateProjectId,
      viewer: undefined,
    }),
  );
  return where.kind === "stage"
    ? ["stage", where.projectId]
    : [
        "mates",
        where.reading,
        where.mates.map(({ name, sites }) => [name, sites?.changed.map((part) => part.name)]),
      ];
};

// witness: packages/client-runtime/src/data/projections/work/index.ts | if (!(read.fact("mateParts", projectId).kind === "unknown" && whole)) reading = true; → reading = true;
it("PJ-MATEMAINREAD: A Mate's part of the next release is reading only while HQ's runs reports may still come; once its list is whole, a Mate it names no main's preview for has none yet; breaks: a Mate's Sites stay loading for good, or say nothing is merged before HQ's list came", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  expect(shown(store, registry, "lark")).toEqual(["mates", true, []]);
  seedHqNavigation(store, orgId, { structure: { apps: [], ungrouped: [lark] } });
  expect([shown(store, registry, "lark"), shown(store, registry, "wren")]).toEqual([
    ["mates", false, [["", ["app"]]]],
    ["mates", false, []],
  ]);
});

// witness: packages/client-runtime/src/data/families/hqMateDetail.ts | if (parts.kind === "known" && parts.value.runs !== undefined) → if (parts.kind === "known")
it("PJ-MATERUNSDETAIL: A Mate navigation lists without its runs (wire 8 leaves them to its mate-detail) is reading until its detail answers, never a Mate that runs nothing; breaks: its Sites say nothing is merged while its runs are not read yet", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const withoutRuns = { ...lark, mate: { face: "" } };
  seedHqNavigation(store, orgId, { structure: { apps: [], ungrouped: [withoutRuns] } });
  expect(shown(store, registry, "lark")).toEqual(["mates", true, []]);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts | if (stage !== undefined) { → if (stage === undefined) {
it("PJ-NEXTWHERE: The next release opens on the project's Stage that follows main wherever it has one, for each of its Mates and its page alike, and on each Mate's main's previews only where it has none, every such Mate by its name on the project page; breaks: a Mate's links open its own main's preview while the project's Stage runs what goes out next, or a project without a Stage hides whose copy a link opens", () => {
  const seeded = (stage: boolean) => {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    const wren = { ...lark, projectId: "wren", name: "Wren" };
    seedHqNavigation(store, orgId, {
      structure: {
        apps: [
          {
            id: "shop",
            name: "Shop",
            projects: [lark, wren].map((mate) => ({ ...mate, kind: "mate" as const })),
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
    return [shown(store, registry, "lark"), shown(store, registry, null)];
  };
  expect(seeded(true)).toEqual([
    ["stage", "shop-stage"],
    ["stage", "shop-stage"],
  ]);
  expect(seeded(false)).toEqual([
    ["mates", false, [["Lark", ["app"]]]],
    [
      "mates",
      false,
      [
        ["Lark", ["app"]],
        ["Wren", ["app"]],
      ],
    ],
  ]);
});
