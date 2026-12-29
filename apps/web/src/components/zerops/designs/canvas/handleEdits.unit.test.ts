import { applyEdit } from "@t3tools/shared/design/edit";
import { readScreen } from "@t3tools/shared/design/tree";
import { expect, it } from "vite-plus/test";

import { cornerEdit, themeRadii, turnEdit } from "./handleEdits";

const THEME = "@theme {\n  --radius-md: 6px;\n  --radius-lg: 0.5rem;\n}\n";
const PAGE =
  '<title>Home</title>\n<body>\n  <div class="w-40 h-20 bg-white rounded-sm">Card</div>\n</body>\n';
const card = () => [...readScreen(PAGE).nodes.values()].find((node) => node.tag === "div")!.id;
const classesAfter = (edit: ReturnType<typeof cornerEdit>) => {
  const after = applyEdit(PAGE, edit, THEME)!.text;
  return [...readScreen(after).nodes.values()]
    .find((node) => node.tag === "div")!
    .attributes.get("class");
};

// witness: apps/web/src/components/zerops/designs/canvas/handleEdits.ts |       ? `var(${radius.name})` →       ? `${String(radius.px)}px`
it("CNV-HANDLE-WRITES: A corner's pull is written as the page's own classes, the theme's radius by its name, one corner alone as that corner's class, full as round, none as no class; a turn as the element's rotate class; breaks: Ana pulls a card to the theme's large radius and the page holds 8 pixels written out, which the theme no longer moves", () => {
  expect(themeRadii(THEME)).toEqual([
    { name: "--radius-md", px: 6 },
    { name: "--radius-lg", px: 8 },
  ]);
  expect(
    classesAfter(cornerEdit([card()], "nw", false, { kind: "token", px: 8, name: "--radius-lg" })),
  ).toBe("w-40 h-20 bg-white rounded-lg");
  expect(classesAfter(cornerEdit([card()], "se", true, { kind: "length", px: 12 }))).toBe(
    "w-40 h-20 bg-white rounded-sm rounded-br-[12px]",
  );
  expect(classesAfter(cornerEdit([card()], "nw", false, { kind: "full", px: 40 }))).toBe(
    "w-40 h-20 bg-white rounded-full",
  );
  expect(classesAfter(cornerEdit([card()], "nw", false, { kind: "length", px: 0 }))).toBe(
    "w-40 h-20 bg-white",
  );
  expect(classesAfter(turnEdit([card()], 15))).toBe("w-40 h-20 bg-white rounded-sm rotate-15");
});
