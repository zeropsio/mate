import { MessageId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ChatMessage } from "~/types";
import {
  parsePictureAsk,
  pictureAnswerName,
  pictureAnswersOf,
  pictureAsksPassed,
} from "./pictureAsk.logic";

const at = (minute: number) => `2026-12-13T12:${String(minute).padStart(2, "0")}:00.000Z`;

const FENCE = JSON.stringify({
  do: "design",
  title: "Design the guestbook link preview",
  for: "public/og.png",
  size: "link-preview",
});

const said = (
  id: string,
  minute: number,
  role: "assistant" | "user",
  text: string,
  picture?: string,
): ChatMessage => ({
  id: MessageId.make(id),
  role,
  text,
  turnId: null,
  streaming: false,
  createdAt: at(minute),
  updatedAt: at(minute),
  ...(picture === undefined
    ? {}
    : {
        attachments: [
          {
            type: "image",
            id: `${id}-picture`,
            name: picture,
            mimeType: "image/png",
            sizeBytes: 1024,
          },
        ],
      }),
});

// witness: apps/web/src/components/ask/pictureAsk.logic.ts | askKeyOf(`${item}\n${source.trim()}`) → askKeyOf(source.trim())
it("AK-ASKEDAGAIN: A picture ask the Mate sets up again in a later message is a new ask, waiting on the person, whatever became of the earlier one; breaks: the Mate asks for the same picture again and its card reads Sent at once, or Not answered, with nothing to press", () => {
  const ask = "Here is the card.\n\n```picture-ask\n" + FENCE + "\n```";
  const first = parsePictureAsk(FENCE, "m-1");
  const again = parsePictureAsk(FENCE, "m-4");
  if (first === null || again === null) throw new Error("the fence sets up an ask");
  const messages = [
    said("m-1", 1, "assistant", ask),
    said("m-2", 2, "user", "Here's the design.", pictureAnswerName(first.key, 0, "og.png")),
    said("m-3", 3, "user", "Thanks, looks good."),
    said("m-4", 4, "assistant", ask),
  ];
  expect(pictureAnswersOf(messages).get(first.key)).toEqual(new Set([0]));
  expect(pictureAnswersOf(messages).has(again.key)).toBe(false);

  const passedOnce = [
    said("m-1", 1, "assistant", ask),
    said("m-2", 2, "user", "Not now, later."),
    said("m-4", 4, "assistant", ask),
  ];
  expect(pictureAsksPassed(passedOnce)).toEqual(new Set([first.key]));
});
