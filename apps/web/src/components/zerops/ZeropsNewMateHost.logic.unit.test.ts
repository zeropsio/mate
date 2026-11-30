import { buildCanonicalGroupTree, type ZeropsProject } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { newMateProject } from "./ZeropsNewMateHost.logic.ts";

const placed: { readonly project: ZeropsProject } = {
  project: {
    id: "p-ada",
    name: "Shop - Ada",
    status: "ACTIVE",
    hq: { appId: "app-shop", appName: "Shop", kind: "mate", mate: undefined },
  },
};
const drawn = buildCanonicalGroupTree([placed], {
  apps: [{ id: "app-shop", name: "Shop" }],
  order: "name",
}).groups;
const structure = {
  apps: [
    { id: "app-kept", name: "Tiger Team CRM" },
    { id: "app-shop", name: "Shop as HQ lists it" },
  ],
};

// witness: apps/web/src/components/zerops/ZeropsNewMateHost.logic.ts | apps: listed.map(({ id, name }) => ({ id, name })), → apps: [],
it("MN253: Add a Mate opens over a project HQ lists whether or not the menu draws it; breaks: the press on a kept project does nothing", () => {
  const answers = [
    // Drawn, not listed here.
    newMateProject("app-shop", drawn, { apps: [] }),
    // Drawn and listed: the drawn group.
    newMateProject("app-shop", drawn, structure),
    // Listed, not drawn.
    newMateProject("app-kept", drawn, structure),
    // In neither.
    newMateProject("app-gone", drawn, structure),
    // Structure unread.
    newMateProject("app-kept", drawn, null),
  ].map((answer) =>
    answer === undefined
      ? "none"
      : {
          id: answer.group.groupId,
          name: answer.group.name,
          coming: answer.group.pending,
          projects: answer.environments.map(({ item }) => item.project.id),
        },
  );
  const shop = { id: "app-shop", name: "Shop", coming: [], projects: ["p-ada"] };
  expect(answers).toEqual([
    shop,
    shop,
    { id: "app-kept", name: "Tiger Team CRM", coming: [], projects: [] },
    "none",
    "none",
  ]);
});
