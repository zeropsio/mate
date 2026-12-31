import type { ZeropsCandidate } from "@t3tools/client-runtime/zerops/candidates";
import { expect, it } from "vite-plus/test";

import { groupMatesOf } from "./fixMates";

const mate = (id: string, elsewhereSince?: string) =>
  ({
    key: id,
    group: "ready",
    environmentId: `env-${id}`,
    project: {
      id,
      name: id,
      hq: { appId: "shop", appName: "Shop", kind: "mate", mate: { face: "", elsewhereSince } },
    },
  }) as unknown as ZeropsCandidate;

// witness: apps/web/src/zerops/fixMates.ts | if (mateMovedAwaySince(candidate) !== undefined) return []; → if (false) return [];
it("CDS-MOVEDMATE: A fix and a project's design open on the person's Mates that are here, never on one another organization has; breaks: Fix it hands the work to a Mate nobody here can open", () => {
  expect(
    groupMatesOf({
      groupId: "shop",
      candidates: [mate("juno"), mate("gone", "2026-12-30T10:00:00.000Z")],
      mine: ["juno", "gone"],
      visitedAt: (id) => (id === "env-juno" ? "2026-12-29T10:00:00Z" : undefined),
    }),
  ).toEqual([{ mateProjectId: "juno", mine: true, lastVisitedAt: "2026-12-29T10:00:00Z" }]);
});
