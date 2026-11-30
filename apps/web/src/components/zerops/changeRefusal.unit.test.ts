import { expect, it } from "vite-plus/test";
import { unresolvedChangeConversation } from "../../design/conversation.fixtures";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { fixRequestPrompt } from "../../zerops/fixRequest";
import { setupFailureEvidence } from "../../design/mate-notice.fixtures";
import { setupFailedNotice } from "../chat/conversationNotices";

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | ask: "Find out why, fix it, and try again.", → ask: refusal.error,
it("MN265: A draft repair press prefills the summary and action without copying the tool's diagnostic into the composer", () => {
  const timeline = unresolvedChangeConversation.props.timeline.timeline;
  const rows = deriveMessagesTimelineRows({
    timelineEntries: timeline.timelineEntries,
    isWorking: timeline.isWorking,
    activeTurnStartedAt: timeline.activeTurnStartedAt,
    mate: { name: "Nova", projectId: "design-nova" },
  });
  const refusals = rows.flatMap((row) =>
    row.kind === "event" && row.event.type === "failed" && row.event.changeRefusal !== undefined
      ? [row.event.changeRefusal]
      : [],
  );
  expect(refusals.length).toBeGreaterThan(0);
  for (const refusal of refusals) {
    expect(refusal.fix).not.toBeNull();
    const prompt = fixRequestPrompt(refusal.fix!.problem, new Date(0));
    expect(prompt).toContain(refusal.cause.replace(/\.$/u, ""));
    expect(prompt).not.toContain(refusal.error);
  }
});

// witness: apps/web/src/components/chat/conversationNotices.tsx | if (input.working) return notice; → if (!input.working) return notice;
it("MN267: A setup failure offers a repair only while its conversation is at rest", () => {
  const working = setupFailedNotice({ ...setupFailureEvidence, working: true });
  const resting = setupFailedNotice({ ...setupFailureEvidence, working: false });
  expect(working.action).toBeUndefined();
  expect(resting.action?.onAction).toBe(setupFailureEvidence.onHandOver);
  expect(working.id).toBe(resting.id);
});

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | .findLast((row) => row !== null); → .find((row) => row !== null);
it('MN291: A turn that failed to prepare a draft more than once tells its last refusal, once; breaks: the same "Draft needs attention" line repeats under the answer for every try', () => {
  const timeline = unresolvedChangeConversation.props.timeline.timeline;
  const rows = deriveMessagesTimelineRows({
    timelineEntries: timeline.timelineEntries,
    isWorking: timeline.isWorking,
    activeTurnStartedAt: timeline.activeTurnStartedAt,
    mate: { name: "Nova", projectId: "design-nova" },
  });
  const errors = rows.flatMap((row) =>
    row.kind === "event" && row.event.type === "failed" && row.event.changeRefusal !== undefined
      ? [row.event.changeRefusal.error]
      : [],
  );
  expect(errors).toEqual(['No working copy was found for branch "hide-sold-out-products".']);
});
