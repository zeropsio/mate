import { expect, it } from "vite-plus/test";

import { settingsSearch } from "./settingsNext.logic";

// witness: apps/web/src/components/settingsNext/settingsNext.logic.ts | return setup === undefined ? {} : { setup }; → return setup === undefined ? {} : { setup: "places" };
it("SNP+1: A project Settings address opens its named section and keeps the index when the section is absent or invalid.", () => {
  for (const setup of ["places", "values", "mates", "access", "people", "automation"]) {
    expect(settingsSearch({ setup })).toEqual({ setup });
  }
  expect(settingsSearch({})).toEqual({});
  expect(settingsSearch({ setup: "general" })).toEqual({});
  expect(settingsSearch({ setup: ["places", "values"] })).toEqual({});
});
