import { expect, it } from "vite-plus/test";

import { quotedRequest } from "./composerPictures.ts";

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
