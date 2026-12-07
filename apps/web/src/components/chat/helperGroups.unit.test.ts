import {
  deriveAgentPanelModel,
  foldSubagentActivities,
} from "@t3tools/client-runtime/state/subagentRuntime";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { helperFailure, helperLaunches, helperWait } from "../../design/helpers.fixtures";
import { deriveWorkLogEntries } from "../../session-logic";
import { helperGroupsOf, helperRecordLine } from "./helperGroups.logic";

function read(activities: ReadonlyArray<OrchestrationThreadActivity>) {
  return helperGroupsOf(
    deriveAgentPanelModel({ agents: foldSubagentActivities(activities) }),
    deriveWorkLogEntries(activities),
  );
}

// witness: apps/web/src/session-logic.ts |       const groupKey = rememberedKey ?? agentSpawnGroupKey(entry); →       const groupKey = rememberedKey ?? (entry.turnId ?? agentSpawnGroupKey(entry));
it("CS+1: Two helper calls in one turn keep separate transcript records at their starts and a calm multi-helper record opens its own group; breaks: the first call absorbs the second and pressing it leads to unrelated work", () => {
  const groups = read(helperLaunches);
  const earlier = groups.get(helperLaunches[0].id)!;
  const later = groups.get(helperLaunches[2].id)!;
  expect([...groups.keys()]).toEqual([helperLaunches[2].id, helperLaunches[0].id]);
  expect(earlier.helpers.map(({ id }) => id)).toEqual(["tests", "research"]);
  expect(helperRecordLine(earlier, undefined, null)).toMatchObject({
    count: 2,
    target: { kind: "group", id: helperLaunches[0].id },
  });
  expect(helperRecordLine(later, undefined, null)).toMatchObject({
    count: 1,
    target: { kind: "helper", id: "migration" },
  });
});

// witness: apps/web/src/components/chat/helperGroups.logic.ts |   if (held) { →   if (held && false) {
it("CS+2: A call held by the tray stands as its count and names, then reads the tray's rule where a lone exception opens its helper and several exceptions open the call's group; breaks: the transcript duplicates live attention or directs people to the wrong helper", () => {
  const failed = read([...helperLaunches, helperFailure]).get(helperLaunches[0].id)!;
  const tray = ["research", "tests", "migration"];
  expect(helperRecordLine(failed, tray, null)).toMatchObject({
    count: 2,
    names: [helperLaunches[1].payload, helperLaunches[0].payload].map(
      (payload) => (payload as { title: string }).title,
    ),
    states: [],
    clock: null,
    tone: null,
    target: { kind: "group", id: helperLaunches[0].id },
  });
  expect(helperRecordLine(failed, undefined, null)).toMatchObject({
    count: 2,
    states: ["1 failed"],
    tone: "failed",
    clock: null,
    target: { kind: "helper", id: "research" },
  });
  const several = read([...helperLaunches, helperWait, helperFailure]).get(helperLaunches[0].id)!;
  expect(helperRecordLine(several, undefined, null)).toMatchObject({
    count: 2,
    names: [],
    tone: "attention",
    target: { kind: "group", id: helperLaunches[0].id },
  });
});
