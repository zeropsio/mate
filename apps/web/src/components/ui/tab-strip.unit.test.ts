import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";

import { Tab, TabLabel, TabPress } from "./tab-strip";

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
