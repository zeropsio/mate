import { expect, it } from "vite-plus/test";
import { applyOps, fileOps, idsOf, fileNow } from "./ops.ts";
import { joinFile } from "./join.ts";
import { applyEdit } from "./edit.ts";
import { editOps } from "./editOps.ts";
import { readScreen } from "./tree.ts";
import { toReact } from "./io/react.ts";
const page = (inner: string) => `<title>Home</title>\n<body>\n  ${inner}\n</body>\n`;
const cases: Record<string,[string,string]> = {
  pre2to3: ["<pre>One  two</pre>", "<pre>One   two</pre>"],
  pre1to3: ["<pre>One two</pre>", "<pre>One   two</pre>"],
  preNewline: ["<pre>One two</pre>", "<pre>One\ntwo</pre>"],
  preIndent: ["<pre>if (a) {\nb();\n}</pre>", "<pre>if (a) {\n    b();\n}</pre>"],
  textarea: ["<textarea>One  two</textarea>", "<textarea>One   two</textarea>"],
  preWrapClass: ['<p class="whitespace-pre-wrap">One two</p>', '<p class="whitespace-pre-wrap">One   two</p>'],
};
for (const [name, [a, b]] of Object.entries(cases))
  it("write " + name, () => {
    const before = { text: page(a), ids: idsOf(page(a), "c0") };
    const ops = fileOps("home.html", before, page(b), { seat: "x", clock: 1 });
    const now = fileNow("home.html", before, [{ seat: "x", clock: 1, file: "home.html", ops }]).file!.text;
    expect({ ops: ops.length, unsaid: ops.unsaid ?? null, stands: now === page(b), now: now.includes(b) }).toEqual({ ops: "some", unsaid: null, stands: true, now: true });
  });
it("agent changes pre blanks and a heading in one write", () => {
  const a = page("<h1>Hi</h1><pre>One two</pre>"), b = page("<h1>Hello</h1><pre>One\n  two</pre>");
  const before = { text: a, ids: idsOf(a, "c0") };
  const ops = fileOps("home.html", before, b, { seat: "x", clock: 1 });
  expect(applyOps("home.html", a, before.ids, ops).text).toBe(b);
});
for (const words of ["One   two", "One\ntwo"]) for (const kind of ["text","words"] as const)
it("canvas typing " + kind + JSON.stringify(words), () => {
  const a = page("<pre>One two</pre>");
  const on = { text: a, ids: idsOf(a, "c0") };
  const node = [...readScreen(a).nodes.values()].find((n) => n.tag === "pre")!.id;
  const edit = (kind === "text" ? { kind, node, text: words } : { kind, node, runs: [words] }) as any;
  const next = applyEdit(a, edit, null);
  const ops = editOps(on, edit, { seat: "x", clock: 1 }, () => null) as any;
  expect({ next: next?.text, folded: applyOps("home.html", a, on.ids, ops).text }).toEqual({ next: page("<pre>" + words + "</pre>"), folded: page("<pre>" + words + "</pre>") });
});
it("react pre", () => {
  const out = toReact({ name: "Home", markup: page("<pre>One   two\n  three</pre><textarea>One   two</textarea>"), parts: new Map(), theme: null });
  expect(out).toContain("One   two");
});
it("join keeps", () => {
  expect(joinFile("home.html", page("<pre>One  two</pre>"), page("<pre>One   two</pre>"), page("<pre>One  two</pre><p>x</p>"))!.text).toContain("One   two");
});
