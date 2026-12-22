import { expect, it } from "vite-plus/test";

import { markdownWhileWritten } from "./markdownWhileWritten";

const drawn = (written: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.keys(written).map((text) => [text, markdownWhileWritten(text)]));

// witness: apps/web/src/components/markdownWhileWritten.ts | line = line.slice(0, at) + line.slice(label, labelEnd ?? undefined); → at = label;
it("RPB-HALFMARK: A reply still being written is drawn without the marks its last line has only begun: an open bold term, code or strike is closed, a link still coming is its words alone, and a mark, an item, a rule, a tag or a table's head with nothing whole in it yet waits; breaks: a link's whole address stands in a reply for half a second, takes a line or two, and gives them back", () => {
  const written = {
    "a **bold te": "a **bold te**",
    "a **bold term*": "a **bold term**",
    "a **": "a ",
    "an *item": "an *item*",
    "a ~~gone": "a ~~gone~~",
    "run `pnpm i": "run `pnpm i`",
    "**see `code": "**see `code`**",
    "see [the do": "see the do",
    "see [the docs](https://exam": "see the docs",
    "**see [the docs](https://exam": "**see the docs**",
    "so ![a chart](https://exam": "so ",
    "press <kb": "press ",
    "# A title\n\n-": "# A title\n\n",
    "Its words\n-": "Its words\n",
    "Two steps:\n\n1": "Two steps:\n\n",
    "Sizes:\n\n| Name | Wi": "Sizes:\n\n",
    "Sizes:\n\n| Name |\n| --": "Sizes:\n\n",
  };
  expect(drawn(written)).toEqual(written);
});

// witness: apps/web/src/components/markdownWhileWritten.ts | } else if (!WORD.test(prev) && OPENS.test(next) && → } else if (OPENS.test(next) &&
it("RPB-WHOLEMARK: What a reply still being written has whole, or never meant as a mark, is drawn as it was written: closed marks, a table past its head, a fence of code, a product, an index, a comparison, a name with underscores and an answer that is a number; breaks: a reply that says 5*3 turns the rest of its line into italics until the line ends", () => {
  const whole = [
    "a **bold** term, `code` and [a link](https://example.test/a_(b)) here",
    "| Name | Width |\n| --- | :-: |\n| `a` | 12",
    "```js\nconst a = `**",
    "5*3 is 15 and 2 * 3 is",
    "read a[0] and b[i",
    "if a<b then",
    "the snake_case_na",
    "42",
  ];
  expect(whole.map(markdownWhileWritten)).toEqual(whole);
});
