import { expect, it } from "vite-plus/test";

import { projectBoardLocation } from "../../zerops/projectBoardLocation";
import { pageTrail } from "./system/Crumbs.logic";

// witness: apps/web/src/zerops/projectBoardLocation.ts | return { to: "/group/$groupId/board", params: { groupId } } as const; → return { to: "/group/$groupId/flow", params: { groupId } } as const;
it("MN395: Opening a project from any of its entry points leads to that project's Board", () => {
  expect(projectBoardLocation("postcards")).toEqual({
    to: "/group/$groupId/board",
    params: { groupId: "postcards" },
  });
  const trail = pageTrail({ project: { groupId: "orchard", name: "Orchard" }, here: "Stage" });
  expect(trail[1]?.location).toEqual({
    to: "/group/$groupId/board",
    params: { groupId: "orchard" },
  });
});
