import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";

import { replyPages } from "./pagesThen.logic";

const home = (words: string): DesignText => ({
  file: "home.html",
  revision: words,
  text: `<body><h1>${words}</h1></body>`,
});
const standing = new Map([["home.html", home("Cabins for rent, with Ana's pins")]]);
const then = new Map([["home.html", home("Cabins for rent")]]);

// witness: apps/web/src/components/zerops/designs/app/pagesThen.logic.ts |   if (answer.kind === "lost" || (held === null && answer.kind === "now")) return answer; →   if (answer.kind === "lost" || held === null) return answer;
it("DA-READSTANDS: A reply whose pages as its turn left them are still being read from the history, while others go on drawing and saving, shows the pages as they stand, and the exact pages once they come; breaks: its picture stands an empty box for seconds until the history answers", () => {
  const shown = (answer: Parameters<typeof replyPages>[0]["answer"]) => {
    const pages = replyPages({ answer, held: null, stand: standing, drawn: ["home.html"] });
    return pages.kind === "then" ? pages.files.get("home.html")?.revision : pages.kind;
  };
  expect([shown({ kind: "reading" }), shown({ kind: "then", files: then, assets: null })]).toEqual([
    "Cabins for rent, with Ana's pins",
    "Cabins for rent",
  ]);
});
