import { expect, it } from "vite-plus/test";

import { svgIn } from "./svgIn.ts";

/** An Illustrator export, as its clipboard and its files carry it. */
const ILLUSTRATOR = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg id="Layer_1" data-name="Layer 1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 60" onload="alert(1)">
  <defs><style>.cls-1{fill:url(#a);}.cls-2{fill:#fff;stroke:#000}</style>
  <linearGradient id="a"><stop offset="0" stop-color="#f00"/></linearGradient></defs>
  <title>Logo</title>
  <script>alert(1)</script>
  <g><rect class="cls-1 size-4" width="120" height="60" style="opacity:.5"/><a xlink:href="javascript:alert(1)"><circle class="cls-2" cx="30" cy="30" r="10" onclick="x()"/></a>
  <use xlink:href="#a"/><use href="https://elsewhere.example/x.svg#y"/><image href="https://elsewhere.example/p.png"/>
  <text x="10" y="50">Hi <tspan font-weight="700">there</tspan></text></g>
  <foreignObject><div>x</div></foreignObject>
  <sodipodi:namedview pagecolor="#fff"/>
</svg>`;

// witness: packages/shared/src/design/io/svgIn.ts | if (name.startsWith("on")) continue; → if (name.startsWith("onx")) continue;
it("DIO-SVGSAFE: A drawing brought in keeps its shapes, groups and words but nothing that acts or reaches out: no script, handler, embedded page, outside link or outside picture; a link's drawing stays without the link", () => {
  const drawn = svgIn(ILLUSTRATOR, { idPrefix: "p1-" })!.markup;
  expect(drawn).not.toMatch(/script|onload|onclick|javascript|foreignObject|elsewhere|sodipodi/u);
  expect(drawn).toContain('<circle cx="30" cy="30" r="10" style="fill: #fff; stroke: #000" />');
  expect(drawn).toContain('<text x="10" y="50">Hi <tspan font-weight="700">there</tspan></text>');
  expect(drawn.match(/<use /gu)).toHaveLength(1);
});

// witness: packages/shared/src/design/io/svgIn.ts | if (id) ids.set(id, `${prefix}${id}`); → if (id) ids.set(id, id);
it("DIO-SVGIDS: Every id of a drawing brought in takes the screen's own prefix and every reference to it follows, so two drawings on one screen never take each other's gradients", () => {
  const drawn = svgIn(ILLUSTRATOR, { idPrefix: "p1-" })!.markup;
  expect(drawn).toContain('<svg id="p1-Layer_1"');
  expect(drawn).toContain('<linearGradient id="p1-a">');
  expect(drawn).toContain('style="fill: url(#p1-a); opacity: .5"');
  expect(drawn).toContain('<use href="#p1-a" />');
});

// witness: packages/shared/src/design/io/svgIn.ts | .filter((token) => token !== "" && !ruleClasses.has(token)); → .filter((token) => token !== "");
it("DIO-SVGSTYLE: A drawing's style rules move onto the elements they name, its own inline style winning, and their class names go with them while other classes stay; no style element is left to reach the page", () => {
  const drawn = svgIn(ILLUSTRATOR, { idPrefix: "p1-" })!.markup;
  expect(drawn).not.toContain("<style");
  expect(drawn).toContain(
    '<rect class="size-4" width="120" height="60" style="fill: url(#p1-a); opacity: .5" />',
  );
  expect(drawn).not.toContain("cls-");
});

// witness: packages/shared/src/design/io/svgIn.ts | ? options.maxWidth / size.width → ? 1
it("DIO-SVGSIZE: A drawing brought in stands at the size it names, or its viewBox's, scaled down to the room it is given with its proportions kept, and its title names its layer", () => {
  const wide = svgIn(ILLUSTRATOR, { idPrefix: "p1-", maxWidth: 60 })!;
  expect([wide.width, wide.height]).toEqual([60, 30]);
  const root = /^<svg [^>]*>/u.exec(wide.markup)![0];
  for (const attribute of ['viewBox="0 0 120 60"', 'width="60"', 'height="30"', 'data-name="Logo"'])
    expect(root).toContain(attribute);
  const printed = svgIn('<svg width="10mm" height="5mm"><path d="M0 0h10"/></svg>', {
    idPrefix: "q-",
    name: "arrow",
  })!;
  expect(printed.markup).toBe(
    '<svg width="37.8" height="18.9" viewBox="0 0 37.8 18.9" data-name="arrow">\n  <path d="M0 0h10" />\n</svg>',
  );
  expect(svgIn("<p>no drawing</p>", { idPrefix: "x-" })).toBeNull();
});
