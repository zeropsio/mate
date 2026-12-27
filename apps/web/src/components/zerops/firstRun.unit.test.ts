import {
  accountReadsAtom,
  isListedMateProject,
  makeAccountStore,
  projectsScope,
  shownHqMateDirectoryAtom,
} from "@t3tools/client-runtime/data";
import {
  fixtureOrganization,
  graceOver,
  liveProjects,
  membershipInputs,
  ORG,
  seedHqNavigation,
} from "@t3tools/client-runtime/data/fixtures";
import { heldCandidates, keepCandidates } from "@t3tools/client-runtime/zerops/projections";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mateRowsAtom } from "../../state/zerops";
import { accountFirstRun } from "../../zerops/firstRun.ts";
import { menuDraw, menuTreeAtom } from "../../zerops/menuRows";

function account() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  registry.set(accountReadsAtom, {
    data: store.data,
    organization: fixtureOrganization(ORG),
    demandDetail: () => () => {},
    renewHeld: () => {},
  });
  for (const input of membershipInputs("READ_ONLY")) store.dispatch(input);
  return { registry, store };
}

const hq = { kind: "stream", key: `hq:${ORG}`, now: 1 } as const;
const refused = {
  kind: "fault",
  fault: { outcome: "definitive-refusal", code: "zerops_refused", message: "Refused" },
  jitter: 0,
} as const;
const lost = {
  kind: "fault",
  fault: { outcome: "transient", message: "Closed" },
  jitter: 0,
} as const;

// witness: apps/web/src/zerops/firstRun.ts | return input.menu.contents === "empty"; → return input.menu.contents === "empty" || input.menu.state === "refused";
it("MN-FIRST-HQ: If HQ refuses the first read or cannot answer, an empty roster cannot start the first run", () => {
  for (const event of [refused, lost]) {
    const { registry, store } = account();
    for (const input of liveProjects(ORG, [])) store.dispatch(input);
    store.dispatch({
      kind: "stream",
      key: projectsScope(ORG),
      now: 1,
      event: {
        kind: "fault",
        fault: { outcome: "authoritative-denial", message: "Forbidden" },
        jitter: 0,
      },
    });
    store.dispatch({ ...hq, event: { kind: "demand", demanded: true } });
    store.dispatch({ ...hq, event });
    for (const input of graceOver(store.state())) store.dispatch(input);
    const menu = registry.get(menuTreeAtom);
    expect(menu.state).toBe(event === refused ? "refused" : "unreachable");
    expect(registry.get(mateRowsAtom)).toMatchObject({
      state: "known",
      coverage: "complete",
      freshness: { kind: "stale" },
      value: [],
    });
    expect(accountFirstRun({ menu, creating: false, standing: false })).toBe(false);
    store.dispatch({ ...hq, event: { kind: "manual-retry" } });
    seedHqNavigation(store, ORG, {});
    expect(
      accountFirstRun({ menu: registry.get(menuTreeAtom), creating: false, standing: false }),
    ).toBe(true);
    registry.dispose();
  }
});

// witness: apps/web/src/zerops/menuRows.ts | menu.contents !== "not-known" → menu.state === "known" || menu.state === "refused"
it("MN-MENU-REFUSED: A complete roster cannot tell the sidebar that there are no projects when HQ refuses navigation", () => {
  for (const rosterFirst of [true, false]) {
    const { registry, store } = account();
    const roster = () => {
      for (const input of liveProjects(ORG, [{ id: "personal", tagList: ["chief"] }]))
        store.dispatch(input);
    };
    if (rosterFirst) roster();
    store.dispatch({ ...hq, event: { kind: "demand", demanded: true } });
    store.dispatch({ ...hq, event: refused });
    if (!rosterFirst) roster();
    const directory = registry.get(shownHqMateDirectoryAtom);
    expect(directory.chiefProjectIds).toEqual(["personal"]);
    const listing = keepCandidates(registry.get(mateRowsAtom), (row) =>
      isListedMateProject(directory, row.project),
    );
    const held = heldCandidates(listing);
    expect(held).toEqual({ rows: [], complete: true });
    const menu = registry.get(menuTreeAtom);
    const draw = menuDraw(menu, { candidates: held.rows, complete: held.complete, reading: true });
    expect(draw).toMatchObject({ word: "not-known", complete: false });
    registry.dispose();
  }
});

// witness: apps/web/src/zerops/firstRun.ts | if (input.creating) return input.standing; → if (input.creating || input.standing) return input.standing;
it("MN19: The first run stands while HQ lists nothing for the person, a birth this tab presses keeps only the first-run screen that pressed it, and HQ listing the person's Mates again ends a standing first run at that frame; breaks: the first-run screen stays over the menu after access is given back, or New project's wizard flashes the first run before HQ lists its Mate", () => {
  const { registry, store } = account();
  const loading = registry.get(menuTreeAtom);
  seedHqNavigation(store, ORG, {});
  const empty = registry.get(menuTreeAtom);
  seedHqNavigation(store, ORG, {
    structure: { apps: [], ungrouped: [{ projectId: "mate", mate: { face: "" } }] },
  });
  const present = registry.get(menuTreeAtom);
  const cases = [
    { menu: loading, creating: false, standing: false },
    { menu: empty, creating: false, standing: false },
    { menu: present, creating: false, standing: true },
    { menu: present, creating: true, standing: true },
    { menu: empty, creating: true, standing: false },
  ];
  expect(cases.map(accountFirstRun)).toEqual([false, true, false, true, false]);
  registry.dispose();
});
