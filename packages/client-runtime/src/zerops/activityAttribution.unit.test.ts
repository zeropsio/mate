import { expect, it } from "vite-plus/test";

import { attributeActivity } from "./activity/attribution.ts";
import type { ActivityProcess } from "./activity/dto.ts";

const build = (id: string, appVersionId: string, created: string): ActivityProcess => ({
  id,
  projectId: "project-juno",
  serviceStackIds: ["service-api"],
  status: "RUNNING",
  actionName: "stack.build",
  created,
  appVersion: { id: appVersionId, status: "BUILDING" },
});

// witness: packages/client-runtime/src/zerops/activity/attribution.ts | (seen.size > 1 ? [serviceId] : []) → (seen.size > 2 ? [serviceId] : [])
it("ZV-UNDECIDED: A running deploy known only by its service and start shows the one deploy begun there in its window, and none once a second began there, saying which service is undecided; breaks: a deploy another conversation starts on the same service a minute later takes over the card's steps and build log", () => {
  const own = build("process-own", "version-own", "2026-12-26T10:00:02Z");
  const later = build("process-later", "version-later", "2026-12-26T10:01:00Z");
  const read = (processes: ReadonlyArray<ActivityProcess>) =>
    attributeActivity({
      processes,
      projectId: "project-juno",
      serviceIds: ["service-api"],
      startedAtMs: Date.parse("2026-12-26T10:00:00Z"),
      kind: "deploy",
    });
  expect(read([own])).toEqual({ stepSource: own, chips: [], projectMismatch: false });
  expect(read([own, later])).toEqual({
    chips: [],
    undecided: ["service-api"],
    projectMismatch: false,
  });
});
