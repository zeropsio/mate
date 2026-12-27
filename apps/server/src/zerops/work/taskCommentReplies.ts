/**
 * An automated Mate's replies to comments on its changes. A comment reaches it as a follow-up on the change's task;
 * once the run that comment started completes, its last words go to HQ as the reply.
 *
 * @module zerops/work/taskCommentReplies
 */
import type { ConversationId } from "@t3tools/contracts";
import { taskQuestionOf } from "@t3tools/shared/taskQuestion";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { MateEngine } from "../../engine/MateEngine.ts";
import { ZeropsTaskLedger, type ReplyOwed } from "../ZeropsTaskLedger.ts";
import { makeCommentReplyPost } from "./commentReply.ts";

/** How often a reply HQ has not taken is tried again, and how long it is owed: past a weekly usage limit. */
const TRY_AGAIN_MS = 60_000;
const OWED_MS = 8 * 24 * 60 * 60_000;

/** Follows the replies owed: `moved` says a task conversation was read again. */
export const makeTaskCommentReplies = Effect.fn("makeTaskCommentReplies")(function* (
  moved: Stream.Stream<unknown>,
) {
  const engine = yield* MateEngine;
  const ledger = yield* ZeropsTaskLedger;
  const post = yield* makeCommentReplyPost;

  const settle = ({ taskId, commentId }: ReplyOwed) =>
    ledger.update(taskId, (kept) => {
      const { [commentId]: _settled, ...replies } = kept.replies ?? {};
      return { ...kept, replies };
    });

  const look = (owed: ReplyOwed) =>
    Effect.gen(function* () {
      if ((yield* Clock.currentTimeMillis) - owed.at > OWED_MS) return yield* settle(owed);
      const run = yield* engine.taskWord({
        conversationId: owed.conversationId,
        messageId: `comment:${owed.commentId}`,
      });
      if (run?.ended !== true) return;
      // Words the run also owes somebody else, or cut short, are no reply to this comment.
      const said = run.completed && run.alone ? run.lastWords : undefined;
      const { question, rest } = taskQuestionOf(said ?? "");
      const words = [rest, question ?? ""].filter((part) => part.trim() !== "").join("\n\n");
      if (words !== "" && (yield* post(owed, words)) === "open") return;
      yield* settle(owed);
    });

  yield* Effect.forkScoped(
    Stream.runForEach(Stream.merge(Stream.tick(TRY_AGAIN_MS), moved), () =>
      Effect.flatMap(ledger.repliesOwed, (owed) => Effect.forEach(owed, look, { discard: true })),
    ),
  );

  return {
    /** The comment went into the task's conversation: its reply is owed from now on. */
    owe: (taskId: string, commentId: string, number: number, conversationId: ConversationId) =>
      Effect.flatMap(Clock.currentTimeMillis, (at) =>
        ledger.update(taskId, (kept) => ({
          ...kept,
          replies: { ...kept.replies, [commentId]: { number, conversationId, at } },
        })),
      ),
  };
});
