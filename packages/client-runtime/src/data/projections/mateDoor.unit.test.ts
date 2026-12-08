import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import type { ZeropsCandidateGroup } from "../../zerops/candidates.ts";
import { MENU_LOADING, type MenuGroup, type MenuMate } from "./menuTree.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { makeAccountStore } from "../store.ts";
import { mateRow, mateUps, readerReach } from "./mate/index.ts";
import { mateAwake } from "./mate/mateUp.ts";
import { projectMatesOf } from "./mate/projectMates.ts";

const theo: MenuMate = {
  kind: "mate",
  key: "theo",
  projectId: "theo",
  bornAt: undefined,
  birth: null,
  intent: undefined,
  placement: { mate: {}, appId: "orchard" },
  visibility: "open",
};

const coming: MenuMate = {
  ...theo,
  key: "birth",
  projectId: null,
  bornAt: "2026-11-01T10:00:00.000Z",
  birth: {
    id: "birth",
    face: "",
    startedAt: "2026-11-01T10:00:00.000Z",
    projectId: null,
    operation: {
      kind: "birth",
      phase: "accepted",
      at: "2026-11-01T10:00:00.000Z",
      acceptedAt: "2026-11-01T10:00:00.000Z",
    },
    state: "running",
    offers: [],
  },
  placement: null,
  visibility: "unknown",
};

function group(id: string, members: ReadonlyArray<MenuMate>): MenuGroup {
  return { id, name: undefined, createdAt: undefined, hiddenEnvironments: [], members };
}

// witness: packages/client-runtime/src/data/projections/mate/projectMates.ts | automated: (member.placement?.mate?.automated ?? member.intent?.automated) === true, → automated: member.placement?.mate?.automated === true,
it("PJ+1: A project's Mates are HQ's list in HQ's order, a Mate still being made included, and its automated Mates are members, marked by HQ's mark or their birth's plan; breaks: an automated Mate being made reads as a person's", () => {
  const auto: MenuMate = {
    ...theo,
    key: "auto",
    projectId: "auto",
    placement: { mate: { automated: true }, appId: "orchard" },
  };
  const comingAuto: MenuMate = {
    ...coming,
    key: "birth-auto",
    intent: {
      projectName: "auto",
      recipe: { kind: "none" },
      agents: ["claude-code"],
      standUp: false,
      automated: true,
      placement: { role: "dev", name: "auto", chief: false },
      location: null,
      userRoles: [],
    },
  };
  const tree = {
    ...MENU_LOADING,
    state: "known" as const,
    groups: [
      group("elsewhere", [{ ...theo, key: "fern", projectId: "fern" }]),
      group("orchard", [coming, comingAuto, theo, auto]),
    ],
  };

  expect(projectMatesOf(tree, "orchard")?.map(({ key, automated }) => [key, automated])).toEqual([
    ["birth", false],
    ["birth-auto", true],
    ["theo", false],
    ["auto", true],
  ]);
  expect(projectMatesOf(MENU_LOADING, "orchard")).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/mate/mateUp.ts | return (container !== undefined && candidateContainerRuns(container)) || hqLinked; → return container !== undefined ? candidateContainerRuns(container) : hqLinked;
it("PJ+2: A Mate whose container runs is up, whichever of HQ, Zerops or this tab says so; breaks: a Mate HQ holds linked reads stopped because Zerops still lists its container as unavailable", () => {
  const rows: ReadonlyArray<
    readonly [{ readonly group: ZeropsCandidateGroup } | undefined, boolean, boolean]
  > = [
    [{ group: "connected" }, false, true],
    [{ group: "ready" }, false, true],
    [{ group: "unavailable" }, true, true],
    [undefined, true, true],
    [{ group: "unavailable" }, false, false],
    [undefined, false, false],
  ];
  for (const [container, hqLinked, up] of rows) {
    expect(mateAwake(container, hqLinked)).toBe(up);
  }
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | doors: mateDoors(person?.entry, person?.role), → doors: mateDoors(person?.entry, undefined),
it("PJ+4: What the reader may do on a Mate is decided from HQ's entry and role, the standing the Mate's own gate reads, and nothing is decided while HQ has not said; breaks: a Basic-user colleague HQ lets watch loses the Restart Zerops gives them, or a watcher is offered the operator's verbs", () => {
  const cases = [
    ["operates", "BASIC_USER", { read: true, work: true, administer: true, operate: true }],
    ["watches", "BASIC_USER", { read: true, work: true, administer: true, operate: false }],
    ["watches", "READ_ONLY", { read: true, work: false, administer: false, operate: false }],
  ] as const;
  for (const [entry, role, doors] of cases) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    seedHqNavigation(store, "org", {
      structure: { apps: [], ungrouped: [{ projectId: "m", name: "M", mate: { face: "" } }] },
      person: { mine: false, ownerUserId: null, waitsOnViewer: false, unseen: null, entry, role },
    });
    expect(registry.get(store.data.project(readerReach, { orgId: "org", projectId: "m" }))).toEqual(
      {
        said: true,
        doors,
        conversation: { read: true, live: true, write: entry === "operates" },
      },
    );
    expect(
      registry.get(store.data.project(readerReach, { orgId: "org", projectId: "elsewhere" })).said,
    ).toBe(false);
    registry.dispose();
  }
});

// witness: packages/client-runtime/src/data/projections/mate/index.ts | [...ids].map((projectId) => [projectId, mateRow.derive(read, { orgId, projectId }).up]), → [...ids].map((projectId) => [projectId, false]),
it("PJ+5: The menu and the projects page read each Mate's up from its row, so the same Mate reads the same state on every surface; breaks: a Mate HQ holds linked reads up on its Mates row and stopped in the menu", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const presence = (online: boolean) =>
    ({ presence: { online, since: "2026-12-08T10:00:00Z", overview: "none" } }) as const;
  seedHqNavigation(store, "org", {
    structure: {
      apps: [],
      ungrouped: [
        { projectId: "linked", name: "Linked", mate: { face: "" } },
        { projectId: "away", name: "Away", mate: { face: "" } },
      ],
    },
    mates: { linked: presence(true), away: presence(false) },
  });
  const ups = registry.get(store.data.project(mateUps, "org"));
  expect(ups).toEqual({ linked: true, away: false });
  for (const projectId of ["linked", "away"]) {
    expect(ups[projectId]).toBe(
      registry.get(store.data.project(mateRow, { orgId: "org", projectId })).up,
    );
  }
  registry.dispose();
});
