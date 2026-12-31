import { expect, it } from "vite-plus/test";

import { wordsOfPicture } from "./pictures.ts";

// witness: packages/shared/src/design/pictures.ts |     .replace(/-(?=\d*[a-f])[0-9a-f]{8}$/u, "") →     .replace(/-(?=\d*[a-f])[0-9a-f]{8}$/u, "$&")
it("DSG-PICTURE-WORDS: A picture is shown by its file's words, without the folder, the ending or the eight letters a made picture's file ends in; eight digits are a person's own and stay; breaks: a made picture reads as the same bird in warm evening 28005bc3 in the Fill row", () => {
  const rows: ReadonlyArray<readonly [file: string, shown: string]> = [
    ["assets/my-cake.jpg", "my cake"],
    ["assets/the-same-bird-in-warm-evening-28005bc3.png", "the same bird in warm evening"],
    ["assets/egret-cutout-1a2b3c4d.webp", "egret cutout"],
    ["assets/Juno_portrait 2.png", "Juno portrait 2"],
    ["assets/deadbeef.png", "deadbeef"],
    ["assets/photo-20261231.jpg", "photo 20261231"],
  ];
  for (const [file, shown] of rows) expect(wordsOfPicture(file), file).toBe(shown);
});
