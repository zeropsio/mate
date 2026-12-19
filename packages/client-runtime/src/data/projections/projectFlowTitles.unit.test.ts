import { expect, it } from "vite-plus/test";

import { withDetailTitles } from "./projectFlow.ts";

const offer = (subjects?: ReadonlyArray<string>) => ({
  suggestion: "v1.0.1",
  summary: {
    changeCount: 2,
    total: 2,
    atLeast: false,
    ...(subjects === undefined ? {} : { subjects, more: 0 }),
  },
});

// witness: packages/client-runtime/src/data/projections/projectFlow.ts |   return { ...offer, summary: { ...offer.summary, subjects: titles.subjects, more: titles.more } }; → return offer;
it("PJ-FLOWTITLES: The titles a release offer carries are navigation's own before wire 10 and the application's detail's from it, none while the detail is unread; breaks: the place page's Work lists no titles once HQ moves them off the first frame", () => {
  const titles = { subjects: ["Add a map", "Fix the footer"], more: 0 };
  expect([
    withDetailTitles(offer(), titles)?.summary.subjects,
    withDetailTitles(offer(["Old title"]), titles)?.summary.subjects,
    withDetailTitles(offer(), undefined)?.summary.subjects,
    withDetailTitles(null, titles),
  ]).toEqual([["Add a map", "Fix the footer"], ["Old title"], undefined, null]);
});
