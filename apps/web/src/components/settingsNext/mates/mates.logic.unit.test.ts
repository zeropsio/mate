import type { MenuGroup, MenuMate } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { settingsSearch } from "../settingsNext.logic";
import { projectMates } from "./mates.logic";

// witness: apps/web/src/components/settingsNext/mates/mates.logic.ts | group.id === groupId → group.id !== groupId
it("SNM1: Project Settings renders the Mates HQ lists for that project in HQ order, including a Mate still being created.", () => {
  const theo: MenuMate = {
    kind: "mate",
    key: "theo",
    projectId: "theo",
    bornAt: undefined,
    birth: null,
    intent: undefined,
    placement: null,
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
    visibility: "unknown",
  };
  const groups: ReadonlyArray<MenuGroup> = [
    {
      id: "elsewhere",
      name: undefined,
      createdAt: undefined,
      hiddenEnvironments: [],
      members: [{ ...theo, key: "fern", projectId: "fern" }],
    },
    {
      id: "orchard",
      name: "Orchard",
      createdAt: undefined,
      hiddenEnvironments: [],
      members: [coming, theo],
    },
  ];

  expect(projectMates(groups, "orchard")).toEqual([coming, theo]);
});

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | setup === "mates" && typeof raw.mate === "string" → typeof raw.mate === "string"
it("SNM2: The Mates Settings address selects a Mate inside its named section.", () => {
  expect(settingsSearch({ setup: "mates", mate: "theo" })).toEqual({
    setup: "mates",
    mate: "theo",
  });
  expect(settingsSearch({ setup: "places", place: "stage", mate: "theo" })).toEqual({
    setup: "places",
    place: "stage",
  });
  expect(settingsSearch({ setup: "mates", mate: "" })).toEqual({ setup: "mates" });
  expect(settingsSearch({ section: "mates", mate: "theo" })).toEqual({});
});
