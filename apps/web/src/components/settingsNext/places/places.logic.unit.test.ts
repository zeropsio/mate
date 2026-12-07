// @vitest-environment happy-dom

import { placeLine, productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import { draftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { legacyStateElement, stateElement } from "~/design/mount";
import { ProjectHome } from "~/design/project-home.flow";
import { projectHomeFixtures } from "~/design/project-home.fixtures";
import places from "~/design/settings-places.flow";
import {
  placesDraftRead,
  placesOffers,
  settingsPlaceRow,
  type SettingsPlaceState,
} from "./places.logic";

const reader = { kind: "settings", canAdd: false } as const;

const production: PlaceLine = {
  kind: "production",
  name: "prod",
  projectId: "production",
  dot: "running",
  words: ["Running"],
  trouble: false,
  addresses: [],
};

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | standing?.text ?? line.words.join(" · ") → line.words.join(" · ")
it("SNL1: Settings renders Production and Stage standing in the place owner's words.", () => {
  const recovering = productionStanding({
    chip: { state: "down" },
    inFlight: "v1.3.0",
    progress: "step 1 of 2",
  });
  expect(
    settingsPlaceRow(production, { projectId: "zerops-production", standing: recovering }),
  ).toMatchObject({ text: recovering.text, reason: recovering.byline });

  const staged = placeLine({ kind: "stage", addresses: [], standing: { kind: "setup" } }, reader);
  const stage = { ...production, kind: "stage", words: ["Not deployed yet"] } as const;
  expect(settingsPlaceRow(stage, { projectId: undefined, standing: staged }).text).toBe(
    staged?.text,
  );
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | place?.state === "failing" ? place.fix : undefined → place?.state !== "failing" ? place?.fix : undefined
it("SNL2: Places offers each action to the role that can take it in that place's state.", () => {
  const fix = {
    mate: "Juno",
    problem: { what: "Production's last deploy failed", ask: "Fix it and release again." },
  };
  const failedDeploy = { kind: "place", id: "production" } as const;
  type Vault = "edit" | "read" | undefined;
  type Result = readonly [
    fix: boolean,
    addDomain: boolean,
    addStage: boolean,
    vault: Vault,
    change: boolean,
  ];
  const cases: ReadonlyArray<{
    readonly state: SettingsPlaceState;
    readonly domainAvailable: boolean;
    readonly owner: Result;
    readonly developer: Result;
    readonly reader: Result;
  }> = [
    {
      state: "running",
      domainAvailable: true,
      owner: [false, true, true, "edit", true],
      developer: [false, false, false, "edit", false],
      reader: [false, false, false, "read", false],
    },
    {
      state: "failing",
      domainAvailable: true,
      owner: [true, true, true, "edit", true],
      developer: [true, false, false, "edit", false],
      reader: [false, false, false, "read", false],
    },
    {
      state: "not-deployed",
      domainAvailable: false,
      owner: [false, false, true, "edit", true],
      developer: [false, false, false, "edit", false],
      reader: [false, false, false, "read", false],
    },
    {
      state: "outside",
      domainAvailable: false,
      owner: [false, false, true, undefined, true],
      developer: [false, false, false, undefined, false],
      reader: [false, false, false, undefined, false],
    },
  ];
  const roles = [
    { role: "owner", structure: true, vault: "edit", fix },
    { role: "developer", structure: false, vault: "edit", fix },
    { role: "reader", structure: false, vault: "read" },
  ] as const;
  for (const entry of cases) {
    for (const role of roles) {
      const [mayFix, addDomain, addStage, vault, changeDrafts] = entry[role.role];
      expect(
        placesOffers({
          structure: role.structure,
          stageAvailable: true,
          drafts: { rows: [], newWorkStart: "ask", switch: undefined },
          place: {
            state: entry.state,
            domainAvailable: entry.domainAvailable,
            vault: role.vault,
            fix: "fix" in role ? role.fix : undefined,
            failedDeploy,
          },
        }),
        `${role.role} with a ${entry.state} place`,
      ).toEqual({
        fix: mayFix ? fix : undefined,
        failedDeploy: mayFix ? failedDeploy : undefined,
        addDomain,
        addStage,
        vault,
        changeDrafts,
      });
    }
  }
  expect(
    placesOffers({
      structure: false,
      place: { state: "failing", domainAvailable: true, vault: "edit", failedDeploy },
    }),
  ).toMatchObject({ fix: undefined, failedDeploy: undefined });
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | place.git === undefined ? ( → place.git === undefined || place.kind === "stage" ? (
it("SNL3: A Git Stage names its destination branch and offers its confirmed Git link in place of its Addresses group.", () => {
  const html = renderToStaticMarkup(stateElement(places, "git-stage"));
  const [, stage] = html.split('data-settings-place-row="stage"');
  expect(stage).toContain('href="https://github.com/example/weather/tree/weather-stage"');
  expect(stage?.replace(/<[^>]+>/gu, " ")).toContain("weather-stage");
  expect(stage).not.toContain("data-settings-addresses");
});

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | if (settled || rows !== undefined) → if (rows !== undefined)
it("SNL4: Draft settings wait for their first read, show when settings are unavailable, and name the chosen mode when it is known.", () => {
  const { draftMode, automaticSteps } = draftModeLiterals.waiting;
  const rows = draftModeRows(draftMode, automaticSteps);

  expect(placesDraftRead({ rows: undefined, settled: false })).toEqual({ kind: "reading" });
  expect(placesDraftRead({ rows: undefined, settled: true })).toEqual({ kind: "unavailable" });
  expect(placesDraftRead({ rows, settled: true })).toMatchObject({
    kind: "known",
    mode: "straight-to-main",
  });
});

// witness: apps/web/src/components/settingsNext/places/PlaceInformation.tsx | search={{ tab: "access" }} → search={{ tab: "code" }}
it("SNL5: Each place's Who reaches it row opens the same project's Access tab.", () => {
  const html = renderToStaticMarkup(stateElement(places, "git-stage"));
  const accessLinks =
    html.match(/<a\b[^>]*href="\/group\/places-example\/settings\?tab=access"[^>]*>/gu) ?? [];
  expect(accessLinks).toHaveLength(2);
});

// witness: apps/web/src/components/settingsNext/places/PlacesSection.tsx | onClick={() => setStageOpen(true)} → onClick={() => setStageOpen(false)}
it("SNL6: Add a Stage opens that project's Stage setup over Places and closing it leaves Places open.", async () => {
  const actFlag = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
    configurable: true,
    value: true,
  });
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  try {
    const { props, evidence } = projectHomeFixtures["places-wizzard"];
    await act(() => {
      root.render(legacyStateElement(createElement(ProjectHome, props), evidence));
    });
    const placesTab = container.querySelector("[data-settings-places]");
    expect(placesTab).not.toBeNull();
    const addStage = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Add a Stage",
    );
    expect(addStage).toBeDefined();
    await act(() => addStage?.click());

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.querySelector("h2")?.textContent).toBe("Add a stage to Wizzard");
    expect(container.querySelector("[data-settings-places]")).toBe(placesTab);
    await act(() =>
      dialog?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click(),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(container.querySelector("[data-settings-places]")).toBe(placesTab);
  } finally {
    await act(() => root.unmount());
    container.remove();
    if (actFlag) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actFlag);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
