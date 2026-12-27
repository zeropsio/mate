/**
 * The Mate's reply to a person's comment on its change: the last words of the turn that comment started, posted under
 * the comment, where everyone who may open the change reads them.
 *
 * @module zerops/work/commentReply
 */
import type { MateCommentNotice, MateMessage } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../../config.ts";
import type { MateEngine } from "../../engine/MateEngine.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";

/** What the Mate's agent hears after the comment itself: where its last message goes. */
export const COMMENT_REPLY =
  "Your last message of this turn is posted as your reply under that comment on the change, where everyone who may open the change reads it. Write it for the person who commented, and leave out anything said only in this conversation.";

/** The comment a notice carries; none for any other message. */
export const commentOf = (message: MateMessage): MateCommentNotice | undefined =>
  message.kind === "notice" && "commentId" in message.about ? message.about : undefined;

type MessageRun = NonNullable<Effect.Success<ReturnType<MateEngine["Service"]["runOf"]>>>;

/**
 * The words to post under the comment: the run's own last words, once it completed for the comment alone. None where
 * a person wrote into its runs or their answer carried them on, as the end may then answer that person instead.
 */
export const commentReplyWords = (
  run: Pick<MessageRun, "end" | "principal" | "message" | "lastWords">,
): string | undefined =>
  run.end?.kind === "completed" && run.principal.kind === "mate" && run.message?.alone === true
    ? run.lastWords?.text
    : undefined;

/**
 * Posts a reply to HQ with the Mate's project key. `settled` once HQ took it or refused it for good (the change
 * closed, the comment gone); `open` while it may still take it. HQ keeps one reply to a comment, so a post told twice
 * is one.
 */
export const makeCommentReplyPost = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  return (about: MateCommentNotice, body: string): Effect.Effect<"settled" | "open"> => {
    if (zerops === undefined) return Effect.succeed("settled");
    const path = `${about.number}/comments/${encodeURIComponent(about.commentId)}/reply`;
    return requestWithMateKey(mateKey, (key) =>
      http.execute(
        HttpClientRequest.post(`${zerops.hqOrigin}/api/mate/changes/${path}`, {
          headers: { authorization: `Project ${key}`, accept: "application/json" },
        }).pipe(HttpClientRequest.bodyJsonUnsafe({ body })),
      ),
    ).pipe(
      Effect.map(({ response }) => response?.status),
      Effect.orElseSucceed(() => undefined),
      Effect.timeoutOrElse({ duration: "10 seconds", orElse: () => Effect.undefined }),
      Effect.tap((status) =>
        status === 204
          ? Effect.void
          : Effect.logWarning("zerops mate messages: HQ did not take a reply to a comment", {
              status,
            }),
      ),
      Effect.map((status) =>
        status === 204 || (status !== undefined && REFUSED_FOR_GOOD.has(status))
          ? "settled"
          : "open",
      ),
    );
  };
});

/** Words HQ cannot take, a change that ended, a comment that is gone or was never handed to this Mate. */
const REFUSED_FOR_GOOD: ReadonlySet<number> = new Set([400, 404, 409, 413]);
