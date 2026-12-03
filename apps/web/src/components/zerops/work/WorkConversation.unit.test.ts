import { changeWorkKey, EMPTY_APP_WORK, type AppWorkRow } from "@t3tools/client-runtime/data";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { WorkConversationTitle } from "./WorkConversationTitle";
import { WorkRows } from "./WorkList";
import { conversationWork } from "./work.logic";

// witness: apps/web/src/components/zerops/work/WorkList.tsx | current={currentWorkKey === row.key} → current={currentWorkKey !== undefined}
it("WK84: The conversation names its bound work and only that row is marked in the work list", () => {
  const rows: AppWorkRow[] = [6, 7, 8].map((number) => ({
    key: changeWorkKey("web", number),
    title: `Change ${number}`,
    change: { repo: "web", number },
    conversationId: `thread-${number}`,
    mateProjectId: "anya",
    task: null,
    state: "checked",
    ask: null,
    mine: false,
    holder: { kind: "mate", id: "anya" },
    busy: [],
    failed: [],
    stands: null,
  }));
  const read = { ...EMPTY_APP_WORK, rows: new Map(rows.map((row) => [row.key, row])) };
  const bound = conversationWork(read, "anya", "thread-7");
  const head = renderToStaticMarkup(createElement(WorkConversationTitle, { row: bound }));
  expect(head).toContain("Change 7");
  expect(head).toContain("#7");
  expect(head).toContain("Checked");
  expect(
    renderToStaticMarkup(
      createElement(WorkConversationTitle, { row: conversationWork(read, "anya", "new") }),
    ),
  ).toContain("New work");

  const list = renderToStaticMarkup(
    createElement(WorkRows, {
      currentWorkKey: bound?.key,
      mateOf: () => undefined,
      onOpen: () => {},
      rows,
    }),
  );
  const marked = Array.from(list.matchAll(/<li>.*?<\/li>/gu), ([row]) => row).filter((row) =>
    row.includes("data-work-conversation-mark"),
  );
  expect(marked).toHaveLength(1);
  expect(marked[0]).toContain("#7");
  expect(marked[0]).toContain("this conversation");
});
