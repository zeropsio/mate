import {
  accountReadsAtom,
  makeAccountStore,
  MENU_LOADING,
  menuTree,
  type MenuTree,
} from "@t3tools/client-runtime/data";
import {
  fixtureOrganization,
  liveProjects,
  membershipInputs,
  ORG,
  seedHqNavigation,
} from "@t3tools/client-runtime/data/fixtures";
import { heldCandidates, type CandidateRow } from "@t3tools/client-runtime/zerops/projections";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mateRowsAtom } from "../../state/zerops";
import { menuDraw, menuRowsAtom } from "../../zerops/menuRows";
import { hqOutage } from "../../zerops/hqNavigation.tsx";
import { menuRows } from "../../zerops/zeropsMenu.logic.ts";

const row = (id: string): CandidateRow => ({
  key: id,
  project: { id, name: id, status: "ACTIVE" },
  group: "connected",
  presence: "known",
});

const NOTHING: ReadonlySet<string> = new Set();
const EVERY_MATE = () => true;

// witness: apps/web/src/zerops/menuRows.ts | menu.groups.length > 0 → (complete && menu.groups.length > 0)
it("MN-GROUP-FIRST: The menu shows a project with only a hidden Production as soon as HQ lists it, whichever list arrives first", () => {
  for (const hqFirst of [true, false]) {
    const registry = AtomRegistry.make();
    const store = makeAccountStore(registry);
    registry.set(accountReadsAtom, {
      data: store.data,
      organization: fixtureOrganization(ORG),
      demandDetail: () => () => {},
      renewHeld: () => {},
    });
    for (const input of membershipInputs("READ_ONLY")) store.dispatch(input);
    const platform = () => {
      for (const input of liveProjects(ORG, [])) store.dispatch(input);
    };
    const draw = (reading: boolean) => {
      const held = heldCandidates(registry.get(mateRowsAtom));
      const { tree, rows } = registry.get(menuRowsAtom(ORG, held.rows));
      return menuDraw(tree, { candidates: rows, complete: held.complete, reading });
    };
    if (!hqFirst) platform();
    expect(draw(true).word).toBe("loading");
    seedHqNavigation(store, ORG, {
      structure: {
        apps: [
          {
            id: "app",
            name: "Shop",
            projects: [],
            contents: { empty: false, deletingProjectIds: [] },
            hiddenEnvironments: [{ id: "production", tier: "production" }],
          },
        ],
        ungrouped: [],
      },
    });
    expect(draw(true)).toMatchObject({
      word: "rows",
      menu: { state: "known", groups: [{ id: "app", name: "Shop", members: [] }] },
      candidates: [],
      complete: !hqFirst,
    });
    if (hqFirst) {
      expect(draw(false).word).toBe("rows");
      platform();
      expect(draw(true)).toMatchObject({ word: "rows", complete: true });
    }
    registry.dispose();
  }
});

// witness: apps/web/src/zerops/menuRows.ts | menu.ungrouped.length > 0 → menu.ungrouped.some((member) => member.placement !== null)
it("MN-LOOSE-BIRTH: The menu shows an ungrouped Mate before its birth has a project, even with no other rows", () => {
  const at = "2026-11-01T10:00:00.000Z";
  const menu: MenuTree = {
    ...MENU_LOADING,
    state: "known",
    ungrouped: [
      {
        kind: "mate",
        key: "birth",
        name: "Mate",
        bornAt: at,
        projectId: null,
        placement: null,
        intent: undefined,
        visibility: "unknown",
        automated: false,
        birth: {
          id: "birth",
          face: "",
          startedAt: at,
          state: "running",
          operation: { kind: "birth", phase: "accepted", at, acceptedAt: at },
          offers: [],
        },
      },
    ],
  };
  for (const complete of [false, true])
    expect(menuDraw(menu, { candidates: [], complete, reading: true }).word).toBe("rows");
});

// witness: apps/web/src/zerops/menuRows.ts | showPlatformProjects && candidates.some(platformOnly) → complete && showPlatformProjects && candidates.some(platformOnly)
it("MN-MENU-PLATFORM: A Platform project that the viewer asked to see replaces loading rows while other projects load", () => {
  const project = row("plain");
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  for (const input of liveProjects(ORG, [{ id: project.project.id }])) store.dispatch(input);
  seedHqNavigation(store, ORG, {});
  const menu = registry.get(store.data.project(menuTree, ORG));
  const draw = (showPlatformProjects: boolean, complete: boolean) =>
    menuDraw(menu, { candidates: [project], complete, reading: true, showPlatformProjects });
  expect(draw(true, false).word).toBe("rows");
  expect(draw(false, false).word).toBe("loading");
  expect(draw(false, true).word).toBe("no-mate");
  registry.dispose();
});

// witness: apps/web/src/zerops/menuRows.ts | word === "rows" ? whole : complete → complete
it("MN-MENU-KEPT: Rows kept from HQ stay whole when it refuses a later read, though it can't say there are none; breaks: the menu loses its headline over rows that still stand", () => {
  const menu: MenuTree = { ...MENU_LOADING, state: "known" };
  const kept = row("ada");
  const hq = { appId: "bakery", appName: "Bakery", kind: "mate", mate: {} } as const;
  const drawn = (candidates: ReadonlyArray<CandidateRow>) =>
    menuDraw(menu, { candidates, complete: true, reading: true });
  expect(drawn([{ ...kept, project: { ...kept.project, hq } }])).toMatchObject({
    word: "rows",
    complete: true,
  });
  expect(drawn([])).toMatchObject({ word: "not-known", complete: false });
});

// witness: apps/web/src/zerops/menuRows.ts | reading && notice === null → reading
it("MN-MENU-UNREAD: With no rows yet, the menu shows a listing notice in place of loading rows", () => {
  const reading = { candidates: [], complete: false, reading: true };
  const notice = {
    region: "message",
    message: { text: "Offline", afterMs: 0, tone: "notice" },
    affordance: null,
  } as const;
  expect(menuDraw(MENU_LOADING, { ...reading, notice })).toMatchObject({
    word: "not-known",
    notice,
  });
});

// witness: apps/web/src/zerops/zeropsMenu.logic.ts | ...input.placed, → ...input.placed.filter((row) => candidates.some((listed) => listed.project.id === row.project.id)),
it("MN16: The menu draws HQ's members at HQ's first navigation answer while the roster is still unread; breaks: the menu waits on Zerops' slowest read", () => {
  const rows = menuRows({
    state: "known",
    placed: [row("ada"), row("bea")],
    candidates: [],
    platform: NOTHING,
    listedMate: EVERY_MATE,
    gone: NOTHING,
  });
  expect(rows?.map((drawn) => drawn.project.id)).toEqual(["ada", "bea"]);
});

// witness: apps/web/src/zerops/zeropsMenu.logic.ts | return []; → return candidates;
it("MN17: On a cold load with HQ unreachable the menu draws no project rows and says HQ is unreachable; breaks: Platform projects are drawn as if they were the person's whole menu", () => {
  const roster = [row("ada"), row("plain")];
  const rows = menuRows({
    state: "unreachable",
    placed: [],
    candidates: roster,
    platform: new Set(["plain"]),
    listedMate: EVERY_MATE,
    gone: NOTHING,
  });
  expect(rows).toEqual([]);
  expect(
    menuDraw(
      { ...MENU_LOADING, state: "unreachable" },
      { candidates: rows ?? [], complete: true, reading: true },
    ).word,
  ).toBe("not-known");
  const said = hqOutage(
    {
      link: { kind: "unreachable", since: null },
      refusal: null,
      retrying: true,
      capped: false,
      slow: false,
      structure: null,
    },
    "unreachable",
    "locale",
    Date.parse("2026-11-21T10:00:00.000Z"),
  );
  expect(said?.kind).toBe("unavailable");
});

// witness: apps/web/src/zerops/hqNavigation.tsx | if (navigation.slow) return → if (navigation.slow && !read) return
it("MN-KEPT-SLOW: Over what the menu kept of an organization, HQ slow to answer again is said; breaks: a person reads rows up to fifteen minutes old as HQ's word of now", () => {
  const said = hqOutage(
    {
      link: { kind: "live" },
      refusal: null,
      retrying: false,
      capped: false,
      slow: true,
      structure: {},
    },
    "known",
    "locale",
    Date.parse("2026-11-21T10:00:00.000Z"),
  );
  expect(said?.kind).toBe("slow");
});
