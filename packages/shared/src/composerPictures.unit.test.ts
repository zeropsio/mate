import { expect, it } from "vite-plus/test";

import {
  joinedMessages,
  messageFiles,
  messagePictures,
  quotedRequest,
} from "./composerPictures.ts";

/** A picture Dana sent with her request. */
const picture = (id: string) => ({ type: "image", id, mimeType: "image/png" }) as const;

// witness: packages/shared/src/composerPictures.ts |     words: lines.filter((line) => !LABEL_PATTERN.test(line)).join("\n"), →     words: lines.join("\n"),
it("SH-QUOTE-PICTURES: A request quoted before its work has a name holds the person's words with no picture's label among them and its pictures apart: a request of a picture alone has no words at all, and a label whose image the message lacks is still a picture, one that cannot be shown, never words; breaks: a request of a picture is quoted as “[Picture 1]”, as if the person had written it", () => {
  const sketch = picture("sketch");
  const header = picture("header");
  expect(quotedRequest("[Picture 1]", [sketch])).toEqual({ words: "", pictures: [sketch] });
  expect(
    quotedRequest("make the dashboard look like this\n[Picture 1]\n[Picture 2]", [sketch, header]),
  ).toEqual({ words: "make the dashboard look like this", pictures: [sketch, header] });
  expect(quotedRequest("[Picture 1]\nlike this", [])).toEqual({
    words: "like this",
    pictures: [null],
  });
});

// witness: packages/shared/src/composerPictures.ts | return pictureLabel(before + next - 1); → return pictureLabel(next - 1);
it("SH-JOIN-MESSAGES: Messages said in one turn keep each picture, note, original and file by the words it was sent with, numbered on through the turn, one its message placed nowhere before that message's words; breaks: the second message's instructions are read about the first one's picture", () => {
  const file = (id: string, mimeType = "text/plain") => ({ type: "file", id, mimeType }) as const;
  const [a, b, c] = [picture("a"), picture("b"), picture("c")];
  const original = file("a-original", "image/png");
  const [log, csv, svg] = [file("log"), file("csv"), file("svg", "image/svg+xml")];
  const joined = joinedMessages([
    {
      text: "Header:\n[Picture 1]\nNotes on picture 1:\n1. bigger\n[File 1]",
      attachments: [log, a, original],
    },
    { text: "", attachments: [b] },
    { text: "Footer:\n[Picture 1]\n[File 1]\n[File 2]\n[Picture 2]", attachments: [svg, csv, c] },
  ]);
  expect(joined.texts).toEqual([
    "Header:\n[Picture 1]\nNotes on picture 1:\n1. bigger\n[File 1]",
    "[Picture 2]",
    "Footer:\n[Picture 3]\n[File 2]\n[File 3]\n[Picture 2] ",
  ]);
  const text = joined.texts.join("\n\n");
  expect(messagePictures(text, joined.attachments)).toEqual([
    { n: 1, image: a, original },
    { n: 2, image: b, original: null },
    { n: 3, image: c, original: null },
  ]);
  expect(messageFiles(text, joined.attachments).map((one) => one.file)).toEqual([log, svg, csv]);
  const one: Parameters<
    typeof joinedMessages<ReturnType<typeof file> | ReturnType<typeof picture>>
  >[0] = [
    { text: "Fix this", attachments: [b] },
    { text: "[File 1]", attachments: [csv] },
  ];
  expect(joinedMessages(one)).toEqual({ texts: ["Fix this", "[File 1]"], attachments: [csv, b] });
  const alone = { text: "[Picture 1]\n[Picture 2]", attachments: [a, log] };
  expect(joinedMessages([alone])).toEqual({ texts: [alone.text], attachments: [a, log] });
});
