import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { startAskFixtures } from "~/design/startAsk.fixtures";
import { StartAsk } from "./StartAsk";
import { startAskRows } from "./startAsk.logic";

// witness: apps/web/src/components/ask/StartAsk.tsx | const open = standing.kind === "open"; → const open = true;
it("AK-SETTLED-QUIET: A start card says where its choices stand only while it asks; answered, it says its answer alone; breaks: a question answered hours ago tells that #42 has merged and reads as asking still", () => {
  const { ask, changes } = startAskFixtures["P-merged"];
  const words = (standing: { readonly kind: "open" } | { kind: "answered"; answer: string }) =>
    renderToStaticMarkup(
      createElement(StartAsk, {
        ask,
        askId: ask.id,
        mateName: "Wren",
        choices: startAskRows(ask, changes),
        standing,
        author: () => undefined,
        clock: (iso: string) => iso,
      }),
    );
  expect(words({ kind: "open" })).toContain("#42 has merged");
  const answered = words({ kind: "answered", answer: "main" });
  expect(answered).toContain("Start from the merged code");
  expect(answered).not.toContain("has merged");
});

// witness: apps/web/src/components/ask/StartAsk.tsx | : about.accept === "alone" → : false
it("AK-PLACE-SAYS: A placement card on an accepted Draft says that its merge waits for a person, that it merges once its build passes, or, once no Accept stands, only that it is open; breaks: a Draft nobody asked to merge reads as set to merge", () => {
  const words = (key: keyof typeof startAskFixtures) => {
    const { ask, changes } = startAskFixtures[key];
    return renderToStaticMarkup(
      createElement(StartAsk, {
        ask,
        askId: ask.id,
        mateName: "Wren",
        choices: startAskRows(ask, changes),
        standing: { kind: "open" },
        author: () => undefined,
        clock: (iso: string) => iso,
      }),
    );
  };
  const said = (key: keyof typeof startAskFixtures) => ({
    person: words(key).includes("Its merge waits for a person."),
    merges: words(key).includes("merges once its build passes."),
    open: words(key).includes("#42 is open."),
  });
  expect({
    alone: said("P-accept-alone"),
    merges: said("P-set-to-merge"),
    ended: said("P-accept-ended"),
  }).toEqual({
    alone: { person: true, merges: false, open: false },
    merges: { person: false, merges: true, open: false },
    ended: { person: false, merges: false, open: true },
  });
});
