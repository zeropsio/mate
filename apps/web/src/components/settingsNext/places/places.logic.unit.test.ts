import { placeLine, productionStanding } from "@t3tools/client-runtime/zerops/work/placeLine";
import { draftModeLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/draftModes";
import { draftModeRows } from "@t3tools/client-runtime/zerops/draftModes";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import type { PlaceLine } from "~/components/zerops/projects/projectCard.logic";
import { stateElement } from "~/design/mount";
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

// witness: apps/web/src/components/settingsNext/places/places.logic.ts | (standing?.text ?? line.words.join(" · ")) → line.words.join(" · ")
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
