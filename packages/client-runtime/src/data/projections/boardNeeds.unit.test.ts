import { expect, it } from "vite-plus/test";

import { boardNeedsOf, type NeedChangeRow, type NeedTaskRow } from "./work/boardNeeds.ts";

const ASKS_YOU = { word: "Asks you", tone: "warning", pulse: false } as const;
const CHECK = { word: "Check didn't pass", tone: "danger", pulse: false } as const;

// witness: packages/client-runtime/src/data/projections/work/boardNeeds.ts |         key: made == null ? ask.sourceKey : changeWorkKey(made.repo, made.number), →         key: ask.sourceKey,
it("PJ347: Needs you on the Board lists each ask of the reader in its row's words and opens its card, a task's own until it made a change and that change's after; breaks: a Needs you item says another state than its row, or opens a task's sheet while its Draft's card holds the presses", () => {
  const task: NeedTaskRow = {
    id: "t1",
    title: "Fix the login",
    view: ASKS_YOU,
    change: { said: "#5", work: { repo: "app", number: 5 } },
  };
  const change: NeedChangeRow = {
    title: "Dark mode",
    numberLabel: "#7",
    view: CHECK,
    pull: { repository: "app", number: 7 },
  };
  expect(
    boardNeedsOf([{ sourceKey: "t:t1" }, { sourceKey: "c:app:7" }], [task], [change], "u1"),
  ).toEqual([
    { key: "c:app:5", title: "Fix the login", number: "#5", view: ASKS_YOU },
    { key: "c:app:7", title: "Dark mode", number: "#7", view: CHECK },
  ]);
});
