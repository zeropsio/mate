import { expect, it } from "vite-plus/test";

import { pngText, withPngText } from "./pngText.ts";

// witness: packages/shared/src/design/io/pngText.ts | new TextDecoder().decode( → String.fromCharCode(...
it("DIO-PNGTEXT: A picture gives back the words put into it, in any script and as long as a real page's elements make them; breaks: on a long page's picture no element can be picked, and nothing says why", () => {
  // The smallest PNG there is to a reader: the signature and an empty end.
  const png = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const long = JSON.stringify(
    Array.from({ length: 4000 }, (_, at) => ({
      selector: `main > p:nth-of-type(${String(at)})`,
      words: "Příliš žluťoučký kůň",
    })),
  );
  const read = () => pngText(withPngText(png, "mate:boxes", long), "mate:boxes");
  expect(read).not.toThrow();
  expect(read()).toBe(long);
  expect(pngText(png, "mate:boxes")).toBeNull();
});
