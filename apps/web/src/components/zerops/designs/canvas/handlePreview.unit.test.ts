// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test";

import { cornerEdit } from "./handleEdits";

/**
 * An element's radius while a pull's edit is previewed, written as the frame writes a preview: the
 * four as one, and the corner pulled alone.
 */
const held = (edit: ReturnType<typeof cornerEdit>) => {
  const element = document.createElement("div");
  if (edit.kind !== "style") throw new Error("a corner's edit is a style");
  for (const [name, value] of Object.entries(edit.set))
    element.style.setProperty(name, value ?? "unset", "important");
  return [
    element.style.getPropertyValue("border-radius"),
    element.style.getPropertyValue("border-bottom-right-radius"),
  ];
};

// witness: apps/web/src/components/zerops/designs/canvas/handleEdits.ts |   return { kind: "style", nodes, set: Object.fromEntries([...cleared, all]) }; →   return { kind: "style", nodes, set: Object.fromEntries([all, ...cleared]) };
it("CNV-CORNER-HELD: While a corner's handle is held the page shows the radius pulled, all four corners alike, one alone, a theme's radius, full, and square at none; breaks: the box stays square while it is pulled and rounds only when it is let go, and the others see nothing until then", () => {
  expect(held(cornerEdit(["n1"], "nw", false, { kind: "length", px: 22 }))[0]).toBe("22px");
  expect(held(cornerEdit(["n1"], "se", true, { kind: "length", px: 12 }))[1]).toBe("12px");
  expect(
    held(cornerEdit(["n1"], "nw", false, { kind: "token", px: 8, name: "--radius-lg" }))[0],
  ).toBe("var(--radius-lg)");
  expect(held(cornerEdit(["n1"], "nw", false, { kind: "full", px: 40 }))[0]).toBe("9999px");
  expect(held(cornerEdit(["n1"], "nw", false, { kind: "length", px: 0 }))[0]).toBe("unset");
});
