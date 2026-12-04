import { mainViewSwitch } from "../../zerops/mainViewSwitch";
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

const work = "c:team/postcards:6";
const chat = "/env-postcards/c-main";

// witness: apps/web/src/zerops/mainViewSwitch.ts | if (view === "chat") return { view: "board", chat, work } as const; → if (view === "chat") return { view: "board", chat, work: undefined } as const;
it("MN419: Chat and Board keep the selected work and Chat returns to the named or menu conversation", () => {
  const cases = [
    {
      view: "chat",
      chat,
      menuTarget: "p-postcards",
      work,
      expected: { view: "board", chat, work },
    },
    {
      view: "board",
      chat,
      menuTarget: "p-other",
      work,
      expected: {
        view: "chat",
        conversation: {
          kind: "server",
          threadRef: { environmentId: "env-postcards", threadId: "c-main" },
        },
        work,
      },
    },
    {
      view: "board",
      chat: undefined,
      menuTarget: "p-postcards",
      work,
      expected: { view: "chat", mate: "p-postcards", work },
    },
  ] as const;
  for (const { expected, ...input } of cases) expect(mainViewSwitch(input)).toEqual(expected);
});
