import { expect, it } from "vite-plus/test";

import { heardLine, lineNow, type Typist } from "./heardLine";

// witness: apps/web/src/components/zerops/designs/people/heardLine.ts | laid === null || laid === line ? typed : textOf(layWords([laid], [typed], [line]).runs) → typed
it("PPL-HEARD-TOGETHER: Ana types at the end of a line and Ben at its start, both at once: the line shown holds both their letters, the same line at every message, whoever spoke last; breaks: the line flickers between Ana's letters and Ben's, each covering the other's", () => {
  const page = "Fresh bread daily";
  const ana = { laid: page, typed: "Fresh bread daily a34" };
  const ben = { laid: page, typed: "c34 Fresh bread daily" };
  expect(heardLine(page, [ana, ben])).toBe("c34 Fresh bread daily a34");
  // Ana goes on typing; Ben's letters stay.
  expect(heardLine(page, [{ ...ana, typed: "Fresh bread daily a345" }, ben])).toBe(
    "c34 Fresh bread daily a345",
  );
  // Ana's words saved meanwhile, Ben still typing: hers stand once.
  expect(heardLine("Fresh bread daily a34", [ana, ben])).toBe("c34 Fresh bread daily a34");
  // Nobody typing: the page's own words.
  expect(heardLine(page, [])).toBe(page);
});

// witness: apps/web/src/components/zerops/designs/people/heardLine.ts | (one) => !held(page, one) && !typing.some((each) => each.who === one.who) → (one) => !typing.some((each) => each.who === one.who)
it("PPL-HEARD-REST: Once a person has left the line and the page told holds their words, nothing heard of them stands: a screen at rest shows the page its Mate told, in whatever order the last letters, the leaving and the page come, three typing at the end of one line at once; breaks: another's word stands twice and one's own is gone until the line changes again", () => {
  const base = "Our menu c1240berry";
  const word = { ana: "a2240olive", ben: "b2240peach", mira: "c2240berry" } as const;
  const typed = (who: keyof typeof word): Typist => ({
    who,
    laid: base,
    typed: `${base} ${word[who]}`,
  });
  const told = `${base} c2240berry a2240olive b2240peach`;
  type Event =
    | { readonly last: keyof typeof word }
    | { readonly left: keyof typeof word }
    | { readonly page: string };
  /** The line at rest after the events, as the canvas lays it (null: the page as told). */
  const atRest = (events: ReadonlyArray<Event>) => {
    let page = base;
    const typing = new Map<string, Typist>();
    let left: ReadonlyArray<Typist> = [];
    let words: string | null = null;
    for (const event of events) {
      if ("page" in event) page = event.page;
      else if ("last" in event) typing.set(event.last, typed(event.last));
      else {
        const was = typing.get(event.left);
        typing.delete(event.left);
        if (was) left = left.concat([was]);
      }
      const now = lineNow(page, [...typing.values()], left);
      left = now.left;
      words = now.words;
    }
    return words;
  };
  // As recorded at Ana's screen: her own word saved first, Ben and Mira heard, then the saves.
  expect(
    atRest([
      { page: `${base} a2240olive` },
      { last: "ben" },
      { left: "ben" },
      { last: "mira" },
      { left: "mira" },
      { page: `${base} a2240olive b2240peach` },
      { page: told },
    ]),
  ).toBeNull();
  // Juno watches all three: every order of their last letters, their leaving and the page told.
  const chains: ReadonlyArray<ReadonlyArray<Event>> = [
    [{ last: "ana" }, { left: "ana" }],
    [{ last: "ben" }, { left: "ben" }],
    [{ last: "mira" }, { left: "mira" }],
    [{ page: told }],
  ];
  const orders = (rest: ReadonlyArray<ReadonlyArray<Event>>): Array<Array<Event>> =>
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
  const all = orders(chains);
  expect(all.length).toBe(630);
  expect(all.filter((order) => atRest(order) !== null).slice(0, 1)).toEqual([]);
});
