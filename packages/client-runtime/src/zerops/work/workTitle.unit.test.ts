import { expect, it } from "vite-plus/test";

import { draftlessName, workTitleOf } from "./workTitle.ts";

// witness: packages/client-runtime/src/zerops/work/workTitle.ts |   if (row != null && row.state !== "unknown") return row.title; →   if (row != null) return row.title;
it('WSA154: A change is named by the title of its Work row from HQ; with that row unread or standing unknown, by its number and never by a title the client derives; breaks: a change whose row HQ has not sent is named "Work details unavailable"', () => {
  const draft = { repo: "guestbook", number: 9, title: "Greet a new reader on an empty shelf" };
  expect([
    workTitleOf(draft, { title: "Welcome the first reader", state: "making" }),
    workTitleOf(draft, { title: "Work details unavailable", state: "unknown" }),
    workTitleOf(draft),
  ]).toEqual(["Welcome the first reader", "Change #9", "Change #9"]);
});

// witness: packages/client-runtime/src/zerops/work/workTitle.ts |             shown: pictures.slice(0, QUOTED_PICTURES), →             shown: pictures,
it("WSA-QUOTEPICS: Work no Draft holds yet and known by the person's request quotes the request's pictures after its first line of words, the first three of them and then how many more, and a request of a picture alone by that picture with no words; a taken task's title names its work with no picture; breaks: a request of five pictures crowds the card's head with all five", () => {
  const five = ["sketch", "header", "footer", "menu", "logo"];
  expect(draftlessName("make the dashboard look like this", undefined, five)).toEqual({
    kind: "request",
    words: "make the dashboard look like this",
    pictures: { shown: ["sketch", "header", "footer"], more: 2 },
  });
  expect(draftlessName("", undefined, ["sketch"])).toEqual({
    kind: "request",
    words: "",
    pictures: { shown: ["sketch"], more: 0 },
  });
  expect(draftlessName("make it like this", "Show opening hours", ["sketch"])).toEqual({
    kind: "task",
    words: "Show opening hours",
    more: "make it like this",
  });
});
