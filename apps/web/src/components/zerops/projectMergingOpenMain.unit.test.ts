import { expect, it } from "vite-plus/test";

import { openMainLine, openMains } from "./projectMerging/projectMerging.logic";

// witness: apps/web/src/components/zerops/projectMerging/projectMerging.logic.ts | branch: main.branch, → branch: "main",
it("MN-OPENMAIN-BRANCH: What GitHub leaves open past a limit on merging is said with the default branch's own name, in the line and in the step that closes it; breaks: a person whose GitHub follows develop is told to add a ruleset on main, a branch they do not have", () => {
  const open = openMains(
    [
      {
        name: "shop",
        remote: {
          url: "https://github.com/acme/shop.git",
          repositoryId: "7",
          keptAt: "2026-10-17T09:00:00Z",
          keptBy: "Mira Osei",
          expiresAt: null,
          invalidSince: null,
          via: "app",
          githubAppId: 12,
        },
        main: { branch: "develop", head: null, movedAt: null, movedBy: null },
      },
    ],
    { shop: { kind: "read", governance: "no_ruleset" } },
  );
  expect(openMainLine(open)).toBe("GitHub's develop is still open");
  expect(open.map(({ fix }) => fix)).toEqual([
    "Add a ruleset on develop there that requires a pull request and the check mate/gate from app ID 12.",
  ]);
  expect(openMainLine([{ branch: "main" }, { branch: "develop" }])).toBe(
    "GitHub's main and develop are still open",
  );
});
