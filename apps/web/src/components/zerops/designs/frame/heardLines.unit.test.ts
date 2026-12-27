import { expect, it } from "vite-plus/test";

import { heardLines } from "./heardLines";

// witness: apps/web/src/components/zerops/designs/frame/heardLines.ts | if (one.page < page) lines.delete(line); → if (one.page <= page) lines.delete(line);
it("FRM-HEARDSTAYS: Mira lets go of the heading she rewrote, and before her save another's change comes to Ben's canvas, its page waiting for its fonts: her words, told again for that page, stand on it once it shows, alone or beside Ana's in one line, and the old page's names go; breaks: the old heading stands again at Ben's for seconds, until her save types her words in once more", () => {
  const lines = heardLines();
  lines.hear("home\u0000h1", "0.2", "Hot, cold, hot again.");
  expect(lines.on(0)).toEqual([{ node: "0.2", words: "Hot, cold, hot again." }]);
  // Another's change: page 1 is sent, the canvas tells the line again in its names at once, and
  // the frame shows page 1 only after (fonts, pictures, or asleep).
  lines.sent(1);
  lines.hear("home\u0000h1", "0.3", "Hot, cold, hot again.");
  lines.hear("home\u0000p", "0.4", "Ana and Mira both typed here");
  lines.shown(1);
  expect(lines.on(1)).toEqual([
    { node: "0.3", words: "Hot, cold, hot again." },
    { node: "0.4", words: "Ana and Mira both typed here" },
  ]);
  // A line told for page 1 and never again goes once page 2 shows: its names are page 1's.
  lines.sent(2);
  lines.shown(2);
  expect(lines.on(2)).toEqual([]);
});
