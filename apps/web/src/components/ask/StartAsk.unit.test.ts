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

// witness: apps/web/src/components/ask/StartAsk.tsx | const accept = row.accept === "unsaid" && why !== "set-to-merge" ? undefined : row.accept; → const accept = why !== "set-to-merge" ? undefined : row.accept;
it("AK-PLACE-SAYS: A placement card on an accepted Draft says that its merge waits for a person, that it merges once its build passes, that it then goes live, or, once no Accept stands, only that it is open; before HQ is read it says the Accept alone, and every card says that adding work ends a standing Accept; breaks: a Draft nobody asked to merge reads as set to merge, or an Accept ends without a word", () => {
  const words = (key: keyof typeof startAskFixtures, read = true) => {
    const { ask, changes } = startAskFixtures[key];
    return renderToStaticMarkup(
      createElement(StartAsk, {
        ask,
        askId: ask.id,
        mateName: "Wren",
        choices: startAskRows(ask, read ? changes : undefined),
        standing: { kind: "open" },
        author: () => undefined,
        clock: (iso: string) => iso,
      }),
    );
  };
  const sentences = {
    person: "#42 is accepted. Its merge waits for a person.",
    merges: "#42 is accepted and merges once its build passes.",
    live: "#42 is accepted. Once its build passes, it merges and goes live.",
    open: "#42 is open.",
    ends: "Adding ends its Accept",
    again: "it merges only after your Accept",
    plain: "One Draft · you review",
  };
  const said = (key: keyof typeof startAskFixtures, read = true) => {
    const shown = words(key, read);
    return Object.entries(sentences).flatMap(([name, text]) =>
      shown.includes(text) ? [name] : [],
    );
  };
  expect({
    alone: said("P-accept-alone"),
    merges: said("P-set-to-merge"),
    live: said("P-accept-live"),
    ended: said("P-accept-ended"),
    unread: said("P-set-to-merge", false),
    sameFiles: said("P-same-files"),
    sameFilesAccepted: said("P-same-files-accepted"),
  }).toEqual({
    alone: ["person", "ends"],
    merges: ["merges", "again"],
    live: ["live", "again"],
    ended: ["open", "plain"],
    unread: ["ends"],
    sameFiles: ["plain"],
    sameFilesAccepted: ["again"],
  });
});
