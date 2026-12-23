import { transformWithOxc } from "vite-plus";
import { expect, it } from "vite-plus/test";

import { toReact } from "./react.ts";

const BUTTON = `<template variant="solid | ghost" size="md | sm" label="Save">
  <button class="rounded-lg data-[variant=solid]:bg-brand data-[variant=ghost]:border" data-variant="{variant}" data-size="{size}"><slot name="icon"></slot><slot>{label}</slot></button>
</template>
`;
const PRICE = `<template amount="24"><span class="font-medium">€{amount}</span></template>`;

const MODULE = toReact({
  name: "Home",
  markup: `<body class="p-8"><h1 class="text-5xl" style="letter-spacing: -0.02em">Plants {that} settle</h1><x-button variant="ghost" class="mt-4"><svg slot="icon" viewBox="0 0 10 10" stroke-width="2"><path d="M0 0h10"/></svg>Buy</x-button><x-price amount="64"></x-price><label for="mail">Mail</label><input id="mail" disabled onclick="steal()"></body>`,
  parts: new Map([
    ["parts/button.html", BUTTON],
    ["parts/price.html", PRICE],
  ]),
  theme:
    '@import "tailwindcss";\n@theme {\n  --color-brand: #2f6f4f;\n}\n[data-theme="dark"] {\n  --color-brand: #7cc79b;\n}\n',
});

// witness: packages/shared/src/design/io/react.ts | const jsxText = (text: string) => text.replace(/[{}<>]/gu, (character) => `{${quote(character)}}`); → const jsxText = (text: string) => text;
it("DIO-REACT: A screen copied as React is one module that compiles: its markup as JSX with its Tailwind classes, its words kept as words, no handler, and React's names for HTML's and SVG's attributes", async () => {
  await expect(transformWithOxc(MODULE, "home.tsx", { lang: "tsx" })).resolves.toBeDefined();
  expect(MODULE).toContain(
    '<h1 className="text-5xl" style={{ letterSpacing: "-0.02em" }}>Plants {"{"}that{"}"} settle</h1>',
  );
  expect(MODULE).toContain('<label htmlFor="mail">Mail</label>');
  expect(MODULE).toContain('<input id="mail" disabled />');
  expect(MODULE).toContain('strokeWidth="2"');
  expect(MODULE).not.toContain("steal");
  expect(MODULE).toContain("export default function Home()");
});

// witness: packages/shared/src/design/io/react.ts | if (slot && name !== tag) named.push([propName(slot), write(child, "", writing).trim()]); → if (false) named.push([propName(slot), write(child, "", writing).trim()]);
it("DIO-REACTPARTS: Each component a screen names becomes a component once, its props typed by their choices with their defaults, its slots children and props, an instance's classes on its root and a value naming a prop an expression; the theme comes as CSS variables", () => {
  expect(MODULE.match(/export function Button\(/gu)).toHaveLength(1);
  expect(MODULE).toContain(
    'export function Button({ variant = "solid", size = "md", label = "Save", icon, children, className }: { variant?: "solid" | "ghost"; size?: "md" | "sm"; label?: string; icon?: React.ReactNode; children?: React.ReactNode; className?: string })',
  );
  expect(MODULE).toContain(
    '<button className={["rounded-lg data-[variant=solid]:bg-brand data-[variant=ghost]:border", className].filter(Boolean).join(" ")} data-variant={variant} data-size={size}>\n      {icon}\n      {children ?? <>{label}</>}\n    </button>',
  );
  expect(MODULE).toContain(
    '<span className={["font-medium", className].filter(Boolean).join(" ")}>{`€${amount}`}</span>',
  );
  expect(MODULE).toContain(
    '<Button variant="ghost" className="mt-4" icon={<svg viewBox="0 0 10 10" strokeWidth="2">',
  );
  expect(MODULE).toContain('<Price amount="64" />');
  expect(MODULE).toContain(
    'export const themeCss = ":root {\\n  --color-brand: #2f6f4f;\\n}\\n[data-theme=\\"dark\\"] {\\n  --color-brand: #7cc79b;\\n}";',
  );
});
