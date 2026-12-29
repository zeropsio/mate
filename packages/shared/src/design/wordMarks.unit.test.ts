import { expect, it } from "vite-plus/test";

import { applyEdit, runsOf } from "./edit.ts";
import { editOps } from "./editOps.ts";
import type { WordRun } from "./model.ts";
import { fileNow, fileOps, idsOf, undoOf, type OpStep } from "./ops.ts";
import { readScreen } from "./tree.ts";
import { markWords, type MarkedProperty, type WordMark } from "./wordMarks.ts";

const FILE = "home.html";
const page = (words: string) => `<title>Home</title>\n<body>\n  <p>${words}</p>\n</body>\n`;
const wordsOf = (text: string | undefined) => /<p>([\s\S]*)<\/p>/u.exec(text ?? "")?.[1] ?? null;
const BOLD: WordMark = { toggle: "bold" };

/** The words edit a press on the paragraph's words from `from` to `to` makes; null: none. */
const pressOn = (
  text: string,
  from: number,
  to: number,
  mark: WordMark,
  base: Partial<Record<MarkedProperty, string>> = {},
) => {
  const tree = readScreen(text);
  const node = [...tree.nodes.values()].find((one) => one.tag === "p")!.id;
  const out = markWords({
    tree,
    runs: runsOf(text, tree, node),
    from,
    to,
    mark,
    base,
    theme: null,
  });
  return out === null ? null : { kind: "words" as const, node, runs: out.runs, made: out.made };
};
/** The paragraph's words after the press, as the file writes them; null: the press is the text's. */
const pressed = (
  words: string,
  from: number,
  to: number,
  mark: WordMark,
  base: Partial<Record<MarkedProperty, string>> = {},
) => {
  const text = page(words);
  const edit = pressOn(text, from, to, mark, base);
  return edit === null ? null : wordsOf(applyEdit(text, edit, null)?.text);
};
/** A seat's press said as the step it sends. */
const stepOf = (
  text: string,
  seat: string,
  clock: number,
  from: number,
  to: number,
  mark: WordMark,
): OpStep => {
  const ops = editOps(
    { text, ids: idsOf(text, "c0") },
    pressOn(text, from, to, mark)!,
    { seat, clock },
    () => null,
  );
  if ("apart" in ops) throw new Error("ids apart");
  return { seat, clock, file: FILE, ops };
};
const folded = (text: string, steps: ReadonlyArray<OpStep>) => {
  const out = fileNow(FILE, { text, ids: idsOf(text, "c0") }, steps);
  return { words: wordsOf(out.file?.text), lost: out.lost.length };
};

// witness: packages/shared/src/design/wordMarks.ts | return [...out.slice(0, at), written, ...out.slice(at)]; → return out;
it("DSG-MARK-ON: Ana selects a word of a text and presses bold, or picks a theme colour, any colour, a weight or a size for it: the word alone takes it, in a strong or a span with the look's class, at the start of the text as at its end; breaks: cmd+B on a selected word does nothing, or the whole text turns bold", () => {
  expect(pressed("Hello world", 6, 11, BOLD)).toBe("Hello <strong>world</strong>");
  expect(pressed("Hello world", 0, 5, BOLD)).toBe("<strong>Hello</strong> world");
  expect(pressed("Hello world", 0, 5, { toggle: "italic" })).toBe("<em>Hello</em> world");
  expect(pressed("Hello world", 6, 11, { toggle: "underline" })).toBe("Hello <u>world</u>");
  expect(pressed("Hello world", 6, 11, { property: "color", value: "var(--color-primary)" })).toBe(
    'Hello <span class="text-primary">world</span>',
  );
  expect(pressed("Hello world", 6, 11, { property: "color", value: "#ff0000" })).toBe(
    'Hello <span class="text-[#ff0000]">world</span>',
  );
  expect(pressed("Hello world", 0, 5, { property: "font-weight", value: "600" })).toBe(
    '<span class="font-semibold">Hello</span> world',
  );
  expect(pressed("Hello world", 6, 11, { property: "font-size", value: "18px" })).toBe(
    'Hello <span class="text-[18px]">world</span>',
  );
});

// witness: packages/shared/src/design/wordMarks.ts | if (LOOK_TAGS.has(tag) && rest.attrs.length === 0) continue; → if (false) continue;
it("DSG-MARK-OFF: Ana presses bold again on her bold word, or on the last word of a bold sentence, or sets a coloured word's colour back to the text's own: it comes off that word alone and leaves no element behind; breaks: the word stays bold, or an empty span stays where the strong was", () => {
  expect(pressed("Hello <strong>world</strong>", 6, 11, BOLD)).toBe("Hello world");
  expect(pressed("<strong>Hello world</strong>", 6, 11, BOLD)).toBe("<strong>Hello </strong>world");
  expect(pressed("Say <strong>Hello</strong> <strong>world</strong>", 4, 15, BOLD)).toBe(
    "Say Hello world",
  );
  expect(
    pressed('Hello <span class="text-primary">world</span>', 6, 11, {
      property: "color",
      value: null,
    }),
  ).toBe("Hello world");
});

// witness: packages/shared/src/design/wordMarks.ts | const place = out.findIndex((ref) => ref.id === null || within(ref)); → const place = -1;
it("DSG-MARK-LINK: Ana bolds words that run into a link, or run past a whole link: the bold stands inside the link where the link reaches past her words, and holds the link where her words hold it all; the link stays one, with its address; breaks: the link is cut in two, or its words lose their link", () => {
  expect(pressed('Hi <a href="/x">big world</a>', 0, 6, BOLD)).toBe(
    '<strong>Hi </strong><a href="/x"><strong>big</strong> world</a>',
  );
  expect(pressed('Hi <a href="/x">big world</a>', 1, 12, BOLD)).toBe(
    'H<strong>i <a href="/x">big world</a></strong>',
  );
});

// witness: packages/shared/src/design/wordMarks.ts | return span === undefined || (span.start >= from && span.end <= to); → return span === undefined;
it("DSG-MARK-TWO: Ana bolds words over an italic word and a coloured one: one strong holds both as they were; breaks: three strongs stand side by side, one inside each look", () => {
  expect(pressed('Say <em>Hello</em> <span class="text-primary">world</span>', 4, 15, BOLD)).toBe(
    'Say <strong><em>Hello</em> <span class="text-primary">world</span></strong>',
  );
});

// witness: packages/shared/src/design/wordMarks.ts | lookKey(last.ref) === lookKey(one.ref) → false
it("DSG-MARK-MEET: Ana bolds the words right after a bold word, or the space between two bold words: one strong holds them all; breaks: two strongs stand side by side", () => {
  expect(pressed("<strong>Hello</strong> world", 5, 11, BOLD)).toBe("<strong>Hello world</strong>");
  expect(pressed("Say <strong>Hello</strong> <strong>world</strong> now", 9, 10, BOLD)).toBe(
    "Say <strong>Hello world</strong> now",
  );
});

// witness: packages/shared/src/design/wordMarks.ts | !isPlainSpan(only.ref) → true
it("DSG-MARK-CLEAN: A size on a coloured word is one span with both classes, on part of a coloured sentence its own span beside the rest; the text's own colour, or bold in a bold text, writes nothing of its own; breaks: a span stands in a span, or a word carries the look its text has already", () => {
  const size = { property: "font-size", value: "18px" } as const;
  expect(pressed('Hello <span class="text-primary">world</span>', 6, 11, size)).toBe(
    'Hello <span class="text-primary text-[18px]">world</span>',
  );
  expect(pressed('<span class="text-primary">Hello world</span>', 6, 11, size)).toBe(
    '<span class="text-primary">Hello </span><span class="text-primary text-[18px]">world</span>',
  );
  const own = { property: "color", value: "var(--color-primary)" } as const;
  expect(pressed("Hello world", 6, 11, own, { color: "var(--color-primary)" })).toBe("Hello world");
  expect(pressed("Hello world", 6, 11, BOLD, { "font-weight": "700" })).toBe(
    'Hello <span class="font-normal">world</span>',
  );
});

// witness: packages/shared/src/design/wordMarks.ts | if (from >= to || (from === 0 && to === total && !isLink)) return null; → if (from >= to) return null;
it("DSG-MARK-WHOLE: A press with all the words selected, or only a caret, writes nothing among the words: the whole text takes the look, as a press on the text itself; breaks: a strong holds all the text's words inside it", () => {
  expect(pressed("Hello world", 0, 11, BOLD)).toBeNull();
  expect(pressed("Hello world", 3, 3, BOLD)).toBeNull();
});

// witness: packages/shared/src/design/editOps.ts | ...placed(edit.runs, edit.node, false), → ...[],
it("DSG-MARK-TOGETHER: Ana bolds a word while Ben puts another in italics or types over a third; folded in either order, each keeps theirs; breaks: one of them loses the look or the words they gave", () => {
  const text = page("Say Hello big world");
  const ana = stepOf(text, "ana.a", 5, 14, 19, BOLD);
  const ben = stepOf(text, "ben.b", 6, 4, 9, { toggle: "italic" });
  const both = { words: "Say <em>Hello</em> big <strong>world</strong>", lost: 0 };
  expect(folded(text, [ana, ben])).toEqual(both);
  expect(folded(text, [{ ...ben, clock: 4 }, ana])).toEqual(both);
  const typed: OpStep = {
    seat: "ben.b",
    clock: 6,
    file: FILE,
    ops: [
      { op: "runs", id: "c:c0:0", from: ["Say Hello big world"], to: ["Say Hello huge world"] },
    ],
  };
  const kept = { words: "Say Hello huge <strong>world</strong>", lost: 0 };
  expect(folded(text, [ana, typed])).toEqual(kept);
  expect(folded(text, [{ ...typed, clock: 4 }, ana])).toEqual(kept);
});

// witness: packages/shared/src/design/ops.ts | if (overwritten !== undefined) { → if (false) {
it("DSG-MARK-REWRITE: Their Mate's agent rewrites the words of a plain text while Ana bolds one: written after her press, the agent's words stand and her bold is told lost to it, as typing is; written before, her bold stands on its words; breaks: her bold word stands twice, once in the strong and once in the agent's words", () => {
  const text = page("Say Hello big world");
  const ana = stepOf(text, "ana.a", 5, 14, 19, BOLD);
  const rewrite = (clock: number): OpStep => ({
    seat: "mate.m",
    clock,
    file: FILE,
    ops: fileOps(FILE, { text, ids: idsOf(text, "c0") }, page("Say Hello huge world"), {
      seat: "mate.m",
      clock,
    }),
  });
  expect(folded(text, [ana, rewrite(6)])).toEqual({ words: "Say Hello huge world", lost: 1 });
  expect(folded(text, [rewrite(4), ana])).toEqual({
    words: "Say Hello huge <strong>world</strong>",
    lost: 0,
  });
});

// witness: packages/shared/src/design/editOps.ts | { op: "move" as const, id: idOf(run.node), from: placeOf(run.node), ...place }, →
it("DSG-MARK-HOLDS: Ana bolds words that hold a whole link while Ben types in the link: on every Mate the strong holds the link, the link keeps its address and Ben's words; breaks: the link is lost, or stands outside the bold as its words go into it", () => {
  const text = page('H<a href="/x">big</a> x');
  const ana = stepOf(text, "ana.a", 5, 0, 4, BOLD);
  expect(folded(text, [ana])).toEqual({
    words: '<strong>H<a href="/x">big</a></strong> x',
    lost: 0,
  });
  const link = "c:c0:1";
  const ben: OpStep = {
    seat: "ben.b",
    clock: 6,
    file: FILE,
    ops: [{ op: "runs", id: link, from: ["big"], to: ["bigger"] }],
  };
  expect(folded(text, [ana, ben])).toEqual({
    words: '<strong>H<a href="/x">bigger</a></strong> x',
    lost: 0,
  });
});

const linkTo = (href: string | null): WordMark => ({ property: "link", value: href });

// witness: packages/shared/src/design/wordMarks.ts | ["href", wanted], → ["href", ""],
it("DSG-MARK-LINKON: Ana puts a link on a word, on all the words of a text, and over the ends of two links: the words chosen lead there, in an `<a>` underlined so the link shows, the two links keep the words outside her choice; breaks: the link goes nowhere, or the whole text takes it as a look it cannot have", () => {
  const to = linkTo("https://example.com");
  const link = (words: string) => `<a href="https://example.com" class="underline">${words}</a>`;
  expect(pressed("Hello world", 6, 11, to)).toBe(`Hello ${link("world")}`);
  expect(pressed("Hello world", 0, 11, to)).toBe(link("Hello world"));
  expect(pressed('<a href="/a">Hi</a> and <a href="/b">yo</a>', 1, 8, to)).toBe(
    `<a href="/a">H</a>${link("i and y")}<a href="/b">o</a>`,
  );
});

// witness: packages/shared/src/design/wordMarks.ts | const link = isLink && ref.tag === "a"; → const link = false;
it("DSG-MARK-LINKOFF: Ana takes a link off its words, her own and an agent's coloured one: the words stand without it, her underline goes with her link, the agent's colour stays on its words; breaks: an `<a>` with no address stays, a link the words no longer lead by", () => {
  const off = linkTo(null);
  expect(
    pressed('Hello <a href="https://example.com" class="underline">world</a>', 6, 11, off),
  ).toBe("Hello world");
  expect(pressed('Hello <a href="/x" class="text-primary">world</a>', 6, 11, off)).toBe(
    'Hello <span class="text-primary">world</span>',
  );
});

// witness: packages/shared/src/design/editOps.ts | pieceOf(node).some((one) => kept.has(one)), → false,
it("DSG-MARK-LINKHOLDS: Ana takes off an agent's link that holds a bold word, while Ben types in that bold word: on every Mate the words and the bold stand where the link stood, with Ben's words, and no link is left; breaks: the bold word goes with the link, or an `<a>` stays", () => {
  const text = page('Go <a href="/x"><b>now</b> please</a>');
  const ana = stepOf(text, "ana.a", 5, 3, 13, linkTo(null));
  const read = (steps: ReadonlyArray<OpStep>) => folded(text, steps);
  expect(read([ana])).toEqual({ words: "Go <b>now</b> please", lost: 0 });
  const bold = "c:c0:2";
  const ben: OpStep = {
    seat: "ben.b",
    clock: 6,
    file: FILE,
    ops: [{ op: "runs", id: bold, from: ["now"], to: ["right now"] }],
  };
  expect(read([ana, ben])).toEqual({ words: "Go <b>right now</b> please", lost: 0 });
});

// witness: packages/shared/src/design/wordMarks.ts | : `${name}=${value}`, → : name,
it("DSG-MARK-LINKMEET: Ana links the words right after a link to the same address: one link holds them all; after a link elsewhere, two links stand side by side; breaks: two links side by side lead to one place, or one link swallows words meant for another address", () => {
  expect(
    pressed('<a href="/a" class="underline">Hello</a> world', 5, 11, linkTo("https://example.com")),
  ).toBe(
    '<a href="/a" class="underline">Hello</a><a href="https://example.com" class="underline"> world</a>',
  );
  expect(
    pressed(
      '<a href="https://example.com" class="underline">Hello</a> world',
      5,
      11,
      linkTo("https://example.com"),
    ),
  ).toBe('<a href="https://example.com" class="underline">Hello world</a>');
});

// witness: packages/shared/src/design/wordMarks.ts | SAME_LOOK[ref.tag] ?? ref.tag, → ref.tag,
it("DSG-MARK-SAMELOOK: Ana bolds the words after an agent's `<b>`, or puts in italics the words after its `<i>`: one element holds them, the agent's own, under its own name; breaks: a `<b>` and a `<strong>` stand side by side, one bold in two names", () => {
  expect(pressed("<b>From</b> €140 a night", 4, 9, BOLD)).toBe("<b>From €140</b> a night");
  expect(pressed("<i>From</i> €140 a night", 4, 9, { toggle: "italic" })).toBe(
    "<i>From €140</i> a night",
  );
});

/** A seat's undo of a step, as its canvas makes it on the page the steps leave (`undoOf`). */
const undoStep = (text: string, step: OpStep, clock: number, steps: ReadonlyArray<OpStep>) => {
  const ids = fileNow(FILE, { text, ids: idsOf(text, "c0") }, steps).file!.ids;
  const back = undoOf(step, { steps, ids }, clock);
  if (!("step" in back)) throw new Error("refused");
  return back.step;
};
/** The words after the steps, and whose later work keeps an undo of hers from taking hold. */
const keptBy = (text: string, steps: ReadonlyArray<OpStep>) => {
  const out = fileNow(FILE, { text, ids: idsOf(text, "c0") }, steps);
  return [
    wordsOf(out.file?.text),
    out.lost.flatMap((one) => (one.kept !== undefined && one.by ? [one.by.seat] : [])),
  ];
};

// witness: packages/shared/src/design/ops.ts | taken.set(key, new Set(step.ops.map((_, at) => at))); → taken.set(key, new Set([...(taken.get(key) ?? []), ...putting(step)]));
it("DSG-MARK-UNDOKEPT: Ana puts a look on a word, Ben types in it, Ana undoes her look: it stays whole, the word once, she is told Ben keeps it; the same for a link, a colour, two looks on one word, for an agent's rewrite of the word; once Ben takes his typing back her undo takes hold, the line clean, and her redo after that brings her look back; breaks: the word stands twice, once plain and once in her look", () => {
  const text = page("Hello world");
  const look = "s:ana.a:5:0";
  const ana = stepOf(text, "ana.a", 5, 6, 11, BOLD);
  // His field writes the line's words, naming her look among them.
  const line = ana.ops.find((op) => op.op === "runs")!.id;
  const ben: OpStep = {
    seat: "ben.b",
    clock: 6,
    file: FILE,
    ops: [
      {
        op: "runs",
        id: line,
        from: ["Hello ", { node: look, runs: ["world"] }],
        to: ["Hello ", { node: look, runs: ["worlds"] }],
      },
    ],
  };
  const undo = undoStep(text, ana, 7, [ana, ben]);
  expect(keptBy(text, [ana, ben, undo])).toEqual(["Hello <strong>worlds</strong>", ["ben.b"]]);
  const redo = undoStep(text, undo, 8, [ana, ben, undo]);
  expect(keptBy(text, [ana, ben, undo, redo])).toEqual(["Hello <strong>worlds</strong>", []]);
  const benBack = undoStep(text, ben, 8, [ana, ben, undo]);
  expect(keptBy(text, [ana, ben, undo, benBack])).toEqual(["Hello world", []]);
  const after = undoStep(text, undo, 9, [ana, ben, undo, benBack]);
  expect(keptBy(text, [ana, ben, undo, benBack, after])).toEqual([
    "Hello <strong>world</strong>",
    [],
  ]);

  const link = stepOf(text, "ana.a", 5, 6, 11, linkTo("https://example.com"));
  const linkBack = undoStep(text, link, 7, [link, ben]);
  expect(keptBy(text, [link, ben, linkBack])).toEqual([
    'Hello <a href="https://example.com" class="underline">worlds</a>',
    ["ben.b"],
  ]);

  const colour = stepOf(text, "ana.a", 5, 6, 11, { property: "color", value: "#ff0000" });
  const colourBack = undoStep(text, colour, 7, [colour, ben]);
  expect(keptBy(text, [colour, ben, colourBack])).toEqual([
    'Hello <span class="text-[#ff0000]">worlds</span>',
    ["ben.b"],
  ]);

  const bold = folded(text, [ana]).words!;
  const italic = stepOf(page(bold), "ana.a", 6, 6, 11, { toggle: "italic" });
  const both = [ana, italic, { ...ben, clock: 7 }];
  const italicBack = undoStep(text, italic, 8, both);
  const boldBack = undoStep(text, ana, 9, [...both, italicBack]);
  expect(keptBy(text, [...both, italicBack, boldBack])).toEqual([
    // Her italic, which his typing is not in, goes whole; her bold stays whole.
    "Hello <strong>worlds</strong>",
    ["ben.b"],
  ]);

  const rewrite: OpStep = {
    seat: "mate.m",
    clock: 6,
    file: FILE,
    ops: fileOps(
      FILE,
      fileNow(FILE, { text, ids: idsOf(text, "c0") }, [ana]).file!,
      page("Hello <strong>worlds</strong>"),
      { seat: "mate.m", clock: 6 },
    ),
  };
  const afterAgent = undoStep(text, ana, 7, [ana, rewrite]);
  expect(keptBy(text, [ana, rewrite, afterAgent])).toEqual([
    "Hello <strong>worlds</strong>",
    ["mate.m"],
  ]);
});

// witness: packages/shared/src/design/ops.ts | if (key !== null && key !== own && inLines.has(key)) add(key, step, at); → if (false) add(key, step, at);
it("DSG-MARK-UNDOGONE: Ana puts a look on a word, Ben deletes the word, Ana undoes her look: the word stays gone, she is told Ben keeps her step; breaks: her undo brings back as plain words the word Ben deleted", () => {
  const text = page("Hello world");
  const look = "s:ana.a:5:0";
  const ana = stepOf(text, "ana.a", 5, 6, 11, BOLD);
  const gone: OpStep = {
    seat: "ben.b",
    clock: 6,
    file: FILE,
    ops: [
      {
        op: "delete",
        id: look,
        was: "<strong>world</strong>",
        ids: [look],
        parent: "c:c0:0",
        after: null,
      },
    ],
  };
  const afterGone = undoStep(text, ana, 7, [ana, gone]);
  expect(keptBy(text, [ana, gone, afterGone])).toEqual(["Hello ", ["ben.b"]]);
});

// witness: packages/shared/src/design/ops.ts |         ...namedIn(op), →
it("DSG-MARK-UNDOTYPED: Ana bolds or links a word, Ben types in the line as his field writes it (in her look, at its end, before it, over the whole word), Ana undoes her look, whether her canvas had his typing when she pressed or not: his letters stand, her look stays whole round them, she is told Ben keeps it, and her redo changes nothing; once Ben takes his typing back her undo takes hold; breaks: the line reads as before either press, his letters gone and nobody told", () => {
  const text = page("Hello world");
  for (const mark of [BOLD, linkTo("https://example.com")]) {
    const ana = stepOf(text, "ana.a", 5, 6, 11, mark);
    const look = "s:ana.a:5:0";
    const line = ana.ops.find((op) => op.op === "runs")!.id;
    const open = /<[^>]+>/u.exec(folded(text, [ana]).words!)![0];
    const typed = (to: ReadonlyArray<WordRun>): OpStep => ({
      seat: "ben.b",
      clock: 6,
      file: FILE,
      ops: [{ op: "runs", id: line, from: ["Hello ", { node: look, runs: ["world"] }], to }],
    });
    const rows: ReadonlyArray<[ReadonlyArray<WordRun>, string]> = [
      [["Hello ", { node: look, runs: ["wor bent1ld"] }], `Hello ${open}wor bent1ld</`],
      [["Hello ", { node: look, runs: ["world bent1"] }], `Hello ${open}world bent1</`],
      [["Hello bent1", { node: look, runs: ["world"] }], `Hello bent1${open}world</`],
      [["Hello ", { node: look, runs: ["bent1"] }], `Hello ${open}bent1</`],
    ];
    for (const [to, words] of rows) {
      const ben = typed(to);
      const seen = undoStep(text, ana, 7, [ana, ben]);
      const unseen = undoStep(text, ana, 6, [ana]);
      for (const [steps, undo] of [
        [[ana, ben, seen], seen],
        [[ana, unseen, ben], unseen],
      ] as const) {
        const [now, kept] = keptBy(text, steps);
        expect([now, kept]).toEqual([expect.stringMatching(`^${words}`), ["ben.b"]]);
        const redo = undoStep(text, undo, 8, steps);
        expect(keptBy(text, [...steps, redo])[0]).toBe(now);
      }
      const benBack = undoStep(text, ben, 8, [ana, ben, seen]);
      expect(keptBy(text, [ana, ben, seen, benBack])).toEqual(["Hello world", []]);
    }
  }
});

// witness: packages/shared/src/design/edit.ts | const layout = (blanks: string) => (blanks.includes("\n") ? blanks : ""); → const layout = (blanks: string) => blanks;
it("DSG-MARK-ONOFF: Ana bolds the last word of a line and takes it off by her key, links it and takes it back by her undo, five times over, each folded on the save her Mate made of the one before: the line is the same bytes each time it is off; breaks: each look taken back leaves one more blank at the line's end, in the design", () => {
  let saved = { text: page("Plum Shop"), ids: idsOf(page("Plum Shop"), "c0") };
  const steps: Array<OpStep> = [];
  const press = (clock: number, mark: WordMark): OpStep => {
    const tree = readScreen(saved.text);
    const node = [...tree.nodes.values()].find((one) => one.tag === "p")!.id;
    const out = markWords({
      tree,
      runs: runsOf(saved.text, tree, node),
      from: 5,
      to: 9,
      mark,
      base: {},
      theme: null,
    })!;
    const edit = { kind: "words" as const, node, runs: out.runs, made: out.made };
    const ops = editOps(saved, edit, { seat: "ana.a", clock }, () => null);
    if ("apart" in ops) throw new Error("ids apart");
    return { seat: "ana.a", clock, file: FILE, ops };
  };
  const lines: Array<string | null> = [];
  for (let clock = 1; clock <= 20; clock += 1) {
    const step =
      clock % 4 === 0
        ? undoStep(page("Plum Shop"), steps.at(-1)!, clock, steps)
        : press(clock, clock % 4 === 3 ? linkTo("https://example.com") : BOLD);
    steps.push(step);
    saved = fileNow(FILE, saved, steps).file!;
    if (clock % 2 === 0) lines.push(wordsOf(saved.text));
  }
  expect(new Set(lines)).toEqual(new Set(["Plum Shop"]));
});

// witness: packages/shared/src/design/ops.ts |       if (words.trim() !== "") continue; →       continue;
it("DSG-MARK-EMPTYLOOK: Ana bolds or links a word, Ben types in her look, Ana deletes her own letters there: a fold without Ben's typing yet leaves her look holding no word, and writes no empty look into the page; once his typing comes, his letters stand in her look where it stood, folded from the steps or from the page saved without it; breaks: the saved page holds an empty `<strong>`, a place words are typed into unseen", () => {
  const text = page("By picture");
  const base = { text, ids: idsOf(text, "c0") };
  for (const mark of [BOLD, linkTo("https://example.com")]) {
    const ana = stepOf(text, "ana.a", 1, 3, 5, mark);
    const look = "s:ana.a:1:0";
    const line = ana.ops.find((op) => op.op === "runs")!.id;
    const runs = (inside: string): ReadonlyArray<WordRun> => [
      "By ",
      { node: look, runs: [inside] },
      "cture",
    ];
    const ben: OpStep = {
      seat: "ben.b",
      clock: 2,
      file: FILE,
      ops: [{ op: "runs", id: line, from: runs("pi"), to: runs("pi bent") }],
    };
    const mine: OpStep = {
      seat: "ana.a",
      clock: 3,
      file: FILE,
      ops: [{ op: "runs", id: line, from: runs("pi bent"), to: runs(" bent") }],
    };
    const saved = fileNow(FILE, base, [ana, mine]).file!;
    const open = /<[^>]+>/u.exec(folded(text, [ana]).words!)![0];
    expect([
      wordsOf(saved.text),
      wordsOf(fileNow(FILE, base, [ana, ben, mine]).file?.text),
      wordsOf(fileNow(FILE, saved, [ana, ben, mine]).file?.text),
    ]).toEqual([
      "By cture",
      `By ${open} bent</${open.slice(1, open.search(/[ >]/u))}>cture`,
      `By ${open} bent</${open.slice(1, open.search(/[ >]/u))}>cture`,
    ]);
  }
});

// witness: packages/shared/src/design/ops.ts |       if (one.op.html.replace(/<[^>]*>/gu, "").trim() === "") continue; →       if (false) continue;
it("DSG-MARK-EMPTYKEPT: Elements put in among a line's words with no word of their own stay in the page: a picture, a component's set, a dot an agent or a person put in empty, a link round a picture alone; breaks: a fold takes every picture and status dot placed in a line out of the page", () => {
  const text = page("Hello world");
  const base = { text, ids: idsOf(text, "c0") };
  const line = stepOf(text, "ana.a", 1, 6, 11, BOLD).ops.find((op) => op.op === "runs")!.id;
  const among = { chars: 5, spaceBefore: true, spaceAfter: false };
  const put = (seat: string, html: string) =>
    wordsOf(
      fileNow(FILE, base, [
        {
          seat,
          clock: 2,
          file: FILE,
          ops: [{ op: "insert", id: `s:${seat}:2:0`, html, parent: line, after: null, among }],
        },
      ]).file?.text,
    );
  const dot = '<span class="size-2 rounded-full bg-primary"></span>';
  expect([
    put("ana.a", '<img src="./assets/a.png" alt="">'),
    put("ana.a", '<x-set name="Button" style="background-color: #d03cd6"></x-set>'),
    put("juno", dot),
    put("ana.a", dot),
    put("ana.a", '<a href="/x"><img src="./assets/a.png" alt=""></a>'),
  ]).toEqual([
    'Hello <img src="./assets/a.png" alt="">world',
    'Hello <x-set name="Button" style="background-color: #d03cd6"></x-set>world',
    `Hello ${dot}world`,
    `Hello ${dot}world`,
    'Hello <a href="/x"><img src="./assets/a.png" alt=""></a>world',
  ]);
});

// witness: packages/shared/src/design/ops.ts |       if (look === undefined || !WORD_LOOKS.has(look.tag)) continue; →       if (look === undefined) continue;
it("DSG-MARK-EMPTYBOX: A box put in among a card's words with words of its own, its words taken out after, stays in the page empty: it is no look; breaks: a box whose words Ben deleted is taken out of the page at the next fold", () => {
  const among = { chars: 5, spaceBefore: true, spaceAfter: false };
  const card = `<title>Home</title>\n<body>\n  <div class="card">Hello world</div>\n</body>\n`;
  const cardIds = idsOf(card, "c0");
  const box = "s:ana.a:2:0";
  const boxed = fileNow(FILE, { text: card, ids: cardIds }, [
    {
      seat: "ana.a",
      clock: 2,
      file: FILE,
      ops: [
        {
          op: "insert",
          id: box,
          html: '<div class="box">h3</div>',
          parent: [...cardIds.values()].at(-1)!,
          after: null,
          among,
        },
      ],
    },
    { seat: "ben.b", clock: 3, file: FILE, ops: [{ op: "runs", id: box, from: ["h3"], to: [] }] },
  ]).file?.text;
  expect(/<div class="card">(.*)<\/div>/u.exec(boxed ?? "")?.[1]).toBe(
    'Hello <div class="box"></div>world',
  );
});
