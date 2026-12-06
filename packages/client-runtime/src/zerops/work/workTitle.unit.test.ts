import { expect, it } from "vite-plus/test";

import { WORK_CARD_WORDS } from "../phaseWords.ts";
import { workTitleOf } from "./workTitle.ts";

// witness: packages/client-runtime/src/zerops/work/workTitle.ts |   if (row != null && row.state !== "unknown") return row.title; →   if (row != null && row.state === "unknown") return row.title;
it("WSA140: A piece of work is named by HQ's Work row, its Board task's title where HQ links one; before that row is read, by its Draft as HQ titles a change; by its number only with neither read; breaks: Needs you names a Draft by its own title beside its card, the pill and the indicator naming it by its task", () => {
  const draft = {
    repo: "guestbook",
    title: "Greet a new reader on an empty shelf",
  };
  const row = { title: "Welcome the first reader", state: "making" };
  expect([
    workTitleOf(draft, row),
    workTitleOf(9, row),
    workTitleOf(draft, { title: "Work details unavailable", state: "unknown" }),
    workTitleOf({ ...draft, task: { title: "Greet an empty guestbook" } }),
    workTitleOf(draft),
    workTitleOf(9, undefined),
  ]).toEqual([
    row.title,
    row.title,
    draft.title,
    "Greet an empty guestbook",
    draft.title,
    WORK_CARD_WORDS.change(9),
  ]);
});
