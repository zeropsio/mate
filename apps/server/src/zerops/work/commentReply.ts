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
import type { MateEngine } from "../../engine/MateEngine.ts";
import { requestWithMateKey, ZeropsMateKey } from "../ZeropsMateKey.ts";

/** What the Mate's agent hears after the comment itself: where its last message goes. */
export const COMMENT_REPLY =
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

type MessageRun = NonNullable<Effect.Success<ReturnType<MateEngine["Service"]["runOf"]>>>;

/**
 * The words to post under the comment: the run's own last words, once it completed for the comment alone. None where
 * a person wrote into its runs or their answer carried them on, as the end may then answer that person instead, nor
 * where the agent was never told its last message is posted (a comment an earlier version delivered).
 */
export const commentReplyWords = (
  run: Pick<MessageRun, "end" | "principal" | "message" | "lastWords">,
): string | undefined =>
  run.end?.kind === "completed" &&
  run.principal.kind === "mate" &&
  run.message?.alone === true &&
  run.message.told?.includes(COMMENT_REPLY) === true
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
