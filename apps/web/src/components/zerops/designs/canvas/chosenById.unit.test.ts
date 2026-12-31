import { expect, it } from "vite-plus/test";

import type { DesignText } from "@t3tools/shared/design/model";

import { chosenIn } from "../designSession";

/** A page of the canvas: its text and its elements' ids in their order. */
const page = (...elements: ReadonlyArray<readonly [string, string]>): DesignText => ({
  file: "home.html",
  revision: "",
  text: `<title>Home</title>\n<body>\n${elements.map(([, html]) => `  ${html}\n`).join("")}</body>\n`,
  ids: elements.map(([id]) => id),
});
const ANNS = ["s:ann:3:0", "<p>ann first</p>"] as const;
const ANAS = ["s:ana:329:0", "<p>Text</p>"] as const;
const MIRAS = ["s:mira:330:0", "<p>Text</p>"] as const;
const BENS = ["s:ben:7:0", "<p>ben one</p>"] as const;

// witness: apps/web/src/components/zerops/designs/designSession.ts | if (applied.ids === undefined) return file.text === applied.text ? applied.selection : []; → return applied.selection;
it("CNV-MADEBYID: Mira's new text, made on the page as she saw it, is found on the page as it stands once Ana's new text, heard meanwhile, stands before it: by its id, never by the place it was made at; breaks: Mira's words go into the text after hers, Ben's", () => {
  const made = page(ANNS, MIRAS, BENS);
  const shown = page(ANNS, ANAS, MIRAS, BENS);
  expect(chosenIn(shown, { text: made.text, selection: ["n2"], ids: [MIRAS[0]] })).toEqual(["n3"]);
  // On the very text it was named in, its name serves.
  expect(chosenIn(made, { text: made.text, selection: ["n2"], ids: [MIRAS[0]] })).toEqual(["n2"]);
});
