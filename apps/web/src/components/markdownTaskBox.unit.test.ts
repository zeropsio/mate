import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { expect, it } from "vite-plus/test";

import { MARKDOWN_SANITIZE_SCHEMA } from "./markdownSanitizeSchema";
import { ticksTask } from "./markdownTaskBox";

interface HastNode {
  readonly type: string;
  readonly tagName?: string;
  readonly position?: unknown;
  readonly children?: ReadonlyArray<HastNode>;
}

/** Whether each checkbox the renderer draws for `markdown` ticks its task, in source order. */
function checkboxesTicking(markdown: string): boolean[] {
  const markdownToHtml = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSanitize, MARKDOWN_SANITIZE_SCHEMA);
  const ticks: boolean[] = [];
  const visit = (node: HastNode) => {
    if (node.tagName === "input") ticks.push(ticksTask(node));
    node.children?.forEach(visit);
  };
  visit(markdownToHtml.runSync(markdownToHtml.parse(markdown)) as HastNode);
  return ticks;
}

// witness: apps/web/src/components/markdownTaskBox.ts | return node !== undefined && node.position === undefined; → return node !== undefined;
it("RPB-TASK-BOX-OWN: In a Markdown file only a task item's own box ticks its task, in tight and loose lists alike, while a checkbox written as HTML never does; breaks: ticking an HTML checkbox rewrites the marker of the task it stands in, on disk", () => {
  const table: ReadonlyArray<readonly [string, ReadonlyArray<boolean>]> = [
    ["- [ ] ship\n- [x] test\n", [true, true]],
    ["- [ ] ship\n\n- [x] test\n", [true, true]],
    ["- [ ] ship <input type=checkbox> QA\n", [true, false]],
    ["- <input type=checkbox checked> plain\n", [false]],
    ["- [ ] ship\n\n  <input type=checkbox> loose\n", [true, false]],
  ];
  for (const [markdown, ticks] of table) {
    expect(checkboxesTicking(markdown), markdown).toEqual(ticks);
  }
});
