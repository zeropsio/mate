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
