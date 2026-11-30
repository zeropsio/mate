import { expect, it } from "vite-plus/test";
import { unresolvedChangeConversation } from "../../design/conversation.fixtures";
import { deriveMessagesTimelineRows } from "../chat/MessagesTimeline.logic";
import { fixRequestPrompt } from "../../zerops/fixRequest";

// witness: apps/web/src/components/chat/MessagesTimeline.logic.ts | ask: "Find out why, fix it, and try again.", → ask: refusal.error,
it("MN+5: A draft repair press prefills the summary and action without copying the tool's diagnostic into the composer", () => {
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
