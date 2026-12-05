import { expect, it } from "vite-plus/test";

import { settingsSearch } from "./settingsNext.logic";

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | if (place === undefined) return { setup }; → if (place === undefined) return { setup: "places" };
it("SNP1: A project Settings address opens its named section and keeps the index when the section is absent or invalid.", () => {
  for (const setup of ["places", "values", "mates", "access", "people", "automation", "general"]) {
    expect(settingsSearch({ setup })).toEqual({ setup });
  }
  expect(settingsSearch({})).toEqual({});
  expect(settingsSearch({ setup: "unknown" })).toEqual({});
  expect(settingsSearch({ setup: ["places", "values"] })).toEqual({});
});
