import { expect, it } from "vite-plus/test";

import {
  auditUnreadable,
  reachableAdvisories,
  shippedVersions,
} from "./check-dependency-advisories.ts";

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
it("GA-ADVISORIES: A High or Critical advisory on a version the server, the web or a workspace package ships fails the check unless accepted with its reason until a day not yet past, while a Moderate one and one on a version only the desktop app or the scripts carry pass; breaks: a Mate ships a dependency with a known High hole, or the desktop app's tooling blocks every release", () => {
  const audit = {
    advisories: {
      1: advisory("GHSA-server", "ws", "high", "8.0.0"),
      2: advisory("GHSA-shared-version", "yaml", "high", "2.9.0"),
      3: advisory("GHSA-desktop", "cross-spawn", "critical", "7.0.3"),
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

// witness: scripts/check-dependency-advisories.ts | audit.error !== undefined || typeof audit.advisories !== "object" || audit.advisories === null → false
it("GA-ADVISORIES-UNREADABLE: An audit that answers an error instead of advisories is unreadable and fails the check apart from any advisory, while a report with advisories is read; breaks: a registry outage lets a High advisory through as a clean report, or asks the builder to accept an outage", () => {
  expect([
    auditUnreadable({ error: { code: "pnpm", message: "fetch failed" } }),
    auditUnreadable({}),
    auditUnreadable({ advisories: {} }),
  ]).toEqual([true, true, false]);
});

// witness: scripts/check-dependency-advisories.ts | .filter((line) => line.includes("/node_modules/")) → .filter((line) => line.length > 0)
it("GA-ADVISORIES-SHIPPED: The shipped versions are the installed packages only, not the importers listed beside them; breaks: the count of shipped versions overstates the tree", () => {
  expect([...shipped].sort()).toEqual(["@x/dompurify@3.0.0", "ws@8.0.0", "yaml@2.9.0"]);
});

// witness: scripts/check-dependency-advisories.ts | .filter((id) => !reached.has(id)) → .filter((id) => !id)
it("GA-ADVISORIES-STALE: An acceptance that no High or Critical advisory on a reached version matches any more fails the check, naming it for removal; breaks: the list keeps a pass for an id fixed long ago, ready to wave a later advisory of that id through", () => {
  const audit = { advisories: { 1: advisory("GHSA-live", "ws", "high", "8.0.0") } };
  const accepted = {
    "GHSA-live": { why: "unreachable", until: "2026-12-31" },
    "GHSA-fixed": { why: "unreachable", until: "2026-12-31" },
  };
  expect(reachableAdvisories(audit, shipped, "2026-12-21", accepted)).toEqual([
    "stale GHSA-fixed: accepted, but no High or Critical advisory reaches it any more; remove it",
  ]);
});
