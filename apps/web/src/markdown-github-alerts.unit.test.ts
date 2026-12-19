import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { expect, it } from "vite-plus/test";

import { remarkGithubAlerts } from "./markdown-github-alerts";

// witness: apps/web/src/markdown-github-alerts.ts | paragraph.children?.splice(0, followedByBreak ? 2 : 1); → paragraph.children?.splice(0, 1);
it("RP-ALERT-HARD-BREAK: A callout whose marker line ends in a hard break shows as a callout, without the marker or a leading blank line; breaks: it shows as a plain quote opening with a literal [!NOTE]", () => {
  const tree = unified().use(remarkParse).use(remarkGfm).parse("> [!NOTE]  \n> Trailing spaces.");
  remarkGithubAlerts()(tree);
  const quote = tree.children[0];
  expect(quote?.type === "blockquote" && quote.data).toEqual({
    hProperties: { dataAlert: "note" },
  });
  expect(quote?.type === "blockquote" && quote.children[0]).toMatchObject({
    type: "paragraph",
    children: [{ type: "text", value: "Trailing spaces." }],
  });
});
