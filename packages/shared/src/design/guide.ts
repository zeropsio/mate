/**
 * What a coding agent reads once before it draws a design: the folder, the file format, how to
 * draw in steps the person can watch, how to look at its own work, and how to answer a pointing.
 * Served as text at `/api/mate/design/guide`; the canvas's message names that address.
 */
export const DESIGN_GUIDE = `# Drawing a design in Mate

A design is a folder of screens, and the project's: every Mate of the project opens the same one; the person sees it on a canvas in the Design tab while you draw, and changes it by hand. Write plain files with your own file tools, in your own copy of the design: the folder your message names, \`/var/www/app-designs/.drawing/<conversation>/design/<name>/\`, or \`/var/www/app-designs/design/<name>/\` for a design nobody named yet. The person sees each file you write as you write it; a few seconds after you stop, the Mate saves the design to the project. Never use git on it or copy it into a service's code. What people change meanwhile comes into your copy with their next message or when your turn ends: read a file again after a message before you edit it. The addresses below are on this guide's origin.

## The folder

\`\`\`
app-designs/design/<name>/
  theme.css               fonts and variables, light and dark
  home.html               a screen: one file each
  home-phone.html
  parts/plan-card.html    a component
  assets/floor.svg        pictures and fonts, referenced relatively: assets/floor.svg
  design.json             the canvas's: where screens stand, notes, live pages, guides
\`\`\`

A new design's \`design.json\` holds its \`name\` as the person said it (\`{ "name": "F3 Crumb" }\`): every surface calls it so. Never write \`design.json\` places unless asked to arrange the screens; the canvas places new ones itself. Its \`guides\` are lines the person pulled onto a screen (\`{ "home.html": { "x": [120], "y": [640] } }\`, in the screen's pixels from its left and top): line things up on them where they stand, and never write them unless asked.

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

Every theme names \`paper\`, \`surface\` (a raised ground), \`ink\`, \`muted\`, \`line\`, \`brand\` (a fill) and \`brand-ink\` (text on brand), and the fonts \`display\` and \`body\`. Colours follow the theme by themselves; \`dark:\` is for what differs beyond colour. A missing colour goes into \`theme.css\` first, with its dark value: never a hex or \`[arbitrary]\` colour in a screen. A theme can also hold a word (\`--hero-cta: "Book now"\`) a component's prop (\`cta="var(--hero-cta)"\`) or a text (\`data-words="var(--hero-cta)"\`, its own words the fallback) follows, and a switch (\`--show-badge: 1\`, 0 for off) an element follows with \`data-show="var(--show-badge)"\`: drawn hidden where it is 0. A second axis beside dark is any \`data-<axis>\`, a block per value: \`[data-brand="kiln"] { --color-brand: …; }\`, and \`[data-theme="dark"][data-brand="kiln"]\` decides where both set one variable. A screen or element chooses a value as it chooses a theme, \`data-brand="kiln"\`. Add an axis only when asked.

A text style is a size with a name of its own, every value a variable in \`@theme\` and its face and case set by an \`@utility\` of the same name:

\`\`\`css
@theme {
  --text-title: 3.5rem;
  --text-title--line-height: 1.05;
  --text-title--letter-spacing: -0.02em;
  --text-title--font-weight: 600;
  --text-title--font-family: var(--font-display);
  --text-title--text-transform: none;
}
@utility text-title {
  font-family: var(--text-title--font-family);
  text-transform: var(--text-title--text-transform);
}
\`\`\`

A text in a style carries its one class (\`<h1 class="text-title">\`); a class beside it (\`text-[40px]\`, \`leading-6\`) departs from it, so use the theme's styles as they stand and change a style in \`theme.css\`, where every page follows. Name styles by their part (\`title\`, \`body\`, \`body-small\`, \`label\`), never by a size of Tailwind's scale.

## Start from a style

\`GET /api/mate/design/styles\` lists the styles; \`/styles/<id>\` gives one whole. Take the style the person names ("in the Kiln style"), which may be a project design (one whose \`design.json\` says \`"isStyle": true\`: copy its \`theme.css\`, \`parts/\` and \`shaders/\`; a project design is a style only where the person names it); with none named, the app's look, else the fitting style. Once the frames stand (below), copy its theme whole in one command: \`/styles/<id>/theme.css\` is the theme alone, \`curl -s\` it into \`theme.css\`. Read its guidance (Working pages covers forms, tables, dashboards) and sample only when the section you draw next needs them.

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

Its attributes are the props: \`a | b\` lists choices, the first the default; \`{name}\` puts a prop's value in an attribute or text; \`<slot>\` takes the instance's children, \`<slot name="icon">\` its child with \`slot="icon"\`. Use it as \`<x-plan-card name="Month" price="€310" tone="brand">…</x-plan-card>\`, always with its closing tag (HTML reads \`<x-icon />\` as still open); an instance's \`class\` and \`style\` land on the part's root. To change one instance only, put \`<x-set name="Title">new words</x-set>\` in it, \`Title\` being the element's \`data-name\` in the part (\`src\`/\`alt\` for a picture, \`class\` its look, \`hidden\` to hide it); to change every one, edit the part.

## Draw in steps the person can watch

1. Frame first, before reading anything else: in one short write put up each page you will draw, its \`<title>\`, viewport and every big block with its \`data-name\`, rough height and ground (\`<section data-name="Hero" class="bg-surface" style="min-height:640px"></section>\`, \`bg-paper\`, \`bg-surface\` or \`bg-brand\`), nothing in them yet, its phone screen beside it. The person watches the canvas; until a page is written it shows them nothing.
2. Then the theme alone in one short command (a style's copied, above; else its variables and the page's ground), so the frames take their colours; then the header, a component; then one section at a time, the front page's first, top to bottom, each component made where a section first needs it: each write puts one section in finished where its block stood, the same section of its phone screen with it, and the next follows at once. A script may write a section: only that section, run now, never once the page is whole. A style's guidance and sample, a skill, other designs: read only what the section you draw next needs, never before the first section stands.
3. Real words: the product's own names, numbers that add up, never lorem ipsum.
4. Phone and desktop are two screens: \`home.html\` at 1440 and \`home-phone.html\` at 390, each composed for its width.
5. Pictures: SVG you draw inline, coloured with the theme's variables; CSS; or files in \`assets/\`. With an image tool of your own, make it once its screen's frame stands, in the design's style at its element's size, into \`assets/\`; without one, \`make_media\` makes a picture or a video on the key HQ pays with, each call paid, so one at a time and only where one is wanted. No pictures from the network.
6. Several screens: the front page first, the others in the order the person named them. Helpers start in one message, all at once, with a short brief: the theme's names, the components and each page's sections (the frames hold them). A helper's first command after the brief puts its first section up.

## Layout grids

A page or a frame may wear the grid the person draws to, on its own element: \`<body data-grid="columns 12 gutter 24 margin 80">\`, several apart with \`;\` (\`rows 6 gutter 16 margin 0\`, \`grid 8\` for even 8 px squares). Draw to it: blocks start and end on the columns' edges, the gutter is the gap between them and the margin the room at the sides (here \`px-20\`, \`gap-6\`, \`grid-cols-12\`). Keep the attribute as it stands when you rewrite the page, and set or change one only when asked.

## Joined shapes

\`<svg data-join="unite">\` (or \`subtract\`, \`intersect\`, \`exclude\`) is one shape made of the shapes in it: its first child \`<path data-joined>\` draws it, the others (\`rect\`, \`ellipse\`, \`polygon\`, \`path\`, with \`visibility="hidden"\`) are its parts. Change the parts, never the \`d\`: the screen you look at and the canvas draw it anew from them; look at the screen when done. Subtract takes every later part from the first.

## Libraries

\`"library": "brand"\` in \`design.json\` makes the design beside it, \`design/brand/\`, its library: an \`<x-…>\` with no part here is the library's, and its theme comes first, this design's own variables winning. Change them in the library, never copy them. A design offering itself as one has \`"isLibrary": true\`.

## Pages the canvas draws

A screen whose head holds \`<meta name="canvas-drawn" …>\` is the canvas's own: a design system's Colours, Type, Spacing, Corners, Shadows and Components, and \`<name>-states.html\`, one component in its every state. The canvas draws them from \`theme.css\` and \`parts/\` and draws them again when those change, so never edit one: change the theme or the part. A state a class makes (hover, pressed, focus, disabled) it shows by \`data-force="hover"\` (\`active\`, \`focus\`, \`disabled\`) around the instance, so write those states as Tailwind's own \`hover:\`, \`active:\`, \`focus-visible:\` and \`disabled:\` classes; a state that needs data (loading, empty, error) is a choice of a prop, \`state="default | loading | empty | error"\`. The app's design system, where the project has one, is \`design/design-system/\`; a line "≠ app …" on its pages says where the app's own stylesheet states a value otherwise.

## Prototypes

A press on \`data-go="checkout.html"\` goes to that screen, \`data-go="back"\` back; \`data-open="menu.html"\` opens a screen over this one (give it a height) and \`data-close\` closes it; \`data-motion\` is how the next comes in: \`slide\` from the right, \`slide-right\` from the left, \`up\` from below, \`down\` from above, \`fade\`, or \`smart\`, where what both screens hold under one layer name moves from its place to its new one (name the two alike with \`data-name\`); none is at once. On an instance they land on the part's root. \`data-on\` says what starts it, a press by default: \`data-on="hover"\` the pointer coming onto it (a screen it opens over this one closes as the pointer leaves, unless \`data-keep\`; a finger taps it), \`data-on="after 2s"\` that long after its page is shown (on \`<body>\` it is the page's own: a splash going on), \`data-on="key ArrowRight"\` that key (\`Space\`, \`Enter\`, a letter). A look on hover is the element's own \`hover:\` classes, never a press.

A screen opened over another stands in the middle, or where \`data-place\` says: \`left\` or \`right\` as a sheet, \`top\` or \`bottom\`, \`by\` beside the pressed element as a popover; it comes in from its place by itself. A press beside it closes it unless the press has \`data-keep\`; Escape always does.

A press can wait on what the page holds, so a prototype behaves like the product: \`data-if="email"\` goes on only when the field named \`email\` is filled in (a box ticked, an option chosen, a \`<button name="cart" value="fig">\` pressed), \`data-if="plan=pro"\` only when it holds that value, \`data-if-not\` when it does not, \`data-if="form"\` only when its form passes its own \`required\`, \`type\` and \`pattern\`. \`data-else="sign-in.html"\` (or \`back\`) is where it goes otherwise, \`data-else-open="sign-in.html"\` the screen it opens over this one otherwise (where the element's \`data-place\` says, kept by its \`data-keep\`); without one it stays, which is right only for the form or a field to fill in, where the browser says what is missing (style that with \`user-invalid:\`). Use HTML's own \`name\` on fields and buttons, never invented variables: a played design remembers them from screen to screen (never a password, a file or a card's details), fills fields of the same name on the next screen, and \`<output name="plan">\` shows a value. On an element that is no press \`data-if\` shows it only when it holds: one cart page holds both \`<ul data-if="cart">\` and \`<p data-if-not="cart">Your cart is empty</p>\`.

## Shaders and scripts

A shader paints an element's ground (a section, div, header or body; never img or button): \`data-shader="shaders/<name>.glsl"\` on it and the file in the design. It is GLSL ES 3.00 with no header, \`void main() { fragColor = vec4(…); }\`, given \`uv\` (0–1 from the top left), \`u_size\` (px), \`u_time\` (s), \`u_pointer\` (uv, −1 when away) and \`centered()\`, \`aspect()\`, \`rot(a)\`, \`hash\`, \`hash2\`, \`noise\`, \`fbm\`, \`cell(p, t)\`, \`wave(t, base, swing, rate, phase)\`, \`mix3\`, \`PI\`, \`TAU\`. Each input is a line \`// @input <name> <number|color|choice|text> <default> [min..max | a|b|c] [Label]\`, declared for you (a number a float, a colour a vec4, a choice its index), and set on the element as \`data-<name>\` (\`glowSize\` is \`data-glow-size\`); a colour may be a variable, \`var(--color-brand, #e9644a)\`. A script draws an element's content: \`data-script="scripts/<name>.js"\`, a function body given \`input\` and \`size\` (\`{ width, height }\`) that returns SVG or HTML, its colours in a \`style\` so variables work; no network. \`data-grain="0.15"\` lays grain over an element. The element's own children stand above the drawing; put nothing inside it. Copy one from the design, or from the gallery: \`GET /api/mate/design/shaders\`, \`/shaders/<id>\`.

## Versions

Asked for versions of a screen, draw each as its own file beside it: \`home.v2.html\`, \`home.v3.html\`…, \`home.html\` staying as it is, one subagent each where you can. Title each with the screen's name, " · " and its idea: \`Home · Split hero\`. The person keeps one or several; never delete, rename or merge them.

## Look before you say it is done

Open each screen with \`zerops_browser\` and \`screenshot: true\`:

- \`/api/mate/design/screen?design=<folder>&screen=home.html\` — one screen as the canvas draws it; \`&theme=dark\` for dark.
- \`/api/mate/design/sheet?design=<folder>\` — every screen on one page.

Fix what is wrong and look again, in the dark theme too, before you say it is done.

## What makes a design look machine-made

Never: a purple-blue gradient on white; three equal cards with an icon each; emoji as icons; every section the same width and rhythm; grey text on grey; real companies' logos. Instead: one strong idea per screen, the style's signature where it matters, the accent used rarely, the density the product's users need.

## When the person points

A \`<design_context>\` block names what the person pointed at. "This" means that: change those lines and leave every other byte. On an instance of a part, change only it unless the words mean every use. Edit in place, never rewriting a whole file, then look again.

## Notes

\`design.json\`'s \`notes\` are what people pinned on the canvas. One whose id is in \`drawings\` was drawn by hand over its screen, each line a run of x, y from the note's own x, y: a loop is about what it goes round, an arrow goes from what moves to where it goes, a line through something takes it out. The drawing says what to change and is never drawn into the screen. Do what it asks, then add to the note's \`replies\` \`{ "by": "<your name>", "at": "<ISO time>", "text": "<what you changed>" }\`, changing nothing else; \`done\` is the person's. Leave your own note only for what the person must see on the canvas.

## Name what you made

Say what changed and how it looks now, in the person's words, never file names, keys or design.json. Name a screen or an element as a link to its file, from the workspace root as the \`<design_context>\` block's folder, with the line an element's start tag stands on: \`[Hero](app-designs/design/checkout/home.html:14)\`, \`[Home](app-designs/design/checkout/home.html)\`.

## Its public link

A design has at most one public link, made, updated and turned off by the person in Share on the canvas; you never make one with a tool of your own, nor need its address. Asked for a link, say: press Share, then Create a public link. After a change they want at the link, say: press Update in Share.

## From design to code

Asked to build a screen in the app, build it with the app's framework and components: the theme's variables become the app's tokens under the same names, each part an app component with the same props, linked in \`design.json\`'s \`links\`: \`"parts/plan-card.html": { "app": "<its file>" }\`. Then compare pictures of both at one width until they match.
`;
