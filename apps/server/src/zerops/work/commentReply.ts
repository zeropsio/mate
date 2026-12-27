/**
 * The Mate's reply to a person's comment on its change: the last words of the turn that comment started, posted under
 * the comment, where everyone who may open the change reads them.
 *
 * @module zerops/work/commentReply
 */
import {
  MATE_MESSAGE_ANSWER_MAX,
  type MateCommentNotice,
  type MateMessage,
  type MateTaskMessage,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";

import * as ServerConfig from "../../config.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";

/** What the Mate's agent hears after the comment itself: where its last message goes. */
const COMMENT_REPLY =
  "Your last message of this turn is posted as your reply under that comment on the change, where everyone who may open the change reads it. Write it for the person who commented, and leave out anything said only in this conversation.";

/** An answer cut to at most {@link MATE_MESSAGE_ANSWER_MAX} characters, a trailing "…" when cut. */
export const answerWordsOf = (text: string): string => {
  const characters = Array.from(text.trim());
  return characters.length <= MATE_MESSAGE_ANSWER_MAX
    ? characters.join("")
    : `${characters.slice(0, MATE_MESSAGE_ANSWER_MAX - 1).join("")}…`;
};

/** The comment a notice carries; none for any other message. */
export const commentOf = (message: MateMessage): MateCommentNotice | undefined =>
  message.kind === "notice" && "commentId" in message.about ? message.about : undefined;

/** The comment a follow-up on an automated Mate's task carries: HQ names it in the follow-up's id. */
export const commentIdOf = (message: Pick<MateTaskMessage, "id">): string | undefined =>
  message.id.startsWith("comment:") ? message.id.slice("comment:".length) : undefined;

/**
 * Asks the agent for a reply to a comment: what it hears after the comment's own words, and the mark on the message's
 * item (`ItemFrom.replyTo`) by which its words may be posted. Both are made here alone, so neither goes without the
 * other; for no comment, neither.
 */
export const askForReply = (
  commentId: string | undefined,
): { readonly told: ReadonlyArray<string>; readonly from: { readonly replyTo?: string } } =>
  commentId === undefined
    ? { told: [], from: {} }
    : { told: [COMMENT_REPLY], from: { replyTo: commentId } };

/**
 * The words to post under the comment: the run's own last words, once it completed for the comment alone and its
 * message was marked as asking for this comment's reply.
 */
export const replyWords = (
  commentId: string,
  run: {
    readonly completed: boolean;
    readonly alone: boolean;
    readonly replyTo?: string | undefined;
    readonly lastWords?: string | undefined;
  },
): string | undefined =>
  run.completed && run.alone && run.replyTo === commentId ? run.lastWords : undefined;

/**
 * Posts a reply to HQ with the Mate's project key. `settled` once HQ took it or refused it for good (the change
 * closed, the comment gone); `open` while it may still take it. HQ keeps one reply to a comment, so a post told twice
 * is one.
 */
export const makeCommentReplyPost = Effect.gen(function* () {
  const { zerops } = yield* ServerConfig.ServerConfig;
  const mateKey = yield* ZeropsMateKey;
  const http = yield* HttpClient.HttpClient;
  return (
    about: Pick<MateCommentNotice, "number" | "commentId">,
    body: string,
  ): Effect.Effect<"settled" | "open"> => {
    if (zerops === undefined) return Effect.succeed("settled");
    const path = `${about.number}/comments/${encodeURIComponent(about.commentId)}/reply`;
    return requestWithMateKey(mateKey, (key) =>
      http.execute(
        HttpClientRequest.post(`${zerops.hqOrigin}/api/mate/changes/${path}`, {
          headers: { authorization: `Project ${key}`, accept: "application/json" },
        }).pipe(HttpClientRequest.bodyJsonUnsafe({ body: answerWordsOf(body) })),
      ),
    ).pipe(
      Effect.timeout("10 seconds"),
      Effect.flatMap(({ response }) =>
        response?.status === 204
          ? Effect.succeed("settled" as const)
          : Effect.logWarning("zerops mate messages: HQ did not take a reply to a comment", {
              status: response?.status,
            }).pipe(
              Effect.as(
                response !== undefined && REFUSED_FOR_GOOD.has(response.status)
                  ? ("settled" as const)
                  : ("open" as const),
              ),
            ),
      ),
      Effect.catch((error) =>
        Effect.logWarning("zerops mate messages: HQ did not answer a reply to a comment", {
          reason: error._tag,
        }).pipe(Effect.as("open" as const)),
      ),
    );
  };
});

/** Words HQ cannot take, a change that ended, a comment that is gone or was never handed to this Mate. */
const REFUSED_FOR_GOOD: ReadonlySet<number> = new Set([400, 404, 409, 413]);
