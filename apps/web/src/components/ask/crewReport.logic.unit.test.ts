import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { crewReportEnd } from "./crewReport.logic.ts";

// witness: apps/web/src/components/ask/crewReport.logic.ts | heldCount: holding.length - open.length, → heldCount: holding.length,
it("AK15: The crew's end report says how its run ended first, then where each piece is now — added, still with the crewmate whose copy holds it, grouped under that crewmate in the order the report first names it, or open with nobody on it — each group counted, each piece named by its title up to the first colon and its whole title kept; breaks: a crewmate's pieces are split, credited to another or counted as open, or a stopped run reads as finished", () => {
  const stopped: CrewRunEndReceipt = {
    end: {
      kind: "not-finished",
      holding: [
        { task: "Foundations: controls, tokens and type", copy: "Tove" },
        { task: "Shop: product list and basket", copy: "Rin" },
        { task: "Review Foundations", copy: null },
        { task: "Tokens: colour and spacing", copy: "Tove" },
      ],
    },
    landed: ["Main navigation"],
  };
  expect(crewReportEnd(stopped, "Wren")).toEqual({
    tone: "stopped",
    verdict: "Stopped before it finished",
    landed: [
      {
        heading: "Landed",
        next: null,
        pieces: [{ name: "Main navigation", title: "Main navigation" }],
      },
    ],
    held: [
      {
        name: "Tove",
        pieces: [
          { name: "Foundations", title: "Foundations: controls, tokens and type" },
          { name: "Tokens", title: "Tokens: colour and spacing" },
        ],
      },
      { name: "Rin", pieces: [{ name: "Shop", title: "Shop: product list and basket" }] },
    ],
    heldCount: 3,
    heldWith: "crew",
    open: [{ name: "Review Foundations", title: "Review Foundations" }],
  });
});

// witness: apps/web/src/components/ask/crewReport.logic.ts | : crewLandedGroups(receipt.places); → : [{ heading: "Added", next: null, tasks: landed }];
it("AK36: A stopped run's report card says where each landing is, as its report to the Mate says it — in its Draft, only on a builder's copy the Draft does not hold it from yet, or in a dev service's tree on its branch — each place once, in the order first named; breaks: the card tells the person stopped work is in their code while it sits on a builder's copy", () => {
  const stopped: CrewRunEndReceipt = {
    end: { kind: "not-finished", holding: [] },
    landed: ["Sign-in form", "Footer links", "Search", "Cookie notice"],
    places: [
      { task: "Sign-in form", place: { kind: "draft", number: 3, branch: "first-page" } },
      { task: "Footer links", place: { kind: "copy", copy: "Sol", number: 3 } },
      { task: "Search", place: { kind: "tree", host: "appdev", branch: "main" } },
      { task: "Cookie notice", place: { kind: "copy", copy: "Sol", number: 3 } },
    ],
  };
  expect(
    crewReportEnd(stopped, "Wren").landed.map(({ heading, pieces }) => [
      pieces.map((piece) => piece.title),
      heading.includes("Draft #3 (branch first-page)"),
      heading.includes("Sol's copy"),
      heading.includes("appdev"),
    ]),
  ).toEqual([
    [["Sign-in form"], true, false, false],
    [["Footer links", "Cookie notice"], false, true, false],
    [["Search"], false, false, true],
  ]);
});

// witness: apps/web/src/components/ask/crewReport.logic.ts |     heldWith: crewGone ? "dropped" : "crew", →     heldWith: "crew",
it("AK-DROPPEDWITH: A stopped run's report says its crewmates' pieces are still with the crew while the crew stands, and dropped with it once the crew is gone; breaks: a removed crew's report still says its work is with the crew", () => {
  const stopped: CrewRunEndReceipt = {
    end: { kind: "not-finished", holding: [{ task: "Search", copy: "Bram" }] },
    landed: [],
  };
  expect([
    crewReportEnd(stopped, "Wren").heldWith,
    crewReportEnd(stopped, "Wren", true).heldWith,
  ]).toEqual(["crew", "dropped"]);
});

// witness: apps/web/src/components/ask/crewReport.logic.ts |     ({ task }) => !inCode.has(task), →     ({ task }) => task !== "" || !inCode.has(task),
it("AK-LATELAND: A stopped run's report names as held, and as dropped once its crew is gone, only pieces that never landed; a piece accepted after the stop that its report lists as landed is held by nobody; breaks: a removed crew's report says it dropped a piece that is already in the Mate's code", () => {
  const relanded: CrewRunEndReceipt = {
    run: "run-7",
    end: {
      kind: "not-finished",
      holding: [
        { task: "Footer: a 'See you soon' line", copy: "Bram" },
        { task: "Header: a wave by the title", copy: "Bram" },
      ],
    },
    landed: ["Footer: a 'See you soon' line"],
  };
  expect(crewReportEnd(relanded, "Opal", true)).toMatchObject({
    held: [{ name: "Bram", pieces: [{ name: "Header", title: "Header: a wave by the title" }] }],
    heldCount: 1,
    heldWith: "dropped",
  });
});
