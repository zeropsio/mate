import { expect, it } from "vite-plus/test";

import { reachableAdvisories, shippedVersions } from "./check-dependency-advisories.ts";

const advisory = (id: string, module_name: string, severity: string, ...versions: string[]) => ({
  github_advisory_id: id,
  module_name,
  severity,
  title: "t",
  findings: versions.map((version) => ({ version })),
});

const shipped = shippedVersions(
  [
    "/repo/apps/server:t3@0.15.101",
    "/repo/node_modules/.pnpm/ws@8.0.0/node_modules/ws:ws@8.0.0",
    "/repo/node_modules/.pnpm/yaml@2.9.0/node_modules/yaml:yaml@2.9.0",
    "/repo/node_modules/.pnpm/@x+dompurify@3.0.0/node_modules/@x/dompurify:@x/dompurify@3.0.0",
  ].join("\n"),
);

// witness: scripts/check-dependency-advisories.ts | .filter((version) => shipped.has(version)); → ;
it("GA-ADVISORIES: A High or Critical advisory on a version the server, the web or a workspace package ships fails the check unless accepted with its reason until a day not yet past, while a Moderate one and one on a version only the mobile app or the scripts carry pass; breaks: a Mate ships a dependency with a known High hole, or the mobile app's tooling blocks every release", () => {
  const audit = {
    advisories: {
      1: advisory("GHSA-server", "ws", "high", "8.0.0"),
      2: advisory("GHSA-shared-version", "yaml", "high", "2.9.0"),
      3: advisory("GHSA-mobile", "cross-spawn", "critical", "7.0.3"),
      4: advisory("GHSA-other-version", "ws", "high", "7.0.0"),
      5: advisory("GHSA-moderate", "ws", "moderate", "8.0.0"),
      6: advisory("GHSA-accepted", "@x/dompurify", "high", "3.0.0"),
      7: advisory("GHSA-ended", "@x/dompurify", "critical", "3.0.0"),
    },
  };
  const accepted = {
    "GHSA-accepted": { why: "unreachable", until: "2026-12-31" },
    "GHSA-ended": { why: "unreachable", until: "2026-12-20" },
  };
  expect(
    reachableAdvisories(audit, shipped, "2026-12-21", accepted).map((line) => line.split(" ")[1]),
  ).toEqual(["GHSA-server", "GHSA-shared-version", "GHSA-ended"]);
});

// witness: scripts/check-dependency-advisories.ts | return ["the audit gave no advisories: unreadable, not clean"]; → return [];
it("GA-ADVISORIES-UNREADABLE: An audit that answers an error instead of advisories fails the check; breaks: a registry outage lets a High advisory through as a clean report", () => {
  expect(
    reachableAdvisories(
      { error: { code: "pnpm", message: "fetch failed" } },
      shipped,
      "2026-12-21",
    ),
  ).toHaveLength(1);
});
