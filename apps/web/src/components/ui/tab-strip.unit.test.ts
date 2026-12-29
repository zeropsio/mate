import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { Tab, TabLabel, TabPress } from "./tab-strip";
import { stripRooms, tabsAlone, tabsFit } from "./tabStrip.logic";

// witness: apps/web/src/components/ui/tab-strip.tsx | "aria-pressed": active, → "aria-pressed": false,
it("UI-OPENTAB: A tab's press tells a screen reader it is pressed while its tab is the open one, and not pressed otherwise; breaks: a screen reader user cannot hear which terminal or page is open", () => {
  const tab = (active: boolean, label: string) =>
    createElement(
      Tab,
      { active, tabId: label },
      createElement(TabPress, null, createElement(TabLabel, null, label)),
    );
  const markup = renderToStaticMarkup(
    createElement(Fragment, null, tab(true, "Terminal 1"), tab(false, "Terminal 2")),
  );
  const presses = [...markup.matchAll(/<button[^>]*aria-pressed="(true|false)"[^>]*>/g)].map(
    (match) => match[1],
  );
  expect(presses).toEqual(["true", "false"]);
});

// witness: apps/web/src/components/ui/tabStrip.logic.ts | fades: fade(drawn.viewport.scrollPaddingLeft) + fade(drawn.viewport.scrollPaddingRight), → fades: 48,
it("UI-TABFADE: The open tab stands alone once its name and the strip's faded edges outgrow the room, at every interface size; breaks: at a large interface size the fade covers the open tab's name", () => {
  const alone = (rem: number, room: number) => {
    const edge = `${String(rem * 1.5)}px`;
    const { fades } = stripRooms({
      rem,
      viewport: { scrollPaddingLeft: edge, scrollPaddingRight: edge },
    });
    return tabsAlone({ folds: true, open: 100, room, fades });
  };
  expect([alone(16, 154), alone(20, 154), alone(12, 142)]).toEqual([false, true, false]);
});

// witness: apps/web/src/components/ui/tabStrip.logic.ts | if (others.length === 0 || cut(input.least) > room + 1) return { fold: true, most: null }; → if (others.length === 0) return { fold: true, most: null };
it("UI-TABSCUT: Seven designs open in the side panel's bar: where their names do not all fit, the six beside the open one give up room evenly, the longest cut first, down to a smallest width that still says something, the open one whole; only where even that does not fit do they fold to their icons; breaks: at 900 px all six names go at once and six identical pen icons stand in a half-empty bar", () => {
  // The open tab 150 px with its whole name, the six others 180, 160, 140, 120, 110 and 100.
  const fit = (room: number) =>
    tabsFit({ widths: [150, 180, 160, 140, 120, 110, 100], open: 0, room, least: 80 });
  expect([fit(1000), fit(900), fit(700), fit(420)]).toEqual([
    { fold: false, most: null },
    { fold: false, most: 140 },
    { fold: false, most: 91 },
    { fold: true, most: null },
  ]);
});
