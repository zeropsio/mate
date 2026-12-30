import { expect, it } from "vite-plus/test";

import { holdsSaid, holdsStep } from "@t3tools/shared/design/holds";
import { fileNow, idsOf, type OpStep } from "@t3tools/shared/design/ops";
import { readScreen } from "@t3tools/shared/design/tree";

import {
  broughtBack,
  foldFile,
  overText,
  stampKey,
  stepsToFold,
  thingsLetGo,
  underText,
} from "../ownSteps";

const F = "home.html";
const PAGE = `<title>Home</title>\n<body>\n  <h1>Hello</h1>\n</body>\n`;
const base = { text: PAGE, ids: idsOf(PAGE, "c0") };
const ANA = "juno.a";
const BEN = "mira.b";
const TEXT = `s:${ANA}:1:0`;

/** The words of the element `id` in a text, and its own html; null where it does not stand. */
const elementOf = (text: string, ids: ReadonlyMap<number, string>, id: string) => {
  const tree = readScreen(text);
  const order = [...tree.nodes.values()]
    .filter((node) => node.id !== tree.body)
    .toSorted((a, b) => a.range[0] - b.range[0]);
  const at = [...ids.entries()].find(([, one]) => one === id)?.[0];
  const node = at === undefined ? undefined : order[at];
  return node === undefined
    ? null
    : { words: node.text ?? "", html: text.slice(node.range[0], node.range[1]) };
};
const orders = <T>(all: ReadonlyArray<T>): ReadonlyArray<ReadonlyArray<T>> =>
  all.length <= 1
    ? [all]
    : all.flatMap((one, at) =>
        orders([...all.slice(0, at), ...all.slice(at + 1)]).map((rest) => [one, ...rest]),
      );
/**
 * Whether she can make her own steps in this order: her undo takes back her latest change still
 * standing (W her words, D her delete), and she writes and takes back her words only while the
 * text stands on her canvas. His words may come in anywhere: he writes on what he has heard.
 */
const herOwn = (order: ReadonlyArray<string>) => {
  const standing: string[] = [];
  for (const one of order)
    if (one === "W" || one === "D") {
      if (one === "W" && standing.includes("D")) return false;
      standing.push(one);
    } else if (one === "U" || one === "R") {
      if (standing.pop() !== (one === "U" ? "W" : "D")) return false;
    }
  return true;
};
// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         return reverse(undone, op.keep); →         return [op];
it("PPL-FOLDTABLE: Every order of her words, a colleague's words, her undo of her words (and of the making), her delete and its undo on one text she made, another new text of hers waiting or none, at her canvas and at his, its Mate silent from any of those steps on, with the poorest hand (her taken steps only where her undo and redo entries name them, his heard ones only where her Mate's text lacks them) and the full one: the canvas shows that text as the fold of every step does, or that fold without some of the other person's steps; breaks: a canvas shows words of hers she took back, or not the ones she wrote, or none, until its Mate answers", () => {
  const apart: string[] = [];
  const counts = { poor: { plain: 0, late: 0 }, full: { plain: 0, late: 0 } };
  for (const order of [
    ...orders(["W", "C", "U"]),
    ...orders(["W", "C", "U", "D"]),
    ...orders(["W", "C", "U", "D", "R"]),
  ])
    for (const [alsoMaking, another] of [
      [false, true],
      [true, true],
      [false, false],
      [true, false],
    ] as const) {
      if (!herOwn(order)) continue;
      const made: OpStep = {
        seat: ANA,
        clock: 1,
        file: F,
        ops: [{ op: "insert", id: TEXT, html: "<p>Text</p>", parent: "body", after: null }],
      };
      const steps: OpStep[] = [made];
      const at: Record<string, number> = {};
      for (const [n, one] of order.entries()) {
        const clock = n + 2;
        const now = fileNow(F, base, steps).file!;
        const text = elementOf(now.text, now.ids, TEXT);
        // He writes on what he sees: where her delete or her undo of the making took the text away
        // and he had not heard it yet, on the text as it stood without them.
        const seen =
          text ??
          (() => {
            const before = fileNow(
              F,
              base,
              steps.filter(
                (one) =>
                  one.seat !== ANA ||
                  !one.ops.some(
                    (op) => op.op === "delete" || (op.op === "undo" && op.of.clock === 1),
                  ),
              ),
            ).file!;
            return elementOf(before.text, before.ids, TEXT);
          })();
        const words = (one === "C" ? seen : text)?.words ?? "Text";
        const step = (seat: string, ops: OpStep["ops"]): OpStep => ({ seat, clock, file: F, ops });
        steps.push(
          one === "W"
            ? step(ANA, [{ op: "runs", id: TEXT, from: [words], to: ["Open at six"] }])
            : one === "C"
              ? step(BEN, [{ op: "runs", id: TEXT, from: [words], to: [`Now ${words}`] }])
              : one === "U"
                ? step(ANA, [
                    { op: "undo", of: { seat: ANA, clock: at.W! } },
                    ...(alsoMaking ? [{ op: "undo" as const, of: { seat: ANA, clock: 1 } }] : []),
                  ])
                : one === "D"
                  ? step(ANA, [
                      {
                        op: "delete",
                        id: TEXT,
                        was: text?.html ?? "<p>Text</p>",
                        ids: [TEXT],
                        parent: "body",
                        after: null,
                      },
                    ])
                  : step(ANA, [{ op: "undo", of: { seat: ANA, clock: at.D! } }]),
        );
        at[one] = clock;
      }
      // Another new text of hers waiting, or nothing more of hers.
      const other = `s:${ANA}:${String(steps.length + 1)}:0`;
      if (another)
        steps.push({
          seat: ANA,
          clock: steps.length + 1,
          file: F,
          ops: [{ op: "insert", id: other, html: "<p>Two</p>", parent: "body", after: null }],
        });
      const words = (text: { text: string; ids: ReadonlyMap<number, string> }) =>
        `${elementOf(text.text, text.ids, TEXT)?.words ?? "-"}${another && text.text.includes(">Two<") ? "+Two" : ""}`;
      const truth = words(fileNow(F, base, steps).file!);
      const undoneBy = (one: OpStep) =>
        one.ops.flatMap((op) => (op.op === "undo" ? [stampKey(op.of)] : []));
      for (const [me, them] of [
        [ANA, BEN],
        [BEN, ANA],
      ] as const)
        for (const hand of ["poor", "full"] as const)
          for (let silent = 1; silent <= steps.length - (another ? 1 : 0); silent += 1) {
            const known = steps.slice(0, silent);
            const text = fileNow(F, base, known).file!;
            const said = holdsSaid(known);
            const holds = (one: OpStep) => holdsStep(said, one.seat, one.clock);
            const mine = steps.filter((one) => one.seat === me);
            const pending = mine.filter((one) => !holds(one));
            // The poorest hand: of hers only what waits and what her undo and redo entries name,
            // of his only what her Mate's text does not hold.
            const named = mine.filter((one) =>
              pending.some((wait) => undoneBy(wait).includes(stampKey(one))),
            );
            const heard = steps.filter(
              (one) => one.seat === them && (hand === "full" || !holds(one)),
            );
            const atHand = new Map(
              (hand === "full" ? [...mine, ...heard] : [...named, ...pending, ...heard]).map(
                (one) => [stampKey(one), one] as const,
              ),
            );
            // The last text that held a thing her held deletion took away, as the session keeps it.
            const lastHeld = new Map<string, { html: string; ids: ReadonlyArray<string> }>();
            known.forEach((one, at) => {
              if (one.seat !== me || !one.ops.some((op) => op.op === "delete")) return;
              const [was, now] = [known.slice(0, at), known.slice(0, at + 1)].map(
                (some) => fileNow(F, base, some).file!,
              );
              for (const [id, thing] of thingsLetGo(
                { text: was!.text, ids: [...was!.ids.values()] },
                [...now!.ids.values()],
              ))
                lastHeld.set(id, thing);
            });
            const folded = stepsToFold(
              F,
              overText(
                pending,
                heard,
                holds,
                () => false,
                (stamp) => atHand.get(stampKey(stamp)),
                text,
                hand === "full" ? mine : [...named, ...pending],
              ),
              atHand,
            );
            const under = underText(
              F,
              text,
              broughtBack(
                F,
                pending,
                holds,
                (stamp) => atHand.get(stampKey(stamp)),
                (id) => lastHeld.get(id),
              ),
            );
            const shown = words(foldFile(F, under, folded)!);
            if (shown === truth) {
              counts[hand].plain += 1;
              continue;
            }
            // Late with a change of the other person's: the fold of all without some of the other's steps.
            const theirs = steps.filter((one) => one.seat === them);
            // (His words written in her text show only as his "Now ": her canvas without them.)
            const late =
              (them === BEN && truth.replace("Now ", "") === shown) ||
              Array.from({ length: 2 ** theirs.length }, (_, mask) =>
                steps.filter((one) => !theirs.some((his, bit) => his === one && (mask >> bit) & 1)),
              ).some((some) => words(fileNow(F, base, some).file!) === shown);
            if (late) {
              counts[hand].late += 1;
              continue;
            }
            apart.push(
              `${hand} hand, ${me === ANA ? "her" : "his"} canvas ${order.join("")}${alsoMaking ? "+making" : ""}${another ? "" : " alone"} silent from ${String(silent)}: ${shown}, all steps ${truth}`,
            );
          }
    }
  process.stderr.write(
    `FOLDTABLE poor plain ${String(counts.poor.plain)} late ${String(counts.poor.late)}, full plain ${String(counts.full.plain)} late ${String(counts.full.late)}, apart ${String(apart.length)}\n`,
  );
  expect(apart).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     if (between) continue; →     void between;
it("PPL-PAIRBETWEEN: Her words and her undo of them, both unsent, with a colleague's words heard between them on the same words, are folded with his, not dropped as a pair; breaks: his words stand on hers, which every Mate takes back under his", () => {
  const step = (seat: string, clock: number, op: OpStep["ops"][number]): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [op],
  });
  const hers = step(ANA, 3, { op: "runs", id: TEXT, from: ["Text"], to: ["Open at six"] });
  const his = step(BEN, 4, {
    op: "runs",
    id: TEXT,
    from: ["Open at six"],
    to: ["Now Open at six"],
  });
  const back = step(ANA, 5, { op: "undo", of: { seat: ANA, clock: 3 } });
  expect(stepsToFold(F, [hers, his, back], new Map()).map(stampKey)).toEqual(
    [hers, his, back].map(stampKey),
  );
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         if (one.op === "drop" || makes === true) page = lastHeld(file) ?? page; →         void makes;
it("PPL-PAGETABLE: Every order of her words in a page she made, a colleague's words in it, her undo of her words (and of the making), the undo of that undo, her drop of the page and its undo, at her canvas and at his, its Mate silent from any of those steps on, with the poorest hand and the full one: the canvas shows the page as the fold of every step does, or that fold without some of the other person's steps; breaks: a page she took back stands on her canvas, at no place of its own, until her Mate answers", () => {
  const P = "two.html";
  const MADE = `<title>Two</title>\n<body>\n  <p>Text</p>\n</body>\n`;
  const made: OpStep = { seat: ANA, clock: 1, file: P, ops: [{ op: "make", file: P, text: MADE }] };
  const first = fileNow(P, null, [made]).file!;
  const LINE = [...first.ids.values()].find(
    (id) => elementOf(first.text, first.ids, id)?.html.startsWith("<p") === true,
  )!;
  const apart: string[] = [];
  const counts = { poor: { plain: 0, late: 0 }, full: { plain: 0, late: 0 } };
  /** What a page shows: its line's words, "-" where the page stands nowhere. */
  const shownOf = (page: { text: string; ids: ReadonlyMap<number, string> } | null) =>
    page === null ? "-" : (elementOf(page.text, page.ids, LINE)?.words ?? "(no line)");
  /** Whether she can make her own steps in this order, on her canvas as it stands. */
  const hersCan = (order: ReadonlyArray<string>, alsoMaking: boolean) => {
    const done: string[] = [];
    const redo: string[] = [];
    let page = true;
    for (const one of order) {
      if (one === "C") continue;
      if (one === "W" || one === "D") {
        if (!page) return false;
        done.push(one);
        redo.length = 0;
        if (one === "D") page = false;
      } else if (one === "U") {
        if (done.pop() !== "W") return false;
        redo.push("U");
        if (alsoMaking) page = false;
      } else if (one === "Y") {
        if (redo.pop() !== "U") return false;
        done.push("W");
        page = true;
      } else if (one === "R") {
        if (done.pop() !== "D") return false;
        redo.push("R");
        page = true;
      }
    }
    return true;
  };
  for (const order of [
    ...orders(["W", "C", "U"]),
    ...orders(["W", "C", "U", "Y"]),
    ...orders(["W", "C", "D"]),
    ...orders(["W", "C", "D", "R"]),
    ...orders(["W", "C", "U", "D", "R"]),
  ].flatMap((order) => [order, order.filter((one) => one !== "C")]))
    for (const alsoMaking of [false, true]) {
      if (!hersCan(order, alsoMaking)) continue;
      const steps: OpStep[] = [made];
      const at: Record<string, number> = {};
      for (const [n, one] of order.entries()) {
        const clock = n + 2;
        const now = fileNow(P, null, steps).file;
        // He writes on what he sees: where her undo of the making or her drop took the page away
        // and he had not heard it yet, on the page as it stood without them.
        const seen =
          now ??
          fileNow(
            P,
            null,
            steps.filter(
              (one) =>
                one.seat !== ANA ||
                !one.ops.some((op) => op.op === "drop" || (op.op === "undo" && op.of.clock === 1)),
            ),
          ).file;
        const words = (on: typeof now) =>
          on === null ? "Text" : (elementOf(on.text, on.ids, LINE)?.words ?? "Text");
        const step = (seat: string, ops: OpStep["ops"]): OpStep => ({ seat, clock, file: P, ops });
        steps.push(
          one === "W"
            ? step(ANA, [{ op: "runs", id: LINE, from: [words(now)], to: ["Open at six"] }])
            : one === "C"
              ? step(BEN, [
                  { op: "runs", id: LINE, from: [words(seen)], to: [`Now ${words(seen)}`] },
                ])
              : one === "U"
                ? step(ANA, [
                    { op: "undo", of: { seat: ANA, clock: at.W! } },
                    ...(alsoMaking ? [{ op: "undo" as const, of: { seat: ANA, clock: 1 } }] : []),
                  ])
                : one === "Y"
                  ? step(ANA, [{ op: "undo", of: { seat: ANA, clock: at.U! } }])
                  : one === "D"
                    ? step(ANA, [
                        { op: "drop", file: P, was: now!.text, ids: [...now!.ids.values()] },
                      ])
                    : step(ANA, [{ op: "undo", of: { seat: ANA, clock: at.D! } }]),
        );
        at[one] = clock;
      }
      const truth = shownOf(fileNow(P, null, steps).file);
      const theirsOf = (them: string) => steps.filter((one) => one.seat === them);
      for (const [me, them] of [
        [ANA, BEN],
        [BEN, ANA],
      ] as const)
        for (const hand of ["poor", "full"] as const)
          for (let silent = 1; silent <= steps.length; silent += 1) {
            const known = steps.slice(0, silent);
            const text = fileNow(P, null, known).file;
            const said = holdsSaid(known);
            const holds = (one: OpStep) => holdsStep(said, one.seat, one.clock);
            const mine = steps.filter((one) => one.seat === me);
            const pending = mine.filter((one) => !holds(one));
            // The poorest hand: of hers only what waits and what her waiting undos name, through
            // undos of undos; of his only what her Mate's text does not hold.
            const byKey = new Map(steps.map((one) => [stampKey(one), one] as const));
            const named = new Set<string>();
            const reach = (one: OpStep) => {
              for (const op of one.ops)
                if (op.op === "undo" && !named.has(stampKey(op.of))) {
                  named.add(stampKey(op.of));
                  const next = byKey.get(stampKey(op.of));
                  if (next !== undefined) reach(next);
                }
            };
            for (const one of pending) reach(one);
            const heard = steps.filter(
              (one) => one.seat === them && (hand === "full" || !holds(one)),
            );
            const atHand = new Map(
              (hand === "full"
                ? [...mine, ...heard]
                : [...mine.filter((one) => named.has(stampKey(one))), ...pending, ...heard]
              ).map((one) => [stampKey(one), one] as const),
            );
            // The last text that held a thing (an element of the page, or the page) her held
            // steps took away, as the session keeps it.
            const lastHeld = new Map<string, { html: string; ids: ReadonlyArray<string> }>();
            for (let end = 1; end < known.length; end += 1) {
              const [was, now] = [known.slice(0, end), known.slice(0, end + 1)].map(
                (some) => fileNow(P, null, some).file,
              );
              if (was === null || was === undefined) continue;
              const wasIds = [...was.ids.values()];
              for (const [id, thing] of thingsLetGo(
                { text: was.text, ids: wasIds },
                now === null || now === undefined ? [] : [...now.ids.values()],
              ))
                lastHeld.set(id, thing);
              if (now === null || now === undefined)
                lastHeld.set(P, { html: was.text, ids: wasIds });
            }
            const stepOf = (stamp: { seat: string; clock: number }) => atHand.get(stampKey(stamp));
            const back = broughtBack(P, pending, holds, stepOf, (id) => lastHeld.get(id));
            // Where her Mate's text lacks the page, what is laid stands on the page brought back.
            const on = text ?? underText(P, null, { page: back.page, restores: [], things: [] });
            const folded = stepsToFold(
              P,
              overText(
                pending,
                heard,
                holds,
                () => false,
                stepOf,
                on,
                hand === "full" ? mine : [...atHand.values()].filter((one) => one.seat === me),
              ),
              atHand,
            );
            const under = underText(P, text, back);
            const shown = shownOf(foldFile(P, under, folded));
            if (shown === truth) {
              counts[hand].plain += 1;
              continue;
            }
            const theirs = theirsOf(them);
            const late =
              (them === BEN && truth.replace("Now ", "") === shown) ||
              Array.from({ length: 2 ** theirs.length }, (_, mask) =>
                steps.filter((one) => !theirs.some((his, bit) => his === one && (mask >> bit) & 1)),
              ).some((some) => shownOf(fileNow(P, null, some).file) === shown);
            if (late) {
              counts[hand].late += 1;
              continue;
            }
            apart.push(
              `${hand} hand, ${me === ANA ? "her" : "his"} canvas ${order.join("")}${alsoMaking ? "+making" : ""} silent from ${String(silent)}: ${shown}, all steps ${truth}`,
            );
          }
    }
  process.stderr.write(
    `PAGETABLE poor plain ${String(counts.poor.plain)} late ${String(counts.poor.late)}, full plain ${String(counts.full.plain)} late ${String(counts.full.late)}, apart ${String(apart.length)}\n${apart.slice(0, 40).join("\n")}\n`,
  );
  expect(apart).toEqual([]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |     ...heardToDraw(waiting, inText, [...own, ...taken]), →     ...heardToDraw(waiting, inText, own),
it("PPL-OWNWORDHELD: Ana writes in her new text, Ben writes before her words on what he hears, and his Mate takes his words before hers: on his canvas her words wait under his, which his Mate's text holds, and her later word in the line comes on his; breaks: his own words go from his canvas until his Mate holds hers", () => {
  const line = (seat: string, clock: number, from: string, to: string): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [{ op: "runs", id: TEXT, from: [from], to: [to] }],
  });
  const made: OpStep = {
    seat: ANA,
    clock: 1,
    file: F,
    ops: [{ op: "insert", id: TEXT, html: "<p>Text</p>", parent: "body", after: null }],
  };
  const hers = line(ANA, 2, "Text", "Open at six");
  const his = line(BEN, 3, "Open at six", "Now Open at six");
  const again = line(ANA, 4, "Now Open at six", "Now Open at Xsix");
  // His Mate holds her text and his words, not yet her words.
  const said = holdsSaid([made, his]);
  const holds = (one: OpStep) => holdsStep(said, one.seat, one.clock);
  const text = fileNow(F, base, [made, his]).file!;
  const heard = [made, hers, again];
  const atHand = new Map([...heard, his].map((one) => [stampKey(one), one] as const));
  const folded = stepsToFold(
    F,
    overText(
      [],
      heard,
      holds,
      () => false,
      (stamp) => atHand.get(stampKey(stamp)),
      text,
      [his],
    ),
    atHand,
  );
  const shown = (on: { text: string; ids: ReadonlyMap<number, string> } | null) =>
    on === null ? null : elementOf(on.text, on.ids, TEXT)?.words;
  expect([shown(text), shown(foldFile(F, text, folded))]).toEqual([
    "Now Open at six",
    "Now Open at Xsix",
  ]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         (on(step) || undoneBy(step).some((stamp) => on(stepOf(stamp)))) →         on(step)
it("PPL-BACKASDELETED: Her undo of her deletion, waiting over a text that took her deletion together with steps of hers on the thing no text showed (her move and its undo), brings the thing back as she deleted it; breaks: she moves a box, takes the move back, deletes the box and takes that back while her Mate is late, and the box comes back where her taken-back move put it", () => {
  const P = `<title>Plans</title>\n<body>\n  <div data-k="p1" class="absolute left-[40px]">p1</div>\n</body>\n`;
  const page = { text: P, ids: idsOf(P, "c0") };
  const p1 = page.ids.get(0)!;
  const step = (clock: number, ops: OpStep["ops"]): OpStep => ({ seat: ANA, clock, file: F, ops });
  const moved = step(1, [
    {
      op: "style",
      id: p1,
      prop: "left",
      to: "255px",
      from: null,
      add: ["left-127.5"],
      drop: ["left-[40px]"],
    },
  ]);
  const unmoved = step(2, [{ op: "undo", of: { seat: ANA, clock: 1 } }]);
  const was = '<div data-k="p1" class="absolute left-[40px]">p1</div>';
  const deleted = step(3, [{ op: "delete", id: p1, ids: [p1], parent: "body", after: null, was }]);
  const back = step(4, [{ op: "undo", of: { seat: ANA, clock: 3 } }]);
  // The Mate's texts: one that holds her move only, then one that holds her undo of it and her deletion at once.
  const holdsOf = (...clocks: number[]) => holdsSaid(clocks.map((clock) => ({ seat: ANA, clock })));
  const first = { ...fileNow(F, page, [moved]).file!, holds: holdsOf(1) };
  const next = { ...fileNow(F, page, [moved, unmoved, deleted]).file!, holds: holdsOf(1, 2, 3) };
  const lastHeld = new Map<
    string,
    { html: string; ids: ReadonlyArray<string>; holds?: typeof first.holds }
  >();
  for (const [id, thing] of thingsLetGo({ text: first.text, ids: [...first.ids.values()] }, [
    ...next.ids.values(),
  ]))
    lastHeld.set(id, { ...thing, holds: first.holds });
  const mine = [moved, unmoved, deleted, back];
  const atHand = new Map(mine.map((one) => [stampKey(one), one] as const));
  const holds = (one: OpStep) => holdsStep(next.holds, one.seat, one.clock);
  const pending = [back];
  const brought = broughtBack(
    F,
    pending,
    holds,
    (stamp) => atHand.get(stampKey(stamp)),
    (id) => lastHeld.get(id),
  );
  const folded = stepsToFold(
    F,
    overText(
      pending,
      [],
      holds,
      () => false,
      (stamp) => atHand.get(stampKey(stamp)),
      next,
      mine,
      brought.things,
    ),
    atHand,
  );
  const under = underText(F, next, brought);
  const shown = foldFile(F, under, folded)!;
  expect(elementOf(shown.text, shown.ids, p1)?.html).toBe(was);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |       const op = one.op === "style" ? { ...one, drop } : one; →       const op = one;
it("PPL-BACKPASTTAKEN: Her waiting undo of her look, over a text that holds it, a colleague's look before it and his undo of that, sets the value back to what stands without hers: from before both, never to his value taken back; breaks: Ben colours a box, Ana colours it over, Ben takes his back, Ana takes hers back while her Mate is late, and her canvas shows Ben's colour, which her next colour then builds on", () => {
  const P = `<title>Home</title>\n<body>\n  <div data-k="h4" class="bg-[#123123]">h4</div>\n</body>\n`;
  const page = { text: P, ids: idsOf(P, "c0") };
  const h4 = page.ids.get(0)!;
  const fill = (seat: string, clock: number, from: string, to: string): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [
      {
        op: "style",
        id: h4,
        prop: "background-color",
        to,
        from: null,
        add: [`bg-[${to}]`],
        drop: [`bg-[${from}]`],
      },
    ],
  });
  const his = fill(BEN, 116, "#123123", "#379575");
  const hers = fill(ANA, 143, "#379575", "#b0fcbf");
  const hisBack: OpStep = {
    seat: BEN,
    clock: 230,
    file: F,
    ops: [{ op: "undo", of: { seat: BEN, clock: 116 } }],
  };
  const herBack: OpStep = {
    seat: ANA,
    clock: 231,
    file: F,
    ops: [{ op: "undo", of: { seat: ANA, clock: 143 } }],
  };
  const held = [his, hers, hisBack];
  const text = { ...fileNow(F, page, held).file!, holds: holdsSaid(held) };
  const holds = (one: OpStep) => holdsStep(text.holds, one.seat, one.clock);
  const atHand = new Map([...held, herBack].map((one) => [stampKey(one), one] as const));
  const laid = overText(
    [herBack],
    [his, hisBack],
    holds,
    () => false,
    (stamp) => atHand.get(stampKey(stamp)),
    text,
    [hers, herBack],
  );
  const shown = foldFile(F, text, stepsToFold(F, laid, atHand))!;
  expect(elementOf(shown.text, shown.ids, h4)?.html).toBe(
    elementOf(fileNow(F, page, [...held, herBack]).file!.text, page.ids, h4)?.html,
  );
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         (on(step) || undoneBy(step).some((stamp) => on(stepOf(stamp)))) →         undoneBy(step).some((stamp) => on(stepOf(stamp)))
it("PPL-BACKWITHHIS: Her undo of her deletion, waiting over a text that holds her deletion and a colleague's later move of the thing, brings the thing back with his move on it; breaks: Ana deletes a box and takes the deletion back while her Mate is late, Ben moves the box meanwhile, and once her Mate's text holds his move her box jumps back to where it stood before, where her next move then starts", () => {
  const P = `<title>Plans</title>\n<body>\n  <div data-k="p2" class="absolute left-[240px]">p2</div>\n</body>\n`;
  const page = { text: P, ids: idsOf(P, "c0") };
  const p2 = page.ids.get(0)!;
  const was = '<div data-k="p2" class="absolute left-[240px]">p2</div>';
  const deleted: OpStep = {
    seat: ANA,
    clock: 3,
    file: F,
    ops: [{ op: "delete", id: p2, ids: [p2], parent: "body", after: null, was }],
  };
  const moved: OpStep = {
    seat: BEN,
    clock: 5,
    file: F,
    ops: [
      {
        op: "style",
        id: p2,
        prop: "left",
        to: "420px",
        from: null,
        add: ["left-210"],
        drop: ["left-[240px]"],
      },
    ],
  };
  const back: OpStep = {
    seat: ANA,
    clock: 6,
    file: F,
    ops: [{ op: "undo", of: { seat: ANA, clock: 3 } }],
  };
  // The Mate's texts: the page before her deletion, then one that holds her deletion and his move.
  const first = { ...page, holds: holdsSaid([]) };
  const next = { ...fileNow(F, page, [deleted, moved]).file!, holds: holdsSaid([deleted, moved]) };
  const lastHeld = new Map<
    string,
    { html: string; ids: ReadonlyArray<string>; holds?: typeof first.holds }
  >();
  for (const [id, thing] of thingsLetGo({ text: first.text, ids: [...first.ids.values()] }, [
    ...next.ids.values(),
  ]))
    lastHeld.set(id, { ...thing, holds: first.holds });
  const atHand = new Map([deleted, moved, back].map((one) => [stampKey(one), one] as const));
  const holds = (one: OpStep) => holdsStep(next.holds, one.seat, one.clock);
  const stepOf = (stamp: { seat: string; clock: number }) => atHand.get(stampKey(stamp));
  const brought = broughtBack(F, [back], holds, stepOf, (id) => lastHeld.get(id));
  const laid = overText(
    [back],
    [moved],
    holds,
    () => false,
    stepOf,
    next,
    [deleted, back],
    brought.things,
  );
  const shown = foldFile(F, underText(F, next, brought), stepsToFold(F, laid, atHand))!;
  expect(elementOf(shown.text, shown.ids, p2)?.html).toBe(
    '<div data-k="p2" class="absolute left-210">p2</div>',
  );
});

/** 1510's steps on one heading: a second tab's align to 717 and its undo, an align after it from 717 and that align's undo. */
const alignsOf1510 = () => {
  const P = `<title>Home</title>\n<body>\n  <div data-k="h3" class="absolute left-[40px] top-[200px]">h3</div>\n</body>\n`;
  const page = { text: P, ids: idsOf(P, "c0") };
  const h3 = page.ids.get(0)!;
  const left = (seat: string, clock: number, from: string, to: string): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [
      {
        op: "style",
        id: h3,
        prop: "left",
        to,
        from: null,
        add: [`left-${to}`],
        drop: [`left-${from}`],
      },
    ],
  });
  const undo = (seat: string, clock: number, of: number): OpStep => ({
    seat,
    clock,
    file: F,
    ops: [{ op: "undo", of: { seat, clock: of } }],
  });
  const tabAlign = left(BEN, 7, "[40px]", "[717px]");
  const herAlign = left(ANA, 15, "[717px]", "169.5");
  const tabBack = undo(BEN, 17, 7);
  const herBack = undo(ANA, 29, 15);
  const held = [tabAlign, herAlign, tabBack];
  const text = { ...fileNow(F, page, held).file!, holds: holdsSaid(held) };
  const holds = (one: OpStep) => holdsStep(text.holds, one.seat, one.clock);
  /** h3's left as a canvas shows it, its steps laid over the text by every Mate's rules. */
  const shown = (
    own: ReadonlyArray<OpStep>,
    heard: ReadonlyArray<OpStep>,
    mine: ReadonlyArray<OpStep>,
    known: ReadonlyArray<OpStep> = [],
    /** Steps the canvas let go: the looks they set. */
    forgotten: ReadonlyArray<OpStep> = [],
  ) => {
    const atHand = new Map([...own, ...heard, ...mine].map((one) => [stampKey(one), one] as const));
    const stepOf = (stamp: { seat: string; clock: number }) =>
      atHand.get(stampKey(stamp)) ?? known.find((one) => stampKey(one) === stampKey(stamp));
    const keeps = {
      settingOf: (file: string, id: string, prop: string, tokens: ReadonlyArray<string>) =>
        known.filter(
          (one) =>
            one.file === file &&
            one.ops.some(
              (op) =>
                op.op === "style" &&
                op.id === id &&
                op.prop === prop &&
                op.add.join(" ") === tokens.join(" "),
            ),
        ),
      takesBack: (key: string) =>
        known.some((one) => one.ops.some((op) => op.op === "undo" && stampKey(op.of) === key)),
      forgot: (file: string, id: string, prop: string, tokens: ReadonlyArray<string>) =>
        forgotten.some(
          (one) =>
            one.file === file &&
            one.ops.some(
              (op) =>
                op.op === "style" &&
                op.id === id &&
                op.prop === prop &&
                op.add.join(" ") === tokens.join(" "),
            ),
        ),
    };
    const laid = overText(own, heard, holds, () => false, stepOf, text, mine, [], keeps);
    const out = foldFile(F, text, stepsToFold(F, laid, atHand))!;
    return /left-\S+?(?=[ "])/u.exec(elementOf(out.text, out.ids, h3)?.html ?? "")?.[0];
  };
  return { tabAlign, herAlign, tabBack, herBack, shown };
};

// witness: apps/web/src/components/zerops/designs/ownSteps.ts | setter(known.settingOf(step.file, op.id, op.prop, tokens)); → undefined;
it("PPL-KNOWNBACK: Ana's undo of her align, heard by her second tab over a text that holds her align, the tab's own earlier align to 717 and the tab's undo of it, shows the heading where it stands without her align (40) at once, the tab's own steps kept known though no entry of its stacks names them any more; breaks: the tab shows 717, a value nobody's page holds, until its Mate holds her undo", () => {
  const { tabAlign, herAlign, tabBack, herBack, shown } = alignsOf1510();
  expect([
    shown([], [herAlign, herBack], [], [tabAlign, tabBack]),
    shown([], [herAlign, herBack], [tabAlign, tabBack]),
  ]).toEqual(["left-[40px]", "left-[40px]"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |         return stands || !known.forgot(step.file, op.id, op.prop, tokens) ? tokens : null; →         return tokens;
it("PPL-FORGOTBACK: Ana's undo of her align, heard by her second tab over a text that holds her align, the tab's own earlier align to 717 and the tab's undo of it, after the tab let its own two steps go, shows the heading where the text has it (169.5) until its Mate holds her undo, and 40 once it is known; never 717; breaks: the tab shows 717, a value nobody's page holds, until its Mate's next page comes", () => {
  const { tabAlign, herAlign, tabBack, herBack, shown } = alignsOf1510();
  expect([
    shown([], [herAlign, herBack], [], [], [tabAlign, tabBack]),
    shown([], [herAlign, herBack], [], [tabAlign, tabBack], [tabAlign, tabBack]),
  ]).toEqual(["left-169.5", "left-[40px]"]);
});

// witness: apps/web/src/components/zerops/designs/ownSteps.ts |           return [{ ...op, to: op.from, from: op.to, add: op.drop, drop: op.add }]; →           return [];
it("PPL-HELDUNDONOW: Her undo of a recolour her Mate holds shows at the press, laid over the text as the recolour's reverse; breaks: her undo of a held recolour waits for her Mate", () => {
  const P = `<title>Home</title>\n<body>\n  <div data-k="h4" class="bg-[#123123]">h4</div>\n</body>\n`;
  const page = { text: P, ids: idsOf(P, "c0") };
  const h4 = page.ids.get(0)!;
  const fill: OpStep = {
    seat: ANA,
    clock: 3,
    file: F,
    ops: [
      {
        op: "style",
        id: h4,
        prop: "background-color",
        to: "#b0fcbf",
        from: null,
        add: ["bg-[#b0fcbf]"],
        drop: ["bg-[#123123]"],
      },
    ],
  };
  const back: OpStep = {
    seat: ANA,
    clock: 4,
    file: F,
    ops: [{ op: "undo", of: { seat: ANA, clock: 3 } }],
  };
  const text = { ...fileNow(F, page, [fill]).file!, holds: holdsSaid([fill]) };
  const atHand = new Map([fill, back].map((one) => [stampKey(one), one] as const));
  const laid = overText(
    [back],
    [],
    (one) => holdsStep(text.holds, one.seat, one.clock),
    () => false,
    (stamp) => atHand.get(stampKey(stamp)),
    text,
    [fill],
  );
  const out = foldFile(F, text, stepsToFold(F, laid, atHand))!;
  expect(elementOf(out.text, out.ids, h4)?.html).toContain("bg-[#123123]");
});
