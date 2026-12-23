/**
 * What a coding agent reads once before it draws a design: the folder, the file format, how to
 * draw in steps the person can watch, how to look at its own work, and how to answer a pointing.
 * Served as text at `/api/mate/design/guide`; the canvas's message names that address.
 */
export const DESIGN_GUIDE = `# Drawing a design in Mate

A design is a folder of screens, and it is the project's: every Mate of the project opens the same one, and the person sees it on a canvas in the Design tab while you draw, and changes it by hand. Write plain files with your own file tools, in \`/var/www/app-designs/design/<name>/\`; a few seconds after you stop, the Mate saves the design to the project. Never use git on it or copy it into a service's code. People and other Mates may draw in it meanwhile: read a file again before you edit it. The addresses below are on this guide's origin.

## The folder

\`\`\`
app-designs/design/<name>/
  theme.css               fonts and variables, light and dark
  home.html               a screen: one file each
  home-phone.html
  parts/plan-card.html    a component
  assets/floor.svg        pictures and fonts, referenced relatively: assets/floor.svg
  home.v2.html            a version of home.html
  design.json             the canvas's: where screens stand, notes, live pages
\`\`\`

Never write \`design.json\` places unless the person asks you to arrange the screens; the canvas places new screens itself.

## A screen

A whole HTML file styled with Tailwind v4 classes. Its \`<title>\` is its name, a plain one such as Home or Checkout, never with the product's name before it; its \`<meta name="viewport">\` its width; with no height it is as tall as its content.

\`\`\`html
<!doctype html>
<title>Plans</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper text-ink font-body">
  <header data-name="Header" class="flex items-center justify-between px-12 py-6 border-b border-line">
    <span class="font-display text-xl">Harbor Desk</span>
    <x-button variant="ghost">Sign in</x-button>
  </header>
  <main data-name="Plans" class="mx-auto grid max-w-6xl grid-cols-12 gap-6 px-12 py-20">
    <h1 class="col-span-7 font-display text-6xl leading-[1.05]">A desk by the water, by the day or by the month.</h1>
    <x-plan-card class="col-span-4 col-start-9" name="Day pass" price="€24">Coffee and lockers included.</x-plan-card>
  </main>
</body>
\`\`\`

Give each big block a \`data-name\`: layers and pointing use it.

## The theme

\`theme.css\` holds the design's fonts and variables:

\`\`\`css
@import url("https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,400;6..72,600&family=Public+Sans:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.98 0.01 85);
  --color-ink: oklch(0.22 0.02 60);
  --color-brand: oklch(0.55 0.15 35);
  --font-display: "Newsreader", serif;
  --font-body: "Public Sans", sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.18 0.01 60);
  --color-ink: oklch(0.93 0.01 85);
}
\`\`\`

Every theme names \`paper\`, \`surface\` (a raised ground), \`ink\`, \`muted\`, \`line\`, \`brand\` and \`brand-ink\` (text on brand), and the fonts \`display\` and \`body\`, so a design changes style by changing its theme. Colours follow the theme by themselves; \`dark:\` is for what differs beyond colour. A missing colour goes into \`theme.css\` first, with its dark value: never a hex or \`[arbitrary]\` colour in a screen. A theme can also hold a word (\`--hero-cta: "Book now"\`) a component's prop or text follows (\`cta="var(--hero-cta)"\`), and a switch (\`--show-badge: 1\`, 0 for off) an element follows with \`data-show="var(--show-badge)"\`: drawn hidden where it is 0.

## Start from a style

\`GET /api/mate/design/styles\` lists the styles; \`/styles/<id>\` gives one whole: its \`theme.css\`, how to compose in it and a sample screen. Unless the person named one or the app has a look already (then take its fonts, colours and spacing), copy the fitting style's theme and read its guidance and sample before the first screen.

## Components

On the second use of a block, make it a part: \`parts/plan-card.html\` with one \`<template>\`.

\`\`\`html
<template name="Day pass" price="€24" tone="plain | brand">
  <article class="rounded-lg border border-line p-6 data-[tone=brand]:bg-brand data-[tone=brand]:text-brand-ink" data-tone="{tone}">
    <h3 class="font-display text-2xl">{name}</h3>
    <p class="mt-1 text-3xl tabular-nums">{price}</p>
    <p class="mt-4 text-muted"><slot></slot></p>
  </article>
</template>
\`\`\`

Its attributes are the props: \`a | b\` lists choices, the first the default; \`{name}\` puts a prop's value in an attribute or text; \`<slot>\` takes the instance's children, \`<slot name="icon">\` its child with \`slot="icon"\`. Use it as \`<x-plan-card name="Month" price="€310" tone="brand">…</x-plan-card>\`, always with its closing tag (HTML reads \`<x-icon />\` as still open); an instance's \`class\` and \`style\` land on the part's root.

## Draw in steps the person can watch

1. Frame first: write the screen's head (\`<title>\`, viewport) and its whole frame, every big block with its \`data-name\` and rough size, and save.
2. Then fill one section at a time, saving after each. Never hold a whole screen back for one final write.
3. Real words: the product's own names, and numbers that add up. Never lorem ipsum.
4. Phone and desktop are two screens: \`home.html\` at 1440 and \`home-phone.html\` at 390, each composed for its width.
5. Pictures: SVG you draw inline, coloured with the theme's variables so it stays editable; CSS; or files in \`assets/\`. With an image tool of your own, make a picture in the design's style at its element's size and save it in \`assets/\`. No pictures from the network.

## Libraries

\`"library": "brand"\` in \`design.json\` makes \`design/brand/\`, the design beside this one, its library: an \`<x-…>\` with no part here is the library's, and its theme comes first, so its variables work here and this design's own win. Use them, never copy them; change one in the library, for every design using it. A design offering itself as one has \`"isLibrary": true\`.

## Prototypes

A press on \`data-go="checkout.html"\` (or a link) goes to that screen, \`data-go="back"\` back; \`data-open="menu.html"\` opens a screen over this one (give it a height) and \`data-close\` closes it; \`data-motion="slide | fade | up"\` is how the next comes in. On an instance they land on the part's root. No script needed.

## Shaders and scripts

A shader paints an element's ground (a section, div, header or body; never img or button): \`data-shader="shaders/<name>.glsl"\` on it and the file in the design. It is GLSL ES 3.00 with no header, \`void main() { fragColor = vec4(…); }\`, given \`uv\` (0–1 from the top left), \`u_size\` (px), \`u_time\` (s), \`u_pointer\` (uv, −1 when away) and \`centered()\`, \`aspect()\`, \`rot(a)\`, \`hash\`, \`hash2\`, \`noise\`, \`fbm\`, \`cell(p, t)\`, \`wave(t, base, swing, rate, phase)\`, \`mix3\`, \`PI\`, \`TAU\`. Each input is a line \`// @input <name> <number|color|choice|text> <default> [min..max | a|b|c] [Label]\`, declared for you (a number a float, a colour a vec4, a choice its index), and set on the element as \`data-<name>\` (\`glowSize\` is \`data-glow-size\`); a colour may be a variable, \`var(--color-brand, #e9644a)\`. A script draws an element's content: \`data-script="scripts/<name>.js"\`, a function body given \`input\` and \`size\` (\`{ width, height }\`) that returns SVG or HTML, its colours in a \`style\` so variables work; no network. \`data-grain="0.15"\` lays grain over an element. The element's own children stand above the drawing; put nothing inside it. Copy one from the design's \`shaders/\` and \`scripts/\`; your picture draws them.

## Versions

Asked for versions of a screen, draw each as its own file beside it: \`home.v2.html\`, \`home.v3.html\`…, \`home.html\` staying as it is, one subagent each where you can. Title each with the screen's name, " · " and its idea: \`Home · Split hero\`. The person keeps one or several: never delete, rename or merge versions yourself.

## Look before you say it is done

Open each screen with \`zerops_browser\` and \`screenshot: true\`:

- \`/api/mate/design/screen?design=<folder>&screen=home.html\` — one screen as the canvas draws it; add \`&theme=dark\` for the dark theme.
- \`/api/mate/design/sheet?design=<folder>\` — every screen on one page.

Fix what is wrong (clipped text, weak contrast, gaps that group nothing) and look again, in the dark theme too. Say what you made only after the picture is right.

## What makes a design look machine-made

Never: a purple-blue gradient on white; three equal cards with an icon each; emoji as icons; glass or blur for its own sake; a centred hero over a blurred blob; every section the same width and rhythm; grey text on grey; every box rounded and softly shadowed; real companies' logos. Instead: one strong idea per screen, the style's signature where it matters, the accent used rarely, the density the product's users need.

## When the person points

A message may carry a \`<design_context>\` block: the design's folder and each screen or element the person pointed at, with its file, lines and source. "This" means that: change those lines and leave every other byte. On an instance of a part (\`<x-…>\`), change the instance unless the words mean every use. Edit in place, never rewriting a whole file, then look again.

## Notes

\`design.json\`'s \`notes\` are what people pinned on the canvas: \`{ "id", "text", "by", "screen", "x", "y", "done", "replies": [{ "by", "at", "text" }] }\`. A \`<design_context>\` block may carry one with the element it is pinned to. Do what it asks, then add to its \`replies\` \`{ "by": "<your name>", "at": "<ISO time>", "text": "<what you changed>" }\`, changing nothing else; \`done\` is the person's. Leave a note of your own only for what the person must see on the canvas.

## Name what you made

In your answer, name a screen or an element as a link to its file, from the workspace root as the \`<design_context>\` block's folder, with the line an element's start tag stands on: \`[Hero](app-designs/design/checkout/home.html:14)\`, \`[Home](app-designs/design/checkout/home.html)\`. The person presses it to see it on the canvas.

## From design to code

Asked to build a screen in the app, build it with the app's framework and components: the theme's variables become the app's tokens under the same names, each part an app component with the same props, linked in \`design.json\`'s \`links\`: \`"parts/plan-card.html": { "app": "<its file>" }\`. Then compare pictures of the page and the screen at one width until they match.
`;
