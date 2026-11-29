import { TurnId } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { assert, expect, it } from "vite-plus/test";

import { twoDraftReport, twoDraftWaits } from "../../design/change-rows.fixtures";
import { stateElement } from "../../design/mount";
import projectWaits from "../../design/project-waits.flow";
import type { TimelineEntry } from "../../session-logic";
import { deriveConversationStructure, deriveOutcome } from "../chat/conversation.logic";
import { resultRows } from "../chat/runResult.logic";
import { projectWaitGroups } from "./project/projectPage.logic";

function handover(
  turnId: TurnId,
  action: "open-change" | "describe-change",
  number: number,
): TimelineEntry {
  const id = `${turnId}:${number}:${action}`;
  const createdAt = "2026-01-15T08:15:00.000Z";
  return {
    kind: "generic-call",
    id,
    createdAt,
    entry: {
      id,
      createdAt,
      turnId,
      label: "zerops_workflow",
      tone: "tool",
      toolInput: { action },
      toolLifecycleStatus: "completed",
      detail: JSON.stringify({
        pullRequest: number,
        pullRequestUrl: `https://hq.example.test/changes/project/web/${number}`,
      }),
    },
  };
}

// witness: apps/web/src/components/chat/conversation.logic.ts | changes: turnChanges(turn), → changes: turnChanges(turn).slice(-1),
it("MN186: A turn that makes two drafts offers a separate review for each, once per draft; breaks: the first draft has no card in chat.", () => {
  const first = TurnId.make("two-drafts");
  const next = TurnId.make("update-one-draft");
  const { turns } = deriveConversationStructure({
    timelineEntries: [
      handover(first, "open-change", 5),
      handover(first, "describe-change", 5),
      handover(first, "open-change", 6),
      handover(first, "describe-change", 6),
      handover(next, "describe-change", 6),
    ],
    latestTurn: null,
    runningTurnId: null,
    isWorking: false,
    activeTurnStartedAt: null,
  });
  const [turn, later] = turns;
  assert(turn !== undefined && later !== undefined);
  const outcome = deriveOutcome({ turn, landed: [] });
  assert(outcome !== null);
  expect(resultRows(outcome)).toEqual([]);
  expect(resultRows(outcome, twoDraftReport.facts).map((row) => row.action)).toMatchObject([
    {
      kind: "review",
      target: { kind: "change", groupId: "project", repository: "web", number: 5 },
    },
    {
      kind: "review",
      target: { kind: "change", groupId: "project", repository: "web", number: 6 },
    },
  ]);
  const earlier = deriveOutcome({ turn, landed: [], later: [later] });
  assert(earlier !== null);
  expect(resultRows(earlier, twoDraftReport.facts).map((row) => row.key)).toEqual(["change:web#5"]);
});

// witness: apps/web/src/components/zerops/project/ProjectWaits.tsx | <SectionHeader count={count} id="pp-waits" title="Waiting on you" /> → <SectionHeader count={groups.length} id="pp-waits" title="Waiting on you" />
it("MN187: The project page's Waiting on you count counts each change row when one Mate has two drafts; breaks: the heading reads one over two rows.", () => {
  const [group] = twoDraftWaits.groups;
  assert(group !== undefined);
  const flow = { pullRequests: group.rows.map((pull) => ({ pull })) };
  expect(projectWaitGroups(flow, [group])[0]?.rows).toEqual(group.rows);

  const markup = renderToStaticMarkup(stateElement(projectWaits, "two-drafts"));
  const rows = [...markup.matchAll(/data-zerops-change="([^"]+)"/gu)].map((match) => match[1]);
  const count = markup.match(/<\/h2><span[^>]*>(\d+)<\/span>/u)?.[1];
  expect(rows).toEqual(["web#5", "web#6"]);
  expect(count).toBe(String(rows.length));
});
