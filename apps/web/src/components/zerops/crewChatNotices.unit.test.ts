import { crewSnapshotFixture } from "@t3tools/client-runtime/zerops/crew/testing/fixtures";
import { ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewChatNotices } from "./crew/crewChatNotices";

// witness: apps/web/src/components/zerops/crew/crewChatNotices.ts | pending: pending === null || !personWrote ? null : crewPendingNotice(pending), → pending: pending === null ? null : crewPendingNotice(pending),
it("MN-FRESH-WROTE: After a crewmate's job or the crew's goal changed, its conversation says the person's next message starts afresh only where the person wrote in it; breaks: a conversation only the crew ran tells the person of a change that leaves nothing of theirs behind", () => {
  const threadId = ThreadId.make("thread-wren");
  const row = {
    crewmate: { ...crewSnapshotFixture().crewmates[1]!, currentThreadId: threadId },
    pending: { brief: 2, job: null },
  };
  expect(crewChatNotices(row, threadId, false).pending).toBeNull();
  expect(crewChatNotices(row, threadId, true).pending).not.toBeNull();
});
