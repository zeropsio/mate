import { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { Known } from "../knowledge/known.ts";
import type { CandidateRow } from "../projections/candidates.ts";
import { listTargets, targetPlatform, type RememberedTarget } from "./targets.ts";

const ORIGIN = "https://zcp-1-abc.prg1.zerops.app";
const KEY = "project-1:service-1";

/** A Mate a session kept, reached in `org-1`. */
const kept: RememberedTarget = {
  targetKey: KEY,
  environmentId: EnvironmentId.make("env-a"),
  origin: ORIGIN,
  orgId: "org-1",
};

/** An organization's whole listing, naming no project. */
const empty: Known<ReadonlyArray<CandidateRow>> = {
  state: "known",
  value: [],
  asOf: { ordinal: 1, atMs: 0 },
  coverage: "complete",
  freshness: { kind: "live" },
};

const presenceOn = (organizationIds: ReadonlyArray<string>) =>
  listTargets({
    listings: organizationIds.map((organizationId) => ({ organizationId, listing: empty })),
    remembered: [kept],
    lastPresence: () => null,
  }).targets.find((target) => target.key === KEY)?.presence;

// witness: packages/client-runtime/src/zerops/environments/targets.ts | organizationId === record.orgId → organizationId !== record.orgId
it("EN19: A remembered Mate is gone only on its own organization's listing", () => {
  expect(presenceOn(["org-2"])).toEqual({ kind: "remembered", origin: ORIGIN });
  expect(presenceOn(["org-1"])).toEqual({
    kind: "gone",
    evidence: "complete-scope-omits-verified",
  });
});

// witness: packages/client-runtime/src/zerops/environments/targets.ts | if (told === undefined || container === undefined) return listed; → if (listed !== null) return listed;
it("EN-TOLD: A target's container stands as HQ says where HQ names it, and as the listing says where HQ does not; breaks: a Mate waits for the organization's whole service list to learn that its computer restarts", () => {
  const listed = { project: "ACTIVE", service: "ACTIVE", serviceCreated: "2026-12-01" } as const;
  const told = {
    project: "ACTIVE",
    containers: [{ id: "service-1", status: "RESTARTING" }],
  } as const;
  expect(targetPlatform(KEY, told, listed)).toEqual({ ...listed, service: "RESTARTING" });
  expect(targetPlatform(KEY, told, null)).toEqual({ project: "ACTIVE", service: "RESTARTING" });
  expect(targetPlatform("project-1:service-2", told, listed)).toEqual(listed);
  expect(targetPlatform(KEY, undefined, listed)).toEqual(listed);
});
