/**
 * `make_media`: any coding agent's verb for a picture or a video made on the key HQ spends, into a
 * design's `assets/`, served to every person's thread beside `queue_after_this`. Who asked is the
 * person whose turn it runs in, so their own key pays only for their own asks. A picture's call
 * waits for its file and answers its path and cost; a video's first call answers its price, the
 * second (with that price) its path: the Mate writes the file there once it is made, whether the
 * turn goes on or not. The agent puts the file in the page itself.
 */
import type { MadeKind, ThreadId } from "@t3tools/contracts";
import { madeRefusalWords } from "@t3tools/shared/hqMade";
import { videoPrice } from "@t3tools/shared/madePrice";
import { usdWords } from "@t3tools/shared/usageFormat";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import type { ThreadTool } from "../../spi/threadToolPolicy.ts";
import { type DesignMakesShape, madeName, PICTURE_WAIT } from "./designMakes.ts";
import { madeSaid, wordsNeeded } from "./madePrompt.ts";

const NAME = "make_media";

const answer = (text: string, isError = false) => ({ text, isError });

const PICTURE_ACTS = new Set(["new", "another", "change", "wider", "cutout"]);

const text = (input: unknown, key: string): string | undefined => {
  const value =
    typeof input === "object" && input !== null
      ? (input as Record<string, unknown>)[key]
      : undefined;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
};
const number = (input: unknown, key: string): number | undefined => {
  const value =
    typeof input === "object" && input !== null
      ? (input as Record<string, unknown>)[key]
      : undefined;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

export const makeMediaTool = (deps: {
  readonly makes: DesignMakesShape;
  /**
   * The person whose turn the thread runs now, by Zerops user id; none where nobody is known (a
   * task's turn); a failure where it could not be read.
   */
  readonly askerOf: (threadId: ThreadId) => Effect.Effect<string | null, "unreadable">;
  readonly newId: Effect.Effect<string>;
  readonly threadId: ThreadId;
  /** The conversation the thread is of, whose copy of the design gets the file before the answer. */
  readonly conversation?: string | undefined;
}): ThreadTool => ({
  name: NAME,
  description:
    "Make a picture or a video on the key the organization or the person pays HQ with, into a design's assets/ folder. Every call costs money: make one at a time, only when the person asked for a picture or video or the page needs one, and say what it cost. A picture's call waits for the file and answers its path. A video's first call answers its price: call again with that `price` to make it; the path is answered at once and the file comes there in a few minutes. Put the file in the page yourself (`<img src>`, or `<video src autoplay muted loop playsinline>`). Use your own image tool instead where you have one.",
  inputSchema: {
    type: "object",
    properties: {
      kind: { type: "string", enum: ["picture", "video"] },
      act: {
        type: "string",
        enum: ["new", "another", "change", "wider", "cutout"],
        description:
          "A picture's: new from words; another take, change by words, wider, or cutout of `from`.",
      },
      words: {
        type: "string",
        description:
          "What is in it, what changes, or what happens in the video; for another, wider and cutout only what should differ, if anything.",
      },
      design: {
        type: "string",
        description:
          "The design: its folder's name, as the guide names it, or any path to it or to your copy of it.",
      },
      from: {
        type: "string",
        description:
          "A picture of the design's own to start from, or a video's first frame: assets/x.png, its name, or its path.",
      },
      ratio: {
        type: "string",
        description: "Its shape, 16:9, 1:1, 4:3…; the model's first where absent.",
      },
      seconds: { type: "number", description: "A video's length, as the price answer lists them." },
      price: { type: "number", description: "A video's price as the first call answered it." },
    },
    required: ["kind", "design"],
    additionalProperties: false,
  },
  run: (input) =>
    Effect.gen(function* () {
      const kind = text(input, "kind");
      if (kind !== "picture" && kind !== "video") return answer("kind: picture or video.", true);
      const made: MadeKind = kind;
      const design = text(input, "design");
      if (design === undefined) return answer("design: the design's folder.", true);
      const act = kind === "video" ? "video" : (text(input, "act") ?? "new");
      if (kind === "picture" && !PICTURE_ACTS.has(act))
        return answer("act: new, another, change, wider or cutout.", true);
      // Another take, a wider one and a cutout are said by their act; their words are optional.
      const words = text(input, "words") ?? "";
      if ((words === "" && wordsNeeded(made, act)) || words.length > 4000)
        return answer("words: what is in it, 1 to 4,000 characters.", true);
      const from = text(input, "from");
      if (act !== "new" && act !== "video" && from === undefined)
        return answer("from: the design's picture this act starts from.", true);
      const asker = yield* Effect.result(deps.askerOf(deps.threadId));
      if (asker._tag === "Failure")
        return answer("Whose turn this is could not be read now; nothing was asked.", true);
      const askedBy = asker.success;
      const offer = yield* Effect.result(deps.makes.offer(made, askedBy));
      if (offer._tag === "Failure") return answer(offer.failure.message, true);
      if (offer.success.payer === null)
        return answer(madeRefusalWords({ reason: offer.success.reason ?? "no-key" }, made), true);
      const model = offer.success.models.find((one) => one.kind === made && one.acts.includes(act));
      if (model === undefined) return answer(`No model offered makes that ${kind} here.`, true);
      const ratio = text(input, "ratio") ?? model.ratios[0] ?? "1:1";
      if (!model.ratios.includes(ratio))
        return answer(`ratio: one of ${model.ratios.join(", ")}.`, true);
      const seconds =
        kind === "video"
          ? (number(input, "seconds") ?? model.seconds?.[1] ?? model.seconds?.[0])
          : undefined;
      if (kind === "video" && (seconds === undefined || !(model.seconds ?? []).includes(seconds)))
        return answer(`seconds: one of ${(model.seconds ?? []).join(", ")}.`, true);
      const price =
        kind === "video" && seconds !== undefined
          ? videoPrice(model.perSecondUsd ?? 0, seconds)
          : model.aboutUsd;
      const given = number(input, "price");
      if (kind === "video" && given === undefined)
        return answer(
          `A ${seconds} s video on ${model.name} costs ${usdWords(price ?? 0)}. Call again with price ${price} to make it, after the person agreed where they asked for none.`,
        );
      const name = madeName(madeSaid(act, words, from), made, yield* deps.newId);
      const asked = yield* Effect.result(
        deps.makes.agentMake({
          path: design,
          kind: made,
          act,
          model: model.id,
          words,
          ratio,
          seconds,
          price: given,
          from,
          name,
          askedBy,
          conversation: deps.conversation,
        }),
      );
      if (asked._tag === "Failure") return answer(asked.failure.message, true);
      if (kind === "video")
        return answer(
          `Asked, ${usdWords(asked.success.accepted.price)}: the video is written to ${name}.mp4 in a few minutes. Put it in the page now.`,
        );
      const ended = yield* asked.success.made.pipe(Effect.timeoutOption(PICTURE_WAIT));
      if (Option.isNone(ended))
        return answer(
          `The picture is not in yet; it comes to ${name} with its kind's ending once made.`,
        );
      return ended.value._tag === "made"
        ? answer(
            `Made ${ended.value.file}, ${usdWords(ended.value.costUsd ?? asked.success.accepted.price)}.`,
          )
        : answer(ended.value.words, true);
    }).pipe(
      Effect.catchCause(() =>
        Effect.succeed(answer("make_media broke; nothing more was asked.", true)),
      ),
    ),
});
