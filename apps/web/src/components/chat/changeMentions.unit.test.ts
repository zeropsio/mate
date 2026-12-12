import { expect, it } from "vite-plus/test";

import { namesChangeElsewhere } from "./changeMentions";

// witness: apps/web/src/components/chat/changeMentions.ts |   return count(text) > count(own); →   return count(text) > count(own) + 1;
it("CS-SAYONCE: A link to a Draft's site stands as that Draft's token only where the message names the Draft nowhere else, never counting #14 for #4; breaks: one sentence links Draft #4 and then draws #4's token again for its site", () => {
  const twice =
    "Created a [redesign in Draft #4](https://hq.example.test/changes/app/4) with pastel columns. [Try the board](https://board.example.test).";
  const once = "Added search. [Try it in Draft #4](https://board.example.test).";
  const other = "Draft #14 holds the search. [Try the board](https://board.example.test).";
  expect([
    namesChangeElsewhere(twice, 4, "Try the board"),
    namesChangeElsewhere(once, 4, "Try it in Draft #4"),
    namesChangeElsewhere(other, 4, "Try the board"),
  ]).toEqual([true, false, false]);
});
