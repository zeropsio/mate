import { expect, it } from "@effect/vitest";
import { ConversationId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ServerConfig from "../../config.ts";
import { MateEngine } from "../../engine/MateEngine.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "../ZeropsMateKey.ts";
import { emptyTaskEntry, ZeropsTaskLedger, type TaskEntry } from "../ZeropsTaskLedger.ts";
import { makeTaskCommentReplies } from "./taskCommentReplies.ts";

const conversationId = ConversationId.make("tasks");

// witness: apps/server/src/zerops/work/taskCommentReplies.ts | taskQuestionOf(replyWords(owed.commentId, run) ?? "") → taskQuestionOf(run.lastWords ?? "")
it.effect(
  "WM-TASKREPLY: An automated Mate's last words after a comment on its change are posted under the comment once its run completed, tried again until HQ takes them, and posted once; a run cut, shared with somebody else's words or never asked for the reply posts nothing; breaks: a person's comment on an automated Mate's change is answered only where nobody of the change reads it",
  () =>
    Effect.gen(function* () {
      const walk = (runs: ReadonlyArray<unknown>, statuses: ReadonlyArray<number>) =>
        Effect.gen(function* () {
          const entries = new Map<string, TaskEntry>();
          const posts: Array<string> = [];
          const left = [...statuses];
          const seen = [...runs];
          const ledger = {
            repliesOwed: Effect.sync(() =>
              [...entries].flatMap(([taskId, entry]) =>
                Object.entries(entry.replies ?? {}).map(([commentId, owed]) => ({
                  taskId,
                  commentId,
                  ...owed,
                })),
              ),
            ),
            update: (taskId: string, change: (entry: TaskEntry) => TaskEntry) =>
              Effect.sync(() => {
                const next = change(entries.get(taskId) ?? emptyTaskEntry);
                entries.set(taskId, next);
                return next;
              }),
          };
          const http = HttpClient.make((request) =>
            Effect.sync(() => {
              const status = left.shift() ?? 500;
              const body =
                request.body._tag === "Uint8Array"
                  ? new TextDecoder().decode(request.body.body)
                  : "";
              posts.push(`${request.method} ${request.url} ${body} ${status}`);
              return HttpClientResponse.fromWeb(request, new Response(null, { status }));
            }),
          );
          const replies = yield* makeTaskCommentReplies(Stream.never).pipe(
            Effect.provideService(MateEngine, {
              taskWord: () => Effect.sync(() => (seen.length > 1 ? seen.shift() : seen[0])),
            } as never),
            Effect.provideService(ZeropsTaskLedger, ledger as never),
            Effect.provideService(HttpClient.HttpClient, http),
            Effect.provideService(ZeropsMateKey, snapshotOnlyReader("key")),
            Effect.provideService(ServerConfig.ServerConfig, {
              zerops: { hqOrigin: "https://hq.test" },
            } as never),
          );
          yield* TestClock.adjust("1 second");
          yield* replies.owe("task-1", "c-1", 5, conversationId);
          yield* TestClock.adjust("5 minutes");
          return { posts, owed: Object.keys(entries.get("task-1")?.replies ?? {}) };
        }).pipe(Effect.scoped);
      const on = { ended: false, completed: false, alone: true };
      const said = { ended: true, completed: true, alone: true, lastWords: "It saves the draft." };
      const done = { ...said, replyTo: "c-1" };
      const post =
        'POST https://hq.test/api/mate/changes/5/comments/c-1/reply {"body":"It saves the draft."}';
      expect(yield* walk([on, done], [503, 204])).toEqual({
        posts: [`${post} 503`, `${post} 204`],
        owed: [],
      });
      const asks = { ...done, lastWords: "It saves the draft.\nQUESTION: Shall it send it too?" };
      expect((yield* walk([asks], [204])).posts).toEqual([
        `${post.replace("draft.", "draft.\\n\\nShall it send it too?")} 204`,
      ]);
      expect(yield* walk([{ ...done, alone: false }], [])).toEqual({ posts: [], owed: [] });
      expect(yield* walk([{ ...done, completed: false }], [])).toEqual({ posts: [], owed: [] });
      expect(yield* walk([said], [])).toEqual({ posts: [], owed: [] });
      expect(yield* walk([on], [])).toEqual({ posts: [], owed: ["c-1"] });
    }),
);
