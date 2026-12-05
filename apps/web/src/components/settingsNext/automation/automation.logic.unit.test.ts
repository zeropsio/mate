import { expect, it } from "vite-plus/test";

import { automatedMates, automatedSpend } from "~/design/settings-automation.fixtures";
import { generalFacts } from "~/design/settings-general.fixtures";

import { automationRows, generalRows } from "./automation.logic";

// witness: apps/web/src/components/settingsNext/automation/automation.logic.ts | spend.get(mate.projectId) → spend.get(mate.name)
it("SNA1: Automation matches monthly spend to each automated Mate's project and leaves unread spend blank.", () => {
  expect(automationRows(automatedMates, automatedSpend).map(({ spentUsd }) => spentUsd)).toEqual([
    12.25, 0,
  ]);
  expect(automationRows(automatedMates, undefined).map(({ spentUsd }) => spentUsd)).toEqual([
    undefined,
    undefined,
  ]);
});

// witness: apps/web/src/components/settingsNext/automation/automation.logic.ts | group?.nameSource === "hq" ? group.name : undefined → group?.name
it("SNA2: General uses the project name and the offered rename, deletion and merge controls supplied by their owners.", () => {
  expect(generalRows(generalFacts)).toEqual({
    name: "Orchard",
    rename: true,
    mergers: ["merger-alex"],
    mergingAction: "edit",
    deletion: "pressable",
  });
  expect(
    generalRows({
      group: { ...generalFacts.group, name: "app-key", nameSource: "unread" },
      rename: "refused",
      deletion: "refused",
      merging: { people: [], editable: false },
    }),
  ).toEqual({
    name: undefined,
    rename: undefined,
    mergers: [],
    mergingAction: "view",
    deletion: undefined,
  });
  expect(
    generalRows({
      ...generalFacts,
      group: {
        ...generalFacts.group,
        pending: [{ kind: "mate", projectId: "mate-coming", name: "Kite" }],
      },
    }).deletion,
  ).toBeUndefined();
});
