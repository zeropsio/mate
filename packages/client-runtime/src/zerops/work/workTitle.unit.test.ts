import { expect, it } from "vite-plus/test";

import { workTitleOf } from "./workTitle.ts";

// witness: packages/client-runtime/src/zerops/work/workTitle.ts |   if (row != null && row.state !== "unknown") return row.title; →   if (row != null) return row.title;
it('WSA154: A change is named by the title of its Work row from HQ; with that row unread or standing unknown, by its number and never by a title the client derives; breaks: a change whose row HQ has not sent is named "Work details unavailable"', () => {
  const draft = { repo: "guestbook", number: 9, title: "Greet a new reader on an empty shelf" };
  expect([
    workTitleOf(draft, { title: "Welcome the first reader", state: "making" }),
    workTitleOf(draft, { title: "Work details unavailable", state: "unknown" }),
    workTitleOf(draft),
  ]).toEqual(["Welcome the first reader", "Change #9", "Change #9"]);
});
