import { agentCard } from "@t3tools/shared/agentCards";
import { MessageId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ChatMessage } from "~/types";
import { pictureAnswerName, pictureAnswersOf } from "./pictureAsk.logic";

const at = "2026-12-13T12:00:00.000Z";
const ask = agentCard(
  "picture-ask",
  JSON.stringify({
    do: "edit",
    title: "Cut out",
    tool: "remove-background",
    pictures: ["/a.jpg", "/b.jpg"],
  }),
);

const sent = (id: string, step: number, picture: object): ChatMessage => ({
  id: MessageId.make(id),
  role: "user",
  text: "Here it is.",
  turnId: null,
  streaming: false,
  createdAt: at,
  updatedAt: at,
  attachments: [
    {
      type: "image",
      id: `${id}-picture`,
      name: pictureAnswerName(ask!.key, step, "cut.png"),
      mimeType: "image/png",
      sizeBytes: 1024,
      width: 1000,
      height: 500,
      ...picture,
    },
  ],
});

// witness: apps/web/src/components/ask/pictureAsk.logic.ts | picture: isImageAttachment(attachment) ? attachment : undefined → picture: "previewUrl" in attachment ? attachment : undefined
it("AK-SENTPICTURES: A picture ask's answered steps carry the picture the person sent for each: one still sending, one sent, and one read back from the conversation, which carries no address of its own; breaks: the sent card shows a blank square or reads not answered after a reload or on another device, or reads not sent while the picture sends", () => {
  const sending = "blob:https://mate.example.test/4f2b";
  const steps = pictureAnswersOf([
    sent("m-1", 0, { previewUrl: sending }),
    sent("m-2", 1, { localPreviewUrl: sending }),
    sent("m-3", 2, {}),
  ]).get(ask!.key);
  expect([0, 1, 2].map((step) => steps?.get(step)?.picture?.id)).toEqual([
    "m-1-picture",
    "m-2-picture",
    "m-3-picture",
  ]);
});
