import { expect, it } from "vite-plus/test";

import { readScreen } from "@t3tools/shared/design/tree";

import { fieldWordsStand } from "./fieldWords";

const page = (box: string, line: string, other = "Fig") =>
  `<title>Home</title>\n<body>\n  <div class="${box}">Box</div>\n  <p class="text-xl left-4">${line}</p>\n  <p>${other}</p>\n</body>\n`;
const lineOf = (text: string) =>
  [...readScreen(text).nodes.values()].find((node) =>
    node.attributes.get("class")?.includes("text-xl"),
  )!.id;

// witness: apps/web/src/components/zerops/designs/canvas/fieldWords.ts |           : { tag: tagOf(run.node), runs: marked(run.runs, tagOf) }, →           : { tag: "", runs: marked(run.runs, tagOf) },
it("CNV-FIELDWORDS: An open field's words are laid anew only where its element's words or their marks changed: a change elsewhere, another text, the element's own colour or place, a bold's colour inside it leave them standing; its words, a bold among them, a break, or the element gone or made anew do not; breaks: a colleague's nudge of another box resets the field, and her chosen word, her composition or her caret are lost", () => {
  const was = page("left-0", "Hello <b>bold</b> world");
  const stands = (now: string, node = lineOf(now)) => fieldWordsStand(was, lineOf(was), now, node);
  expect([
    stands(page("left-8", "Hello <b>bold</b> world")),
    stands(page("left-0", "Hello <b>bold</b> world", "Fig tree")),
    stands(was.replace("text-xl left-4", "text-xl left-4 text-red-500")),
    stands(was.replace("text-xl left-4", "text-xl left-20")),
    stands(was.replace("<b>", '<b class="text-blue-600">')),
    stands(page("left-0", "Hello <b>bold</b> world!")),
    stands(page("left-0", "Hello <i>bold</i> world")),
    stands(page("left-0", "Hello <b>bold</b><br>world")),
    stands(was, "gone"),
  ]).toEqual([true, true, true, true, true, false, false, false, false]);
});
