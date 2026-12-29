import { expect, it } from "vite-plus/test";

import { composeScreen, rulesBelowClasses } from "./compose.ts";
import { detachInstance, partTextOf } from "./parts.ts";

const parts = new Map([
  [
    "parts/button.html",
    `<template variant="solid | ghost" label="Save">\n  <button class="rounded" data-variant="{variant}"><slot name="icon"></slot><slot>{label}</slot></button>\n</template>`,
  ],
  [
    "parts/card.html",
    `<template title="Card"><section><h2>{title}</h2><slot></slot><x-button></x-button></section></template>`,
  ],
  ["parts/loop.html", `<template><div><x-loop></x-loop></div></template>`],
]);

const compose = (text: string, theme: string | null = null, paper = false) =>
  composeScreen({
    text,
    paper,
    design: { theme, parts, code: new Map() },
    assetUrl: (file) => `/files/${file}`,
    tailwind: { url: "/tailwind.js" },
    marked: true,
  });

// witness: packages/shared/src/design/compose.ts | const own = slottedIn.get(child) ?? context; → const own = context;
it("DSG-PARTS: An instance draws its part with its props and slots, its own class on the root, every drawn element answering for the instance and naming its own node in the part; a part using itself stops there", () => {
  const out = compose(
    `<body>\n<x-button variant="ghost" class="mt-4"><b slot="icon">*</b>Go</x-button>\n<x-card title="A &amp; B"><p>In</p></x-card>\n<x-loop></x-loop>\n<x-none></x-none>\n</body>`,
  );
  expect(out.live.body.replace(/\s+/g, " ").trim()).toBe(
    [
      '<button class="rounded mt-4" data-variant="ghost" data-part-node="n1" data-node="n1"><b slot="icon" data-node="n2">*</b>Go</button>',
      '<section data-part-node="n1" data-node="n3"><h2 data-part-node="n2" data-node="n3">A &amp; B</h2><p data-node="n4">In</p> <button class="rounded" data-variant="solid" data-part-node="n4" data-node="n3"><span data-empty-place="icon" hidden="" data-node="n3"></span>Save</button> </section>',
      '<div data-part-node="n1" data-node="n5"><x-loop data-part-node="n2" data-part-cycle="loop" data-node="n5"></x-loop></div>',
      '<x-none data-node="n6"></x-none>',
    ].join(" "),
  );
  expect([[...out.drawnBy], out.missingParts]).toEqual([
    [
      ["n1", "button"],
      ["n3", "card"],
      ["n5", "loop"],
    ],
    ["none"],
  ]);
});

// witness: packages/shared/src/design/compose.ts |       if (inOuter !== undefined) { →       if (inOuter === undefined) {
it("DSG-PARTS-INSIDE: A component used inside a component is one element of the outer one's file, and what it draws answers by that element's node there; breaks: a press on the button inside a hero in use names the box around the button, so the button's words take no cursor and a use cannot change them", () => {
  const out = compose(`<body>\n<x-card title="A"><p>In</p></x-card>\n</body>`);
  const button = /<button[^>]*>/u.exec(out.live.body)?.[0] ?? "";
  // The card's file: section n1, h2 n2, its place n3, its button n4.
  expect(button).toContain('data-part-node="n4"');
  expect(button).toContain('data-node="n1"');
});

// witness: packages/shared/src/design/compose.ts | if (own === undefined || named.has(id)) return; → if (own === undefined) return;
it("DSG-ID-ONCE: An id names one element of the drawn page: a component's stands on the outermost element it draws, what is slotted into it keeps its own; breaks: a header in use is paired with the last button inside it, so after any change of the page it stands as a button", () => {
  const text = `<body>\n<x-card title="A"><p>In</p></x-card>\n<p>Under</p>\n</body>`;
  const out = composeScreen({
    text,
    design: { theme: null, parts, code: new Map() },
    assetUrl: (file) => `/files/${file}`,
    tailwind: { url: "/tailwind.js" },
    marked: true,
    ids: new Map([
      ["n1", "s:juno:5:0"],
      ["n2", "s:juno:5:1"],
      ["n3", "s:juno:5:2"],
    ]),
  });
  expect(
    [...out.live.body.matchAll(/<(\w+)[^>]* data-node-id="([^"]+)"/gu)].map(([, tag, id]) => [
      tag,
      id,
    ]),
  ).toEqual([
    ["section", "s:juno:5:0"],
    ["p", "s:juno:5:1"],
    ["p", "s:juno:5:2"],
  ]);
});

// witness: packages/shared/src/design/compose.ts | if (TAILWIND_IMPORT.test(statement)) return statement; → return statement;
it("DSG-PAGE: The page loads Tailwind with the theme, never naming Tailwind as a file a browser would fetch, puts web font imports before it, and resolves the design's own files through their addresses", () => {
  const out = compose(
    `<link rel="stylesheet" href="extra.css">\n<img src="assets/a.png" srcset="assets/a.png 1x, ./assets/b.png 2x">\n<div style="background: url('assets/bg.jpg')"></div>\n<a href="assets/a.png">x</a>\n<img src="https://example.test/x.png">`,
    `@import url("https://fonts.example.test/inter.css");\n@theme { --color-brand: #f00; }`,
  );
  const head = out.document.slice(out.document.indexOf("<head>"), out.document.indexOf("</head>"));
  expect(head.split("\n").filter((line) => /<(script|style|link)|@import/.test(line))).toEqual([
    '<script src="/tailwind.js"></script>',
    '<style data-mate-imports>@import url("https://fonts.example.test/inter.css");</style>',
    '<style type="text/tailwindcss">@theme static { --color-brand: #f00; }',
    '<link rel="stylesheet" href="/files/extra.css">',
  ]);
  expect(out.document).not.toContain('@import "tailwindcss"');
  expect(out.live.body.trim().split("\n")).toEqual([
    '<img src="/files/assets/a.png" srcset="/files/assets/a.png 1x, /files/assets/b.png 2x" data-node="n1">',
    '<div style="background: url(\'/files/assets/bg.jpg\')" data-node="n2"></div>',
    '<a href="assets/a.png" data-node="n3">x</a>',
    '<img src="https://example.test/x.png" data-node="n4">',
  ]);
});

// witness: packages/shared/src/design/compose.ts | "@theme static$1 {" → "@theme$1 {"
it("DSG-THEMEWHOLE: Every colour of the theme is written out in the page, also one no class uses, so a shape whose own style names it is painted in it; breaks: mountains drawn with the theme's colours stand pitch black", () => {
  const out = compose(
    '<svg><path style="fill:var(--color-ridge)" d="M0 0h9v9z"/></svg>',
    "@theme { --color-ridge: #4a6; }\n@theme inline { --color-sea: var(--sea); }",
  );
  expect(out.document.match(/@theme[^{]*\{[^}]*\}/g)).toEqual([
    "@theme static { --color-ridge: #4a6; }",
    "@theme static inline { --color-sea: var(--sea); }",
  ]);
});

// witness: packages/shared/src/design/compose.ts | `<script>${input.tailwind.script.replace(/<\/script/gi, "<\\/script")}</script>` → `<script>${input.tailwind.script}</script>`
it("DSG-PAGE-OWNTAILWIND: A page given Tailwind's script carries it in its own head, before its styles, and names no file to fetch for it, so it needs no request to be styled; breaks: a frame downloads Tailwind for itself, one download fails and that page stands without its styles through every later write until a reload (Booking, 130)", () => {
  const out = composeScreen({
    text: '<body><p class="p-4">Hi</p></body>',
    design: { theme: null, parts, code: new Map() },
    assetUrl: () => null,
    tailwind: { script: 'globalThis.built = "</script>";' },
    marked: false,
  });
  const head = out.document.slice(out.document.indexOf("<head>"), out.document.indexOf("</head>"));
  expect(
    head
      .split("\n")
      .filter((line) => /<(script|style)/.test(line))
      .map((line) => line.slice(0, line.indexOf(">") + 1)),
  ).toEqual(["<script>", '<style type="text/tailwindcss">']);
  expect(head).toContain('<script>globalThis.built = "<\\/script>";</script>');
  expect(out.document).not.toMatch(/<script src=/u);
});

// witness: packages/shared/src/design/parts.ts | ?.filter((value) => value !== first) → ?.filter(() => true)
it("DSG-CARD: A component's file draws as its card: its own content marked as its file reads it, each prop at its default, then each other variant once, its nodes unmarked and the drawing named by its value for a press to choose", () => {
  const out = compose(parts.get("parts/button.html")!);
  expect(out.live.body.replace(/\s+/g, " ")).toBe(
    [
      '<div> <button class="rounded" data-variant="solid" data-node="n1"><slot name="icon" data-node="n2"></slot><slot data-node="n3">Save</slot></button> </div>',
      '<div data-card-variant="ghost"> <button class="rounded" data-variant="ghost">Save</button> </div>',
    ].join(""),
  );
  expect(out.document).toContain('<meta name="viewport" content="width=400">');
});

// witness: packages/shared/src/design/parts.ts | const mine = within === "own" ? own.get(file) : undefined; → const mine = own.get(file);
it("DSG-PART-LOOKUP: A component is drawn from the design's own file first, else from its library, and one drawn from the library finds its inner components in the library only; breaks: a library's card draws the design's own button inside it", () => {
  const own = new Map([["parts/button.html", "own button"]]);
  const library = new Map([
    ["parts/button.html", "library button"],
    ["parts/card.html", "library card"],
  ]);
  expect(partTextOf("button", own, library)).toEqual({ text: "own button", from: "own" });
  expect(partTextOf("card", own, library)).toEqual({ text: "library card", from: "library" });
  expect(partTextOf("button", own, library, "library")).toEqual({
    text: "library button",
    from: "library",
  });
  expect(partTextOf("nav", own, library)).toBeUndefined();
  expect(partTextOf("card", own, null)).toBeUndefined();
});

// witness: packages/shared/src/design/compose.ts | return themedValue(token, chosen) || null; → return token.value || null;
it("DSG-THEMED-VARIANT: A component's variant set to a word variable follows the theme the page shows, and falls back to its default where the variable has no value; breaks: a dark screen draws the base theme's variant", () => {
  const theme = `@theme {\n  --button-look: "solid";\n}\n[data-theme="dark"] {\n  --button-look: "ghost";\n}\n`;
  const screen = `<body><x-button variant="var(--button-look)">Go</x-button><x-button variant="var(--nothing)">Stop</x-button></body>`;
  const variants = (showTheme: string | null) =>
    [
      ...composeScreen({
        text: screen,
        design: { theme, parts, code: new Map() },
        assetUrl: () => null,
        tailwind: { url: "/tw.js" },
        marked: false,
        showTheme,
      }).live.body.matchAll(/data-variant="(\w+)"/g),
    ].map((match) => match[1]);
  expect(variants(null)).toEqual(["solid", "solid"]);
  expect(variants("dark")).toEqual(["ghost", "solid"]);
});

// witness: packages/shared/src/design/compose.ts | const followed = wordsBy === null ? null : variableIn(theme)(wordsBy[1]!); → const followed = wordsBy === null ? null : variableIn(own.theme)(wordsBy[1]!);
it("DSG-WORDS-FOLLOW: A text whose words follow a word variable reads the variable's value in the theme it stands in, its own theme when it sets one, without the variable's quotes, and keeps its own words where the variable is gone; breaks: a dark frame's button says the base theme's words, or a text that follows a deleted variable goes empty", () => {
  const theme = `@theme {\n  --cta-label: "Shop the season";\n}\n[data-theme="dark"] {\n  --cta-label: "Shop tonight";\n}\n`;
  const screen = `<body><p data-words="var(--cta-label)">Buy</p><p data-theme="dark" data-words="var(--cta-label)">Buy</p><p data-words="var(--gone)">Keep me</p></body>`;
  const words = [
    ...composeScreen({
      text: screen,
      design: { theme, parts, code: new Map() },
      assetUrl: () => null,
      tailwind: { url: "/tw.js" },
      marked: false,
      showTheme: null,
    }).live.body.matchAll(/<p[^>]*>([^<]*)<\/p>/g),
  ].map((match) => match[1]);
  expect(words).toEqual(["Shop the season", "Shop tonight", "Keep me"]);
});

// witness: packages/shared/src/design/compose.ts | ...(input.marked ? { emptyPlace, partNodes: own.owner === null } : {}), → ...{},
it("DSG-EMPTY-PLACE: On the canvas an instance's empty place for content, one with no fallback of its own, stands as a hidden spot named by its place, answering for the instance, which the frame shows while a component can be dropped there; an export draws nothing there; breaks: an empty nav's actions has nowhere to drop a button", () => {
  const nav = new Map([
    ...parts,
    ["parts/nav.html", `<template><nav><b>Shop</b><slot name="actions"></slot></nav></template>`],
  ]);
  const screen = `<body><x-nav></x-nav></body>`;
  const drawn = (marked: boolean) =>
    composeScreen({
      text: screen,
      design: { theme: null, parts: nav, code: new Map() },
      assetUrl: () => null,
      tailwind: { url: "/tw.js" },
      marked,
    }).live.body;
  expect(drawn(true)).toContain('<span data-empty-place="actions" hidden=""');
  expect(drawn(true)).toMatch(/data-empty-place="actions"[^>]*data-node="n1"/);
  expect(drawn(false)).not.toContain("data-empty-place");
});

// witness: packages/shared/src/design/compose.ts | const theme = chosenAt(child, own.theme); → const theme = own.theme;
it("DSG-FRAME-THEME: A frame set to a theme chooses the variants bound to it of every instance it holds, while the page around it keeps its own; breaks: a dark card on a light page draws its buttons light", () => {
  const theme = `@theme {\n  --button-look: "solid";\n}\n[data-theme="dark"] {\n  --button-look: "ghost";\n}\n`;
  const screen = `<body><x-button variant="var(--button-look)">Light</x-button><section data-theme="dark"><x-button variant="var(--button-look)">Dark</x-button></section></body>`;
  const body = composeScreen({
    text: screen,
    design: { theme, parts, code: new Map() },
    assetUrl: () => null,
    tailwind: { url: "/tw.js" },
    marked: false,
  }).live.body;
  expect([...body.matchAll(/data-variant="(\w+)"/g)].map((match) => match[1])).toEqual([
    "solid",
    "ghost",
  ]);
});

// witness: packages/shared/src/design/compose.ts | `url(${quote}${resolved.replaceAll("_", "\\_")}${quote})` → `url(${quote}${resolved}${quote})`
it("DSG-CLASSPICTURE: A picture a class names loads through its address, every layer of it, the address's underscores kept as underscores for Tailwind", () => {
  const out = composeScreen({
    text: `<body><div class="p-4 bg-[image:linear-gradient(red,_red),_url(assets/a_b.png)] [mask-image:url('assets/m.svg')]"></div></body>`,
    design: { theme: null, parts: new Map(), code: new Map() },
    assetUrl: (file) => `https://files.test/${file}?sig=x_y`,
    tailwind: { url: "/tailwind.js" },
    marked: false,
  });
  expect(out.live.body).toContain(
    `class="p-4 bg-[image:linear-gradient(red,_red),_url(https://files.test/assets/a\\_b.png?sig=x\\_y)] [mask-image:url('https://files.test/assets/m.svg?sig=x\\_y')]"`,
  );
});

// witness: packages/shared/src/design/parts.ts |   if (sets.size > 0) applySets(holder, sets, options.theme ?? null); →   if (false) applySets(holder, sets, options.theme ?? null);
it("DSG-SETS: An instance's x-set changes the component's element of its name in that instance alone: its words, a picture's address, its look by what each class sets, hidden; a name the component no longer has does nothing, and Detach writes the changes into the plain elements; breaks: every product card shows the same title, or a card's own colour is lost when the component changes its size", () => {
  const card = `<template><article class="p-4 bg-white"><h3 data-name="Title">Plant</h3><img data-name="Photo" src="a.jpg" alt="" /><span data-name="Badge">New</span></article></template>`;
  const withCard = new Map([...parts, ["parts/product-card.html", card]]);
  const text = `<body><x-product-card><x-set name="Title">Ferns for shade</x-set><x-set name="Photo" src="fern.jpg"></x-set><x-set name="Badge" hidden></x-set><x-set name="Gone">nothing</x-set></x-product-card><x-product-card></x-product-card><x-product-card class="m-2"><x-set name="Title" class="text-brand">Moss</x-set></x-product-card></body>`;
  const body = composeScreen({
    text,
    design: { theme: null, parts: withCard, code: new Map() },
    assetUrl: (file) => file,
    tailwind: { url: "/tailwind.js" },
    marked: false,
  }).live.body.replace(/\s+/g, " ");
  expect(body).toContain('<h3 data-name="Title">Ferns for shade</h3>');
  expect(body).toContain('<img data-name="Photo" src="fern.jpg" alt="">');
  expect(body).toContain('<span data-name="Badge" hidden="">New</span>');
  expect(body).toContain('<h3 data-name="Title">Plant</h3>');
  expect(body).toContain('<h3 data-name="Title" class="text-brand">Moss</h3>');
  expect(body).not.toContain("nothing");
  expect(body).not.toContain("x-set");
  const detached = detachInstance(
    `<x-product-card><x-set name="Title">Ferns</x-set></x-product-card>`,
    withCard,
  ).replace(/\s+/g, " ");
  expect(detached).toContain('<h3 data-name="Title">Ferns</h3>');
  expect(detached).not.toContain("x-set");
});

// witness: packages/shared/src/design/compose.ts | /^(?:(?:html|:root)\b[^{]*|(?:\[data-[^\]]+\])+(?:\s*,\s*(?:\[data-[^\]]+\])+)*\s*)\{/u; → /^(?:html|:root)\b[^{]*\{/u;
it("DSG-DARK-ROOT: A theme's block for its dark theme that says more than variables (color-scheme: dark) stands where the page's root takes it, as the theme's element rules stand in the scope below the root; breaks: a page shown dark, on the canvas or in the Mate's own look at it, keeps the light colours", () => {
  const css = rulesBelowClasses(
    `@theme {\n  --color-paper: white;\n}\n[data-theme="dark"] {\n  color-scheme: dark;\n  --color-paper: black;\n}\nh1 {\n  letter-spacing: -0.02em;\n}\n`,
  );
  const scope = css.indexOf("@scope");
  expect([css.indexOf('[data-theme="dark"]') < scope, css.indexOf("h1 {") > scope]).toEqual([
    true,
    true,
  ]);
});

// witness: packages/shared/src/design/compose.ts | const loose = component === null && looseThingOf(source.tree, input.design.theme) !== null; → const loose = false;
it("DSG-LOOSE-BARE: A thing lying loose on the canvas is drawn on no ground of its own, its page see-through, while a page with one smaller box in it keeps its paper; breaks: an ellipse drawn on the ground stands on a square of the design's paper", () => {
  const page = (box: string) =>
    `<!doctype html>\n<title>Ellipse</title>\n<meta name="viewport" content="width=120, height=80" />\n<body class="bg-white">\n  <div class="${box} rounded-[50%] bg-stone-200"></div>\n</body>\n`;
  const loose = compose(page("absolute left-0 top-0 h-[80px] w-[120px]")).document;
  expect(loose).toMatch(/<html[^>]* data-loose/u);
  expect(loose).toMatch(/<body[^>]*style="background:transparent"/u);
  const framed = compose(page("absolute left-0 top-0 h-[40px] w-[60px]")).document;
  expect(framed).not.toMatch(/data-loose/u);
  expect(framed).not.toMatch(/background:transparent/u);
});

// witness: packages/shared/src/design/compose.ts | if (bare) htmlAttributes.push({ name: LOOSE_ATTRIBUTE, value: "" }); → if (loose) htmlAttributes.push({ name: LOOSE_ATTRIBUTE, value: "" });
it("DSG-LOOSE-PAPER: Loose words shown on their page's paper stand on a ground even where the design names no colour of its own; breaks: words written on the open canvas in a design with no theme are black on a dark app's canvas", () => {
  const words = `<!doctype html>\n<title>Words</title>\n<meta name="viewport" content="width=120, height=24" />\n<body>\n  <p class="absolute left-0 top-0">Loose words</p>\n</body>\n`;
  const onPaper = compose(words, null, true).document;
  expect(onPaper).not.toMatch(/<html[^>]* data-loose/u);
  expect(onPaper).not.toMatch(/background:transparent/u);
  expect(compose(words).document).toMatch(/<html[^>]* data-loose/u);
});
