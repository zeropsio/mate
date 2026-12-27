import { expect, it } from "@effect/vitest";

import { askForReply, replyWords } from "./commentReply.ts";

// witness: apps/server/src/zerops/work/commentReply.ts | : { told: [COMMENT_REPLY], from: { replyTo: commentId } }; → : { told: [COMMENT_REPLY], from: {} };
it("WM-COMMENTTOLD: An agent told that its last message goes under a comment, for everyone who may open the change, has its message marked with that comment, and any other message gets neither; breaks: words meant for its person alone stand on the change, or a reply it was asked for never does", () => {
  const { told, from } = askForReply("c-1");
  expect(told.join()).toContain("where everyone who may open the change reads it");
  expect(from).toEqual({ replyTo: "c-1" });
  expect(askForReply(undefined)).toEqual({ told: [], from: {} });
});

// witness: apps/server/src/zerops/work/commentReply.ts | run.completed && run.alone && run.replyTo === commentId ? → run.completed && run.alone ?
it("WM-COMMENTPUBLIC: A run's last words are a comment's reply only where its message was marked as asking for that comment's reply and the run completed for it alone; breaks: an answer an earlier version asked for in private is posted on the change after an update", () => {
  const run = { completed: true, alone: true, replyTo: "c-1", lastWords: "It saves the draft." };
  expect(replyWords("c-1", run)).toBe("It saves the draft.");
  expect(replyWords("c-2", run)).toBeUndefined();
  expect(replyWords("c-1", { ...run, replyTo: undefined })).toBeUndefined();
  expect(replyWords("c-1", { ...run, alone: false })).toBeUndefined();
  expect(replyWords("c-1", { ...run, completed: false })).toBeUndefined();
});
