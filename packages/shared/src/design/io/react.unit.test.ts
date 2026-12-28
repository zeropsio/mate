import { transformWithOxc } from "vite-plus";
import { expect, it } from "vite-plus/test";

import { toReact } from "./react.ts";

const BUTTON = `<template variant="solid | ghost" size="md | sm" label="Save">
  <button class="rounded-lg data-[variant=solid]:bg-brand data-[variant=ghost]:border" data-variant="{variant}" data-size="{size}"><slot name="icon"></slot><slot>{label}</slot></button>
</template>
`;
const PRICE = `<template amount="24"><span class="font-medium">€{amount}</span></template>`;

/** Names a module declares at its top more than once: a module that declares one twice is no module. */
const declaredTwice = (module: string) => {
  const names = [
    ...module.matchAll(/^export (?:default )?(?:function|const|let|class) ([A-Za-z_$][\w$]*)/gmu),
  ].map((found) => found[1]!);
  return names.filter((name, index) => names.indexOf(name) !== index);
};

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

// witness: packages/shared/src/design/io/react.ts |     alone !== null && written.has(alone) →     false
it("DIO-REACTALONE: A component copied alone as React is that component, the module's default, declared once; a screen named like one of its components takes another name, and the theme's CSS holds no Tailwind statement; breaks: a module that declares its component twice and calls itself", async () => {
  const card = `<template title="Ready"><article class="p-6 rounded-2xl"><h2>{title}</h2></article></template>`;
  const theme =
    '@import "tailwindcss";\n@theme {\n  --color-ink: #222;\n}\n@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));\n';
  const alone = toReact({
    name: "Handover card",
    markup: "<x-handover-card></x-handover-card>",
    parts: new Map([["parts/handover-card.html", card]]),
    theme,
  });
  await expect(transformWithOxc(alone, "card.tsx", { lang: "tsx" })).resolves.toBeDefined();
  expect(declaredTwice(alone)).toEqual([]);
  expect(alone).toContain("export default HandoverCard;");
  expect(alone).not.toContain("@custom-variant");
  const screen = toReact({
    name: "Handover card",
    markup: '<x-handover-card class="m-4"></x-handover-card>',
    parts: new Map([["parts/handover-card.html", card]]),
    theme: null,
  });
  expect(declaredTwice(screen)).toEqual([]);
  expect(screen).toContain("export default function HandoverCardScreen()");
  expect(declaredTwice(MODULE)).toEqual([]);
});

// witness: packages/shared/src/design/io/react.ts | return quote(text) === `"${text}"` ? quote(text) : `{${quote(text)}}`; → return quote(text);
it("DIO-REACTFACE: A class naming a face with a space, an underscore or a quote comes out as React that compiles and says the same class, on an element of the screen and on a component's root", async () => {
  const open = 'font-[family-name:"Open_Sans"] text-5xl';
  const dropped = 'font-[family-name:"KaTeX\\_Script"]';
  const module = toReact({
    name: "Headline",
    markup: `<body><h1 class='${open}'>Handover week</h1><x-note></x-note></body>`,
    parts: new Map([["parts/note.html", `<template><p class='${dropped}'>Read on</p></template>`]]),
    theme: null,
  });
  const compiles = await transformWithOxc(module, "headline.tsx", { lang: "tsx" }).then(
    () => true,
    () => false,
  );
  expect(compiles).toBe(true);
  const said = [...module.matchAll(/className=\{\[?("(?:[^"\\]|\\.)*")/gu)].map(
    (found) => JSON.parse(found[1]!) as string,
  );
  expect(said).toEqual(expect.arrayContaining([open, dropped]));
});

// witness: packages/shared/src/design/io/react.ts | const holds = isElement(node) ? (writing.conditions?.shownIf(node) ?? null) : null; → const holds = null;
it("DIO-REACTIF: A screen's conditions copied as React are decided in its own state: a field a condition reads is controlled by it, a named button sets it, a form has its own state of being filled in, a value another screen holds is a prop; a press's way and what shows only if follow them", async () => {
  const module = toReact({
    name: "Checkout",
    markup: `<body><form><input name="email" type="email" required value="mira@example.com"><input type="checkbox" name="gift-wrap"><button data-go="done.html" data-if="form" data-else-open="sign-in.html">Pay</button></form><button name="cart" value="fig">Add</button><a href="cart.html" data-if="cart" data-else="empty.html">Cart</a><p data-if="gift-wrap">We wrap it.</p><p data-if-not="saved">Not saved</p></body>`,
    parts: new Map(),
    theme: null,
  });
  await expect(transformWithOxc(module, "checkout.tsx", { lang: "tsx" })).resolves.toBeDefined();
  expect(module).toContain('import { useState } from "react";');
  expect(module).toContain('export default function Checkout({ saved = "" }: { saved?: string })');
  expect(module).toContain("const [formFilled, setFormFilled] = useState(true);");
  expect(module).toContain(
    "checked={giftWrap} onChange={(event) => setGiftWrap(event.target.checked)}",
  );
  expect(module).toContain('defaultValue="mira@example.com"');
  expect(module).toContain(
    'data-go={formFilled ? "done.html" : undefined} data-open={formFilled ? undefined : "sign-in.html"}',
  );
  expect(module).toContain('onClick={() => setCart("fig")}');
  expect(module).toContain('<a href={cart !== "" ? "cart.html" : "empty.html"}>Cart</a>');
  expect(module).toContain("{giftWrap && <p>We wrap it.</p>}");
  expect(module).toContain('{saved === "" && <p>Not saved</p>}');
  expect(module).not.toContain("data-if");
});

// witness: packages/shared/src/design/io/reactConditions.ts | return kind === "check" && fields.length > 1 ? "boxes" : kind; → return kind;
it("DIO-REACTBOXES: Check boxes of one name copied as React hold the values ticked, each box ticked by its own, and a condition on the name holds as in Play: on a value one of them sends, or on any ticked; breaks: ticking one box of a form ticks them all, and a line shown for another's value appears", async () => {
  const module = toReact({
    name: "Plans",
    markup: `<body><input type="checkbox" name="plan" value="free" checked><input type="checkbox" name="plan" value="pro"><p data-if="plan=PRO">Pro terms</p><p data-if="plan">Chosen</p></body>`,
    parts: new Map(),
    theme: null,
  });
  await expect(transformWithOxc(module, "plans.tsx", { lang: "tsx" })).resolves.toBeDefined();
  expect(module).toContain('const [plan, setPlan] = useState<string[]>(["free"]);');
  expect(module).toContain('checked={plan.includes("free")}');
  expect(module).toContain('checked={plan.includes("pro")}');
  expect(module).toContain('{plan.includes("pro") && <p>Pro terms</p>}');
  expect(module).toContain("{plan.length > 0 && <p>Chosen</p>}");
});

// witness: packages/shared/src/design/io/reactConditions.ts |     if (name.kind === "text" || name.kind === "prop") →     if (name.kind === "text")
it("DIO-REACTCASE: A condition on a value another screen holds copied as React reads it as Play does, in any case and past blanks; breaks: a line Play shows for a plan of Pro stays hidden in React when the plan comes as pro", async () => {
  const module = toReact({
    name: "Terms",
    markup: `<body><p data-if="plan=PRO">Pro terms</p></body>`,
    parts: new Map(),
    theme: null,
  });
  expect(module).toContain('{plan.trim().toLowerCase() === "pro" && <p>Pro terms</p>}');
});

// witness: packages/shared/src/design/io/react.ts |     if (parent !== null && blanksKeptIn(parent)) →     if (false)
it("DIO-REACTPRE: Words that keep their blanks (a pre, a class that says so) copied as React keep their blanks and line breaks; breaks: a code listing Play shows indented comes out of React on one line", async () => {
  const module = toReact({
    name: "Code",
    markup: `<body><pre>if (a) {\n    b();\n}</pre><p class="whitespace-pre-wrap">One   two</p></body>`,
    parts: new Map(),
    theme: null,
  });
  await expect(transformWithOxc(module, "code.tsx", { lang: "tsx" })).resolves.toBeDefined();
  expect(module).toContain('{"if (a) {\\n    b();\\n}"}');
  expect(module).toContain('{"One   two"}');
});
