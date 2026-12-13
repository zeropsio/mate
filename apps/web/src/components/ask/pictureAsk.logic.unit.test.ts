import { MessageId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import type { ChatMessage } from "~/types";
import { parsePictureAsk, pictureAnswerName, pictureAnswersOf } from "./pictureAsk.logic";

const at = "2026-12-13T12:00:00.000Z";
const ask = parsePictureAsk(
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

// witness: apps/web/src/components/ask/pictureAsk.logic.ts | underlay: picture?.localPreviewUrl, → underlay: undefined,
it("AK-SENTPICTURES: A picture ask's answered steps carry the pictures the person sent, in their size, a picture still sending counted at once and the browser's own copy kept under the Mate's; breaks: the sent card shows no picture, reads not sent while the picture sends, or blinks empty while the Mate's copy loads", () => {
  const sending = "blob:https://mate.example.test/4f2b";
  const held = "https://mate.example.test/api/assets/cut.png";
  const steps = pictureAnswersOf([
    sent("m-1", 0, { previewUrl: sending }),
    sent("m-2", 1, { previewUrl: held, localPreviewUrl: sending }),
  ]).get(ask!.key);
  expect(steps?.get(0)).toEqual({ url: sending, underlay: undefined, width: 1000, height: 500 });
  expect(steps?.get(1)).toEqual({ url: held, underlay: sending, width: 1000, height: 500 });
});
