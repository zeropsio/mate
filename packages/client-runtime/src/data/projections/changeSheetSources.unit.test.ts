import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { readsOfState } from "../store.ts";
import { CHANGE_SHEET_KIT, changeSheetKit } from "./work/__fixtures__/changeSheet.ts";
import { changeSheetOf, changeSheetSourcesOf } from "./work/changeSheet.ts";

const viewer = { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" };

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | ...(appProduction === undefined ? {} : { appProduction }), → ...(appProduction !== undefined ? {} : { appProduction }),
it("PJ-SHEETPRODUCTION: A change's sheet reads its application's Production from the application's environments, as its card in the conversation does; breaks: a merged setup change's sheet says Merged three times and never where it goes", () => {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "prod", name: "Shop - Production", status: "ACTIVE" },
  ]);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [{ projectId: "prod", name: "Production", kind: "production", mate: null }],
          environments: [
            {
              name: "production",
              tier: "production",
              id: HqEnvironmentId.make("prod"),
              target: { kind: "zerops", projectId: ProjectId.make("prod") },
              sources: ["release"],
              order: 1,
              keyHeld: true,
              keyInvalid: false,
              jobs: [],
              release: null,
              birth: null,
            },
          ],
        },
        { id: "other", name: "Other", projects: [], environments: [] },
      ],
    },
  });
  const production = (appId: string) =>
    changeSheetSourcesOf(readsOfState(store.state()), {
      orgId: "org",
      appId,
      mateProjectId: "mate",
      number: 15,
      viewer,
    }).appProduction;
  expect([production("shop"), production("other")]).toEqual(["stands", "none"]);
  store.close();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | press === "drop" && !nothingLeft ? → press === "drop" ?
it("PJ-SHEETNOTHING: A checked change main already holds whole ends its sheet's steps with Drop and offers no other check, as its card does, and one main moved past keeps its Check again; breaks: the sheet says there is nothing to merge over a Check again that leads nowhere", () => {
  const offers = (id: string) => {
    const { detail, sources } = changeSheetKit(CHANGE_SHEET_KIT.find((state) => state.id === id)!);
    const sheet = changeSheetOf(detail, sources, {
      selectedVersion: undefined,
      viewerId: "u-dana",
      now: Date.parse("2026-12-25T00:00:00Z"),
      clock: () => "12:00",
      watching: undefined,
      asksMate: true,
      asksChange: true,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
    return {
      steps: sheet.steps.flatMap((step) =>
        "presses" in step ? step.presses.map(({ act }) => act) : [],
      ),
      foot: sheet.footPresses.map(({ press }) => press),
    };
  };
  expect(offers("B-nothing-left")).toEqual({ steps: ["what-changed", "drop"], foot: [] });
  expect(offers("B-main-moved").steps).toContain("update-preview");
});

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | press === "drop" && !nothingLeft ? → press === "ask" || (press === "drop" && !nothingLeft) ?
it("PJ-SHEETASK: A change's sheet offers whom HQ lets the reader ask for its merge, and names who is asked, under the Merge step as its card does; breaks: a Board row says Ask for a merge… and opens a sheet that offers nobody", () => {
  const asks = (id: string) => {
    const { detail, sources } = changeSheetKit(CHANGE_SHEET_KIT.find((state) => state.id === id)!);
    const { process, steps } = changeSheetOf(detail, sources, {
      selectedVersion: undefined,
      viewerId: "u-dana",
      now: Date.parse("2026-12-25T00:00:00Z"),
      clock: () => "12:00",
      watching: undefined,
      asksMate: true,
      asksChange: true,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
    const ask =
      process?.process === "work" && process.at === "checked" ? process.mergeAsking : null;
    return {
      choices: ask?.choices.map(({ id }) => id),
      asked: ask?.asked.map(({ id }) => id),
      holds: steps.filter((item) => item.kind === "step" && item.asks === true).length,
    };
  };
  expect(asks("B-mergeable-other")).toEqual({ choices: ["u-ada", "u-sam"], asked: [], holds: 1 });
  expect(asks("B-asked-merger")).toEqual({ choices: [], asked: ["u-ada"], holds: 1 });
});

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | item.remark === words.body → item.remark === words.title
it("PJ-SHEETCHECK: A running check is said once in its sheet, by its own step; breaks: its word and sentence stand on the step and again under the steps", () => {
  const state = CHANGE_SHEET_KIT.find(({ id }) => id === "B-accepting-merges")!;
  const { detail, sources, viewerId } = changeSheetKit(state);
  const change = detail.change;
  const says = change.previewBuild?.check?.says;
  const sheet = changeSheetOf(
    {
      ...detail,
      change: { ...change, said: { ...change.said!, now: { ...change.said!.now, ...says! } } },
    },
    sources,
    {
      selectedVersion: undefined,
      viewerId,
      now: Date.parse("2026-12-25T00:00:00Z"),
      clock: () => "12:00",
      watching: undefined,
      asksMate: true,
      asksChange: true,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    },
  );
  expect(sheet.steps).toContainEqual(expect.objectContaining({ key: "check", remark: says!.line }));
  expect([sheet.heading, sheet.words.body]).toEqual([undefined, ""]);
  expect(sheet.notes).not.toContain(says!.line);
});

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | !(process !== undefined && stepTold) → true
it("PJ-SHEETONCE: What a step of the sheet says whole stands nowhere under the steps: whose Accept or Merge it is, its Mate at work on it, and the files a check clashes in; breaks: under Merge, beside its button, the sheet says Ready to merge and that Merge adds the work", () => {
  const read = (id: string) => {
    const { detail, sources, viewerId } = changeSheetKit(
      CHANGE_SHEET_KIT.find((state) => state.id === id)!,
    );
    return changeSheetOf(detail, sources, {
      selectedVersion: undefined,
      viewerId,
      now: Date.parse("2026-12-25T00:00:00Z"),
      clock: () => "12:00",
      watching: undefined,
      asksMate: true,
      asksChange: true,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
  };
  for (const id of ["B-ready", "B-draft-other", "B-ready-working", "B-mergeable"])
    expect([id, read(id).speaks]).toEqual([id, false]);
  expect(read("B-blocked-base").speaks).toBe(true);
  const clash = read("B-failed-kept");
  expect(clash.steps).toContainEqual(expect.objectContaining({ remark: "Clashes in server.js." }));
  expect(clash.notes.join(" ")).not.toContain("server.js");
});

// witness: packages/client-runtime/src/data/projections/work/changeSheet.ts | checkTold || titleTold || → checkTold ||
it("PJ-SHEETCAUSE: Why a check failed is said once in its sheet, by the check's own step; breaks: app didn't build stands on the step and again in red under the steps", () => {
  const twice = CHANGE_SHEET_KIT.flatMap((state) => {
    const { detail, sources, viewerId } = changeSheetKit(state);
    const { heading, speaks, steps } = changeSheetOf(detail, sources, {
      selectedVersion: undefined,
      viewerId,
      now: Date.parse("2026-12-25T00:00:00Z"),
      clock: () => "12:00",
      watching: undefined,
      asksMate: true,
      asksChange: true,
      canViewBase: false,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
    const told = steps.some(
      (item) => "remark" in item && item.remark?.replace(/\.$/u, "") === heading,
    );
    return speaks && heading !== undefined && told ? [[state.id, heading]] : [];
  });
  expect(twice).toEqual([]);
});
