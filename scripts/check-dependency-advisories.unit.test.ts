import { expect, it } from "vite-plus/test";

import { reachableAdvisories } from "./check-dependency-advisories.ts";

const advisory = (id: string, severity: string, ...paths: string[]) => ({
  github_advisory_id: id,
  module_name: "pkg",
  severity,
  title: "t",
  findings: [{ paths }],
});

// witness: scripts/check-dependency-advisories.ts | .filter((path) => SHIPPED_IMPORTER.test(path.split(">")[0] ?? "")); → ;
it("GA-ADVISORIES: A High or Critical advisory on a production path of the server, the web or a workspace package fails the check unless accepted with its reason, while a Moderate one and one reached only from the mobile app or the scripts pass; breaks: a Mate ships a dependency with a known High hole, or the mobile app's tooling blocks every release", () => {
  const audit = {
    advisories: {
      1: advisory("GHSA-server", "high", "apps__server>ws"),
      2: advisory("GHSA-web", "critical", "apps__web>mermaid>dompurify"),
      3: advisory("GHSA-shared", "high", "packages__shared>yaml"),
      4: advisory("GHSA-mobile", "critical", "apps__mobile>@expo/cli>cross-spawn"),
      5: advisory("GHSA-scripts", "high", "scripts>tar"),
      6: advisory("GHSA-moderate", "moderate", "apps__server>ws"),
      7: advisory("GHSA-accepted", "high", "apps__web>dompurify"),
    },
  };
  expect(
    reachableAdvisories(audit, { "GHSA-accepted": "unreachable" }).map(
      (line) => line.split(" ")[1],
    ),
  ).toEqual(["GHSA-server", "GHSA-web", "GHSA-shared"]);
});
