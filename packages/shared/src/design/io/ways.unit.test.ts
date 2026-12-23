import { expect, it } from "vite-plus/test";

import { inWayOrder } from "./ways.ts";

// witness: packages/shared/src/design/io/ways.ts | for (const next of ways.get(file) ?? []) → for (const next of (ways.get(file) ?? []).toSorted())
it("DIO-WAYORDER: Pages that came together stand in the order they lead to each other, a shared header's links among them, from the start page or the one no other leads to; what nothing leads to comes after; breaks: an order's last page stands before the order itself", () => {
  const order = (pages: Readonly<Record<string, string>>) =>
    inWayOrder(
      Object.keys(pages).filter((file) => !file.startsWith("parts/")),
      (file) => pages[file] ?? null,
    );
  // A walk with a way back at every step.
  expect(
    order({
      "choose.html": `<button data-go="your-order.html">Go on</button>`,
      "done.html": `<a href="choose.html">Again</a>`,
      "your-order.html": `<a href="choose.html">Back</a><a href="done.html">Confirm</a>`,
    }),
  ).toEqual(["choose.html", "your-order.html", "done.html"]);
  // Every page has the same header: its links are the order, the start page first.
  expect(
    order({
      "about.html": `<x-nav></x-nav>`,
      "draft.html": `<p>Nothing leads here</p>`,
      "home.html": `<x-nav></x-nav><a href="about.html">About</a>`,
      "prices.html": `<x-nav></x-nav>`,
      "parts/nav.html": `<a href="home.html">Home</a><a href="prices.html">Prices</a><a href="about.html">About</a>`,
    }),
  ).toEqual(["home.html", "prices.html", "about.html", "draft.html"]);
  // Pages that lead nowhere keep the order they were given in.
  expect(order({ "b.html": "", "a.html": "", "index.html": "" })).toEqual([
    "index.html",
    "b.html",
    "a.html",
  ]);
});
