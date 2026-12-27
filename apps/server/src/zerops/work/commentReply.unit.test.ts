import { expect, it } from "@effect/vitest";
import { ItemId } from "@t3tools/contracts";

import { COMMENT_REPLY, commentReplyWords } from "./commentReply.ts";

// witness: apps/server/src/zerops/work/commentReply.ts | run.message.told?.includes(COMMENT_REPLY) === true → run.message.told !== undefined
it("WM-COMMENTPUBLIC: A run's last words are a comment's reply only where the agent was told they are posted and the run completed for the comment alone; breaks: an answer an earlier version asked for in private is posted on the change after an update", () => {
  const words = (told: string | undefined, alone = true) =>
    commentReplyWords({
      end: { kind: "completed" },
      principal: { kind: "mate", messageId: "m-1", ownerUserId: "u-1" },
      message: { opened: true, reached: true, alone, ...(told === undefined ? {} : { told }) },
      lastWords: { itemId: ItemId.make("i-1"), text: "It saves the draft." },
    });
  expect(words(`A comment.\n\n${COMMENT_REPLY}`)).toBe("It saves the draft.");
  expect(words(`A comment.\n\n${COMMENT_REPLY}`, false)).toBeUndefined();
  expect(words("A comment.")).toBeUndefined();
  expect(words(undefined)).toBeUndefined();
});
