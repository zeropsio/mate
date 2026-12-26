import { expect, it } from "vite-plus/test";

import { withOrganizationOpened } from "./organizationsOpened";

// witness: apps/web/src/zerops/organizationsOpened.ts | opened.filter((entry) => entry !== membershipId) → opened
it("CDS-ORGSOPENED: The organizations last opened are kept newest first, once each and no more than twelve; breaks: one opened twice takes two of the four last used rows", () => {
  expect(withOrganizationOpened(["b", "a"], "a")).toEqual(["a", "b"]);
  const many = Array.from({ length: 12 }, (_, at) => String(at));
  expect(withOrganizationOpened(many, "new")).toEqual(["new", ...many.slice(0, 11)]);
});
