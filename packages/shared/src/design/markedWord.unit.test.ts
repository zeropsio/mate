import { describe, expect, it } from "vite-plus/test";

import { applyOps, fileNow, fileOps, idsOf, type Op, type OpStep } from "./ops.ts";

const STAMP = { seat: "juno", clock: 99 };
const page = (h1: string) =>
  `<!doctype html>\n<html>\n<body>\n<header data-name="Header"><p>Plant Swap</p></header>\n<section data-name="Search"><h1 class="text-5xl">${h1}</h1>\n<p>Find one</p></section>\n<main data-name="Plants"><p>Monstera</p></main>\n</body>\n</html>\n`;
const h1Of = (text: string) => /<h1[^>]*>([\s\S]*?)<\/h1>/u.exec(text)?.[1];

/** An agent's edit of one line, as a take says it: its ops, and the page they lay. */
const edited = (before: string, after: string) => {
  const base = { text: before, ids: idsOf(before, "p0") };
  const ops = fileOps("home.html", base, after, STAMP) as ReadonlyArray<Op>;
  const put = applyOps("home.html", base.text, base.ids, ops);
  // Every element of the page before that stands again, by its id.
  const kept = [...base.ids.values()].filter((id) => [...put.ids.values()].includes(id));
  return {
    ops: ops.map(({ op }) => op),
    laid: h1Of(put.text),
    keptAll: kept.length === base.ids.size,
  };
};

describe("a word wrapped in a mark", () => {
  // witness: packages/shared/src/design/ops.ts |       ops[at] = { ...op, to: named(runsOf(after, now, node), (one) => nowIds.get(one)) }; →       ops[at] = op;
  it("DSG-OPS-MARKWORD: An agent wraps a word of a line in a mark (at its start, in the middle, at its end, two marks, a mark and a word changed, a mark inside a mark): the line's words and the marks put in, the page laid exactly as written, every element before keeping its id; a mark inside a mark too; breaks: the line's words name the new mark by no id, the ops do not give the page, and the page is said anew with the heading twice", () => {
    const cases = [
      ["Plants near you", "<i>Plants</i> near you"],
      ["Plants near you now", "Plants <i>near</i> you now"],
      ["Plants to swap near you", 'Plants to swap near <span class="font-normal">you</span>'],
      ["a b c d", "<i>a</i> b <b>c</b> d"],
      ["Plants near you", "Plants by <i>you</i>"],
    ] as const;
    expect(
      cases.map(([a, b]) => {
        const one = edited(page(a), page(b));
        return [one.ops.filter((op) => op !== "insert"), one.laid === b, one.keptAll];
      }),
    ).toEqual(cases.map(() => [["runs"], true, true]));
    const nested = edited(page("a b c"), page("a <i>b <b>c</b></i>"));
    expect([nested.ops, nested.laid, nested.keptAll]).toEqual([
      ["runs", "insert"],
      "a <i>b <b>c</b></i>",
      true,
    ]);
  });

  // witness: packages/shared/src/design/ops.ts |       ops[at] = { ...op, to: named(runsOf(after, now, node), (one) => nowIds.get(one)) }; →       ops[at] = op;
  it("DSG-OPS-MARKWORDTYPED: A heading Ana and Ben typed over in turn, and Ana took her typing back, an agent then wraps its last word in a mark: one heading, Ben's words with the agent's mark, no element of the page given a new id; breaks: the heading stands twice, the old one moved into a section said anew", () => {
    const base = page("Plants to swap near you");
    const ids = idsOf(base, "c:1");
    // The heading: the fourth element, after the header, its line and the section.
    const h1 = [...ids.values()][3]!;
    const step = (seat: string, clock: number, ops: OpStep["ops"]): OpStep => ({
      seat,
      clock,
      file: "home.html",
      ops,
    });
    const typed = (seat: string, clock: number, from: string, to: string) =>
      step(seat, clock, [{ op: "runs", id: h1, from: [from], to: [to] }]);
    const steps: Array<OpStep> = [
      typed("juno.ana", 2, "Plants to swap near you", "Swap plants with Ana"),
      typed("mira.ben", 3, "Swap plants with Ana", "Ben swaps all plants"),
      step("juno.ana", 4, [{ op: "undo", of: { seat: "juno.ana", clock: 2 } }]),
      typed("mira.ben", 5, "Ben swaps all plants", "Plants to swap near you"),
    ];
    const before = fileNow("home.html", { text: base, ids }, steps).file!;
    const after = before.text.replace(
      "near you</h1>",
      'near <span class="font-normal">you</span></h1>',
    );
    const ops = fileOps("home.html", before, after, {
      seat: "juno",
      clock: 6,
    }) as ReadonlyArray<Op>;
    const folded = fileNow("home.html", { text: base, ids }, [
      ...steps,
      step("juno", 6, ops as OpStep["ops"]),
    ]).file!;
    expect([
      ops.map(({ op }) => op),
      folded.text.match(/<h1/gu)?.length,
      h1Of(folded.text),
      [...before.ids.values()].every((id) => [...folded.ids.values()].includes(id)),
    ]).toEqual([
      ["runs", "insert"],
      1,
      'Plants to swap near <span class="font-normal">you</span>',
      true,
    ]);
  });
});
