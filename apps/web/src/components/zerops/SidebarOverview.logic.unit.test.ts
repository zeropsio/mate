import { expect, it } from "vite-plus/test";

import { overviewHeadline } from "./SidebarOverview.logic.ts";

// witness: apps/web/src/components/zerops/SidebarOverview.logic.ts | if (!servingKnown) return ""; →
it("MN-HEADLINE-KNOWN: The menu says that all projects run only once it is known which places are down, and names a failed one at once; breaks: the menu says all running over a Production that is down and then takes it back", () => {
  const calm = { name: "Shop", attention: false, releasing: false };
  expect(overviewHeadline([calm, calm], false)).toBe("");
  expect(overviewHeadline([calm, calm], true)).toBe("2 projects, all running");
  expect(overviewHeadline([calm, { ...calm, name: "Blog", attention: true }], false)).toBe(
    "Blog needs attention",
  );
});
