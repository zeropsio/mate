import { expect, it } from "vite-plus/test";

import { composeScreen } from "../compose.ts";
import { codeFilesIn, inputAttribute, readCodeHead } from "./code.ts";

// witness: packages/shared/src/design/shaders/code.ts | range: range === null ? null : [Number(range[1]), Number(range[2])], → range: null,
it("SHD-CODEHEAD: A code file's @input lines give each input its kind, default, range, choices and label; a line it cannot read is left out", () => {
  const head = readCodeHead(
    "shaders/soft-glow.glsl",
    [
      "// @feel Calm",
      "// @input speed number 0.6 0..2 How fast",
      "// @input tint color var(--color-brand, #7c5cff) Light",
      "// @input shape choice ring|disc",
      "// @input 9bad number 1",
      "// @input glowSize number 4",
      "void main() {}",
    ].join("\n"),
  );
  expect(head).toEqual({
    name: "Soft glow",
    feel: "calm",
    inputs: [
      {
        name: "speed",
        kind: "number",
        fallback: "0.6",
        range: [0, 2],
        choices: [],
        label: "How fast",
      },
      {
        name: "tint",
        kind: "color",
        fallback: "var(--color-brand, #7c5cff)",
        range: null,
        choices: [],
        label: "Light",
      },
      {
        name: "shape",
        kind: "choice",
        fallback: "ring",
        range: null,
        choices: ["ring", "disc"],
        label: null,
      },
      { name: "glowSize", kind: "number", fallback: "4", range: null, choices: [], label: null },
    ],
  });
  expect(inputAttribute("glowSize")).toBe("data-glow-size");
});

const page = (body: string) =>
  composeScreen({
    text: `<title>A</title><body>${body}</body>`,
    design: {
      theme: null,
      parts: new Map(),
      code: new Map([
        ["shaders/glow.glsl", "// @input speed number 1\nvoid main() { fragColor = vec4(1.0); }"],
        ["scripts/unused.js", "return '';"],
      ]),
    },
    assetUrl: () => null,
    tailwind: { url: "/tailwind.js" },
    marked: false,
  });

// witness: packages/shared/src/design/shaders/code.ts | files.add((match[2] ?? "").trim()); → files.add("");
it("SHD-CODERIDES: A page carries the text and inputs of each shader or script it names, and its paint runtime; a page naming none carries neither", () => {
  const named = page(`<section data-shader="shaders/glow.glsl" data-speed="2">Hi</section>`);
  expect(codeFilesIn(named.live.body)).toEqual(["shaders/glow.glsl"]);
  expect(named.live.body).toContain(
    `<script type="text/x-mate-code" data-file="shaders/glow.glsl" data-inputs="[{&quot;name&quot;:&quot;speed&quot;,&quot;kind&quot;:&quot;number&quot;,&quot;fallback&quot;:&quot;1&quot;,&quot;choices&quot;:[]}]">// @input speed number 1`,
  );
  expect(named.live.body).not.toContain("unused.js");
  expect(named.document).toContain("__matePaint");
  const plain = page(`<section>Hi</section>`);
  expect([
    plain.live.body.includes("text/x-mate-code"),
    plain.document.includes("__matePaint"),
  ]).toEqual([false, false]);
});
