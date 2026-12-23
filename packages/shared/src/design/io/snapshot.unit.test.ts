import { expect, it } from "vite-plus/test";

import { snapshotToHtml, type SnapshotNode } from "./snapshot.ts";

const element = (
  tag: string,
  styles: Record<string, string>,
  children: SnapshotNode[] = [],
  attributes: Record<string, string> = {},
): SnapshotNode => ({ tag, styles, attributes, children });

/** A hero as a browser snapshots it: wrappers that draw nothing, a flex row, words, a picture. */
const HERO = element("div", {}, [
  element("div", {}, [
    element(
      "section",
      {
        display: "flex",
        "flex-direction": "column",
        "row-gap": "16px",
        "column-gap": "16px",
        "padding-top": "48px",
        "padding-right": "48px",
        "padding-bottom": "48px",
        "padding-left": "48px",
        "background-color": "rgb(250, 248, 243)",
      },
      [
        element(
          "h1",
          {
            "font-size": "48px",
            "font-weight": "700",
            "transition-duration": "0.2s",
            cursor: "pointer",
          },
          [{ text: "Plants that\n   settle in" }],
        ),
        element("p", { color: "rgb(102, 112, 106)" }, [
          { text: "Grown " },
          element("strong", { "font-weight": "700" }, [{ text: "slowly" }]),
          { text: " in clay." },
        ]),
        element("div", {}, [element("div", { display: "none" }, [{ text: "Cookie bar" }])]),
        element("img", { width: "320px", height: "200px", "object-fit": "cover" }, [], {
          src: "https://shop.example/hero.jpg",
          alt: "A fig",
        }),
        element(
          "a",
          { "background-image": 'url("https://shop.example/hero.jpg")' },
          [{ text: "Shop" }],
          { href: "https://shop.example/shop" },
        ),
      ],
    ),
  ]),
]);

// witness: packages/shared/src/design/io/snapshot.ts | const only = kids.length === 1 ? kids[0]! : null; → const only = kids.length === 0 ? kids[0]! : null;
it("DIO-SNAPWORDS: A page's snapshot is written in the file's Tailwind words with its real words and flex, the wrappers that draw nothing left out, motion and the pointer's own properties dropped, and what the page hides not brought", () => {
  const { html } = snapshotToHtml(HERO);
  expect(html).toBe(
    [
      '<section class="flex flex-col bg-[rgb(250,_248,_243)] p-[48px] gap-[16px]" data-brought>',
      '  <h1 class="text-[48px] font-[700]">Plants that settle in</h1>',
      '  <p class="text-[rgb(102,_112,_106)]">Grown <strong class="font-[700]">slowly</strong> in clay.</p>',
      '  <img class="w-[320px] h-[200px] object-cover" src="page-picture:0" alt="A fig" />',
      '  <a class="bg-[url(page-picture:0)]" href="https://shop.example/shop">Shop</a>',
      "</section>",
    ].join("\n"),
  );
});

// witness: packages/shared/src/design/io/snapshot.ts | if (index === -1) index = pictures.push(url) - 1; → index = pictures.push(url) - 1;
it("DIO-SNAPPICTURES: Each picture of a snapshot is named once by its place in the list the design copies, however often the page shows it", () => {
  expect(snapshotToHtml(HERO).pictures).toEqual(["https://shop.example/hero.jpg"]);
});
