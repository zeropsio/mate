import { expect, it } from "vite-plus/test";

import { placedMenuRows, type HqPlacement } from "./placement.ts";

// witness: packages/client-runtime/src/zerops/hq/placement.ts | const gone = !elsewhere && input.gone.has(id); → const gone = input.gone.has(id);
it("HQE-MOVEDNOTGONE: A Mate whose project another organization has keeps its row while Zerops lists that project to nobody here; breaks: the menu says its project was deleted", () => {
  const rows = placedMenuRows({
    organizationId: "org",
    placements: new Map<string, HqPlacement>([
      [
        "p-wren",
        {
          appId: null,
          appName: null,
          kind: "mate",
          mate: { elsewhereSince: "2026-12-30T10:00:00.000Z" },
        },
      ],
      ["p-rye", { appId: null, appName: null, kind: "mate", mate: {} }],
    ]),
    names: new Map([
      ["p-wren", "Wren"],
      ["p-rye", "Rye"],
    ]),
    projects: [],
    candidates: [],
    gone: new Set(["p-wren", "p-rye"]),
  });
  expect(rows.map((row) => [row.project.name, row.projectGone === true])).toEqual([
    ["Wren", false],
    ["Rye", true],
  ]);
});
