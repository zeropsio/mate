// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { heardWords } from "../frame/heardWords";

// witness: apps/web/src/components/zerops/designs/frame/heardWords.ts |       if (!own.has(element)) →       if (element)
it("CNV-HEARDTWO: Ana and Mira type in one line at once: when their letters are taken away, as Ben begins to write there, the line holds the page's own words; breaks: Ben's field opens with the first letter of Ana's word in it, and his save makes it a word of the page", () => {
  const line = document.createElement("p");
  line.innerHTML = "Our <b>menu</b>";
  const over = heardWords(
    (element, words) => {
      element.textContent = words;
    },
    () => undefined,
  );
  over.lay(line, "Our menu a");
  over.lay(line, "c Our menu");
  over.clear();
  expect(line.innerHTML).toBe("Our <b>menu</b>");
});

// witness: apps/web/src/components/zerops/designs/frame/heardWords.ts |       if (!own.has(element)) settled(element); →       if (!own.has(element)) own.set(element, Array.from(element.childNodes, (child) => child.cloneNode(true)));
it("CNV-HEARDSETTLED: Mira's word comes into Ana's line letter by letter while Ben is heard typing there, in whatever order: when Ana opens the line it holds the page's words, Mira's whole; breaks: Ana's field opens without Mira's word and her save deletes it for everybody", () => {
  const before = "Our menu a1541olive";
  const told = (word: string) => `Our menu ${word} a1541olive`;
  type Step = "walk" | "heard" | "heard again" | "heard ends";
  const chains: ReadonlyArray<ReadonlyArray<Step>> = [
    ["walk", "walk", "walk"],
    ["heard", "heard again", "heard ends"],
  ];
  const orders = (rest: ReadonlyArray<ReadonlyArray<Step>>): Array<Array<Step>> =>
    rest.every((chain) => chain.length === 0)
      ? [[]]
      : rest.flatMap((chain, at) =>
          chain.length === 0
            ? []
            : orders(rest.map((each, i) => (i === at ? each.slice(1) : each))).map((order) => [
                chain[0]!,
                ...order,
              ]),
        );
  /** Ana's field as it opens after the steps, Mira's `word` walking in, Ben heard typing `his`. */
  const opened = (order: ReadonlyArray<Step>, ends: boolean, word: string, his: string) => {
    const line = document.createElement("p");
    line.textContent = before;
    document.body.replaceChildren(line);
    const text = line.firstChild as Text;
    // The frame's walk: somebody's saved words typed into the page's own text, a third at a time.
    const middle = `${word} `;
    let shown = 0;
    const walking = () => shown < 3;
    const walkTo = (third: number) => {
      shown = third;
      if (text.isConnected)
        text.nodeValue = `Our menu ${middle.slice(0, Math.round((middle.length * third) / 3))}a1541olive`;
    };
    // Heard words are put into the page's own text where it stands, as the frame's `putWords` does.
    const over = heardWords(
      (element, words) => {
        const first = element.firstChild;
        if (first instanceof Text) first.nodeValue = words;
        else element.textContent = words;
      },
      () => {
        if (walking()) walkTo(3);
      },
    );
    walkTo(0);
    for (const step of order) {
      if (step === "walk") {
        if (walking()) walkTo(shown + 1);
      } else if (step === "heard ends") {
        if (ends) over.clear();
      } else {
        over.clear();
        over.lay(line, `${told(word)} ${his}`);
      }
    }
    // Ana opens the line: the walk stands whole, the heard words go, what is left is her field.
    if (walking()) walkTo(3);
    over.clear();
    return line.textContent;
  };
  const all = orders(chains);
  expect(all.length).toBe(20);
  // Opened after any of the steps: before Ben is heard, while Mira's word walks in, at the end;
  // his heard line taken away or never; his word like hers in the middle, or the same word.
  const words = [
    ["c1541berry", "b1541peach"],
    ["c1541berry", "c1541berry"],
  ] as const;
  const wrong = all.flatMap((order) =>
    order.flatMap((_, at) =>
      [true, false].flatMap((ends) =>
        words.flatMap(([word, his]) =>
          opened(order.slice(0, at + 1), ends, word, his) === told(word)
            ? []
            : [`${order.slice(0, at + 1).join(", ")}${ends ? "" : " (never ends)"} ${his}`],
        ),
      ),
    ),
  );
  expect(wrong).toEqual([]);
});
