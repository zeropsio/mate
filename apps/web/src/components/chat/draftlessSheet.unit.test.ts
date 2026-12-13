import { expect, it } from "vite-plus/test";

import { draftlessSheetTarget } from "./draftlessSheet.logic";

const copy = { repo: "weather", host: "webpool-2", branch: "mate/dashboard" };

// witness: apps/web/src/components/chat/draftlessSheet.logic.ts | if (taskId !== null && groupId !== undefined) return → if (taskId === null && groupId !== undefined) return
it("CS-DRAFTLESSPRESS: A press on the card of work no Draft holds yet opens one place by what the work is: its Board task's own sheet where the work stands in a taken task's chapter, otherwise the sheet of the conversation's own work, a different one for each copy its Mate changes; breaks: a Board task's card opens a second sheet beside the one its Board row opens, or two copies' cards open each other's sheet", () => {
  const asked = draftlessSheetTarget({ taskId: null, groupId: "g1", conversation: "c1", copy });
  expect(asked.kind).toBe("making");
  expect(draftlessSheetTarget({ taskId: "t7", groupId: "g1", conversation: "c1", copy })).toEqual({
    kind: "task",
    groupId: "g1",
    taskId: "t7",
  });
  const other = draftlessSheetTarget({
    taskId: null,
    groupId: "g1",
    conversation: "c1",
    copy: { ...copy, branch: "mate/footer" },
  });
  expect(other).not.toEqual(asked);
});
