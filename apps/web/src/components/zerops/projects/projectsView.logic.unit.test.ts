import { makeAccountStore, needsYou } from "@t3tools/client-runtime/data";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { projectEvidence, projectFixtureOrg } from "~/design/project-page.fixtures";
import { viewerWaits } from "~/zerops/useNeedsYou";

import {
  groupFlowInputOf,
  overviewDoor,
  overviewFilterTabs,
  parseProjectsSearch,
  standsOnCard,
} from "./projectsView.logic";

type Input = Parameters<typeof groupFlowInputOf>[0];

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts |       ) !== index →       ) !== index && false
it("ARR-DEVSTAGE-ONE-CARD: a Stage with its own Mate, listed as the Mate and again as the Stage HQ records, is one Mate of its project; breaks: the project's Mates show the Stage's Mate twice and count it twice", () => {
  const mate = { name: "Stage", waiting: false, talked: false };
  const facts = { hostnames: [], routes: [], pools: [] };
  const members = [
    { ...facts, projectId: "tim", mate: { ...mate, name: "Tim" } },
    { ...facts, projectId: "stage-mate", mate },
    { ...facts, projectId: "stage-mate", mate },
  ];
  const input = groupFlowInputOf({
    groupId: "app",
    members,
    flow: { mateTier: undefined },
    pending: [],
  } as unknown as Input);
  expect(input.mates.map(({ projectId }) => projectId)).toEqual(["tim", "stage-mate"]);
});

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts |   return waiting !== null && waiting > 0 ? { show: "waiting" } : {}; →   return {};
it("ARR-OVERVIEWDOOR: Overview's door, the menu's grid with its count on the corner, opens Overview on Needs you while anything waits on the viewer and on All when nothing does; breaks: pressing the grid with 12 on it opens All, and the 12 things are not what the page shows", () => {
  expect(parseProjectsSearch({ ...overviewDoor(12) })).toEqual({ show: "waiting" });
  expect(parseProjectsSearch({ ...overviewDoor(0) })).toEqual({});
  expect(parseProjectsSearch({ ...overviewDoor(null) })).toEqual({});
});

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts | count: counted(input.waiting), → count: counted(input.working),
it("ARR-WAITSTAB: Overview keeps an open Needs you filter without a number until it can show the menu count", () => {
  const tab = (waiting: number | null) =>
    overviewFilterTabs({ waiting, working: 2, mine: 0, ownsMates: false, show: "waiting" }).find(
      (filter) => filter.show === "waiting",
    );
  expect(tab(null)).toMatchObject({ count: undefined });
  expect(tab(1)).toMatchObject({ count: 1 });
  expect(tab(0)).toMatchObject({ count: undefined });
});

// witness: apps/web/src/zerops/useNeedsYou.ts | needs?.count == null ? null : list.count → list.count
it("ARR-COUNTWAITS: The menu and Overview count zero only after HQ lists everything that waits", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  try {
    const source = store.data.project(needsYou, projectFixtureOrg);
    const count = () => viewerWaits(registry.get(source), []).count;
    expect(count()).toBeNull();
    const evidence = projectEvidence({ apps: [] });
    for (const input of evidence.account!.commits) store.dispatch(input);
    expect(count()).toBe(0);
  } finally {
    store.close();
    registry.dispose();
  }
});

// witness: apps/web/src/components/zerops/projects/projectsView.logic.ts | return mates > 0 || waits > 0; → return mates > 0;
it("ARR-WAITINGPROJECT: a project without a Mate stands on a card while something in it waits on the viewer, and as a line otherwise; breaks: a colleague asks for access to the Stage of a project with no Mate, Needs you counts it, and no row says what waits", () => {
  expect(standsOnCard(0, 1)).toBe(true);
  expect(standsOnCard(0, 0)).toBe(false);
  expect(standsOnCard(1, 0)).toBe(true);
});
