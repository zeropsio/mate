import { expect, it } from "vite-plus/test";

import {
  appendTerminalContextsToPrompt,
  extractTrailingTerminalContexts,
} from "~/lib/terminalContext";

import { pointedPlace, pointingContext } from "./designPointing";

// witness: apps/web/src/components/zerops/designs/panel/designPointing.ts | `"${entry.label}" in ${entry.file}, ${linesWords(entry.lines)}:` → `"${entry.label}" in ${entry.file} ${linesWords(entry.lines)}:`
it("DP-CHIP: A design chip sent with a message shows as its chip and, pressed, finds the screen and lines it pointed at, and the agent reads the design's folder, the element's file, lines and source and the guide's address; breaks: the sent chip opens no element, or the agent is not told where the element stands", () => {
  const context = pointingContext(
    {
      design: "app/design/checkout",
      at: [
        {
          kind: "element",
          file: "home.html",
          title: "Home",
          label: "Hero",
          lines: [10, 18],
          source: '<section data-name="Hero">\n  <h1>Small lots</h1>',
        },
      ],
    },
    "http://127.0.0.1:3773/api/mate/design/guide",
  );
  const sent = appendTerminalContextsToPrompt("Make \uFFFC warmer", [context]);
  expect(sent).toBe(
    [
      "Make @checkout/home.html:10-18 warmer",
      "",
      "<design_context>",
      "- Hero in Home (@checkout/home.html:10-18):",
      "  Design: app/design/checkout",
      '  "Hero" in home.html, lines 10-18:',
      '    <section data-name="Hero">',
      "      <h1>Small lots</h1>",
      "  How to write a design, read once: http://127.0.0.1:3773/api/mate/design/guide",
      "</design_context>",
    ].join("\n"),
  );
  const [entry] = extractTrailingTerminalContexts(sent).contexts;
  expect(entry?.header).toBe("Hero in Home");
  expect(pointedPlace(entry!)).toEqual({
    design: "app/design/checkout",
    file: "home.html",
    lines: [10, 18],
  });
});
