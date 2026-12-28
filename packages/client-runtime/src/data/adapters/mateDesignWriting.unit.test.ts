import { expect, it } from "vite-plus/test";
import type { MateDesignWritingValue } from "../families/mateDesignWriting.ts";
import { foldWriting } from "./mateDesignWriting.ts";

const NONE: MateDesignWritingValue = new Map();

// witness: packages/client-runtime/src/data/adapters/mateDesignWriting.ts | if (word.at > 0 && (!same || was.text.length !== word.at)) return held; → if (word.at > 0 && !same) return held;
it("AD-WRITINGFOLD: A page being written grows only where the Mate's word follows what is held, keeps the row it was told first, and ends as written or failed; a word that does not follow is left out, and the page's next call starts it anew; breaks: a word lost on the way turns Juno's growing Home into broken text", () => {
  let pages = foldWriting(NONE, {
    call: "c1",
    file: "home.html",
    at: 0,
    text: "<body><h1>Old",
    place: { at: 7, n: 0 },
  });
  pages = foldWriting(pages, { call: "c1", file: "home.html", at: 13, text: " Pier</h1>" });
  // Out of step: it says it follows a text longer than the one held.
  const skipped = foldWriting(pages, { call: "c1", file: "home.html", at: 99, text: "<p>x" });
  expect(skipped).toBe(pages);
  expect(pages.get("home.html")).toEqual({
    call: "c1",
    text: "<body><h1>Old Pier</h1>",
    whole: false,
    ended: null,
    place: { at: 7, n: 0 },
  });
  const failed = foldWriting(pages, {
    call: "c1",
    file: "home.html",
    at: 0,
    text: null,
    failed: true,
  });
  expect(failed.get("home.html")?.ended).toBe("failed");
  const written = foldWriting(pages, { call: "c1", file: "home.html", at: 0, text: null });
  expect(written.get("home.html")?.ended).toBe("written");
  const again = foldWriting(written, { call: "c2", file: "home.html", at: 0, text: "<body>" });
  expect(again.get("home.html")).toEqual({
    call: "c2",
    text: "<body>",
    whole: false,
    ended: null,
    place: null,
  });
});
