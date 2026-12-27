import { expect, it } from "vite-plus/test";

import { heardLines } from "./heardLines";

// witness: apps/web/src/components/zerops/designs/frame/heardLines.ts | const one = lines.get(line) ?? { words, nodes: new Map<number, string>() }; → const one = { words, nodes: new Map<number, string>() };
it("FRM-HEARDSTAYS: Mira rewrites a heading while another's change comes to Ben's canvas and its page waits for its fonts, the next one coming over it: the page still shown keeps her line with every letter she types meanwhile, told in the coming page's names, the page that shows holds it in its own names, and a line taken away meanwhile goes from both; breaks: the old heading stands again at Ben's for as long as a page waits, or until her save types her words in once more", () => {
  const lines = heardLines();
  lines.hear("h1", "0.2", "Hot");
  lines.hear("p", "0.5", "Ana and Mira");
  // Page 1 is sent and waits; the canvas tells both lines again in its names, Mira types on.
  lines.sent(1);
  lines.hear("h1", "0.3", "Hot,");
  lines.hear("p", "0.6", "Ana and Mira");
  expect(lines.on(0)).toEqual([
    { node: "0.2", words: "Hot," },
    { node: "0.5", words: "Ana and Mira" },
  ]);
  // Page 2 comes over the waiting page 1; she types on; Ana's line is taken away meanwhile.
  lines.sent(2);
  lines.hear("h1", "0.4", "Hot, c");
  lines.hear("p", null, "");
  expect(lines.on(0)).toEqual([{ node: "0.2", words: "Hot, c" }]);
  // Page 2 shows (page 1 never did): her line stands on it, in its names.
  lines.shown(2);
  expect(lines.on(2)).toEqual([{ node: "0.4", words: "Hot, c" }]);
  expect(lines.on(0)).toEqual([]);
});
