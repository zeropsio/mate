import { expect, it } from "vite-plus/test";

import { environmentToPublish } from "./providerEnvironment.logic";

// witness: apps/web/src/components/settings/providerEnvironment.logic.ts | row.valueRedacted === true; → row.valueRedacted !== undefined;
it("TI-ENV-CLEARED-ROW: A new environment variable row whose value was typed and cleared again does not hold back saving the provider's other variables; breaks: every later edit of the variables is silently not saved", () => {
  expect(
    environmentToPublish([
      { id: "a", name: "API_BASE", value: "https://example.test", sensitive: false },
      { id: "b", name: "", value: "", sensitive: true, valueRedacted: false },
    ]),
  ).toEqual([{ name: "API_BASE", value: "https://example.test", sensitive: false }]);
});
