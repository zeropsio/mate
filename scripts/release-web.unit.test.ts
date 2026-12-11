import { expect, it } from "vite-plus/test";
import { workflowsChangedSince } from "./lib/web-release.ts";

// witness: scripts/lib/web-release.ts | path.startsWith(".github/workflows/") → path.startsWith(".github/")
it("GA-STALE-RUN-TAG: A web release cuts no tag at a source whose workflow files differ from main's, and only workflow files stop it; breaks: a CI run that ends after main changed a workflow goes red on GitHub's refusal, or any other change under .github holds the web back", () => {
  expect(
    workflowsChangedSince([
      "apps/web/src/routes/index.tsx",
      ".github/workflows/ci.yml",
      ".github/actions/setup/action.yml",
      ".github/CODEOWNERS",
    ]),
  ).toEqual([".github/workflows/ci.yml"]);
  expect(workflowsChangedSince(["apps/web/src/routes/index.tsx", ".github/CODEOWNERS"])).toEqual(
    [],
  );
});
