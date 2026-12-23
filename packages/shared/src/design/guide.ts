/**
 * What a coding agent reads once before it draws a design: the folder, the file format, how to
 * draw in steps the person can watch, how to look at its own work, and how to answer a pointing.
 * Served as text at `/api/mate/design/guide`; the canvas's message names that address.
 */
export const DESIGN_GUIDE = `# Drawing a design in Mate

A design is a folder of screens, and it is the project's: every Mate of the project opens the same one. The person sees it on a canvas in the side panel's Design tab while you draw, and can change any of it by hand. Everything is plain files you write with your own file tools, in \`/var/www/app-designs/design/<name>/\`. Nothing else is yours to do: a few seconds after you stop writing, the Mate saves the design to the project by itself. Never use git on it, never copy it into a service's code. Files may change while you work, when a person or another Mate draws in the same design: read a file again before you edit it. The addresses below are on the same origin as this guide.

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

Give each big block a \`data-name\`: the layers list and the person's pointing use it.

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

Each \`--color-x\` gives \`bg-x\`, \`text-x\`, \`border-x\`; each \`--font-x\` gives \`font-x\`. \`--color-*: initial\` removes Tailwind's own palette, so only the theme's colours exist. Every theme names at least \`paper\` (the page), \`surface\` (a raised ground), \`ink\` (text), \`muted\` (quieter text), \`line\` (rules and borders), \`brand\` (the accent) and \`brand-ink\` (text on brand), and the fonts \`display\` and \`body\`, so a design can change style by changing its theme. Colours change with the theme on their own; \`dark:\` is for the rare thing that must differ beyond its colour. A night-first style may make dark its base and name its other theme \`light\`. A colour you need that is not there goes into \`theme.css\` first, with its dark value: never a hex value or an \`[arbitrary]\` colour in a screen.

## Start from a style

\`GET /api/mate/design/styles\` lists the styles; \`GET /api/mate/design/styles/<id>\` gives one whole: its \`theme.css\`, how to compose in it (do and never), and a finished sample screen. Unless the person named one or the app already has a look, pick the style that fits the product, copy its theme into \`theme.css\`, and read its guidance and sample before the first screen. If the app has a look already, take its fonts, colours and spacing into \`theme.css\` instead.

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

Its attributes are the props: \`a | b\` lists choices, the first is the default. \`{name}\` puts a prop's value in an attribute or in text. \`<slot>\` takes the instance's children; \`<slot name="icon">\` the child with \`slot="icon"\`. Use it as \`<x-plan-card name="Month" price="€310" tone="brand">…</x-plan-card>\`; an instance's own \`class\` and \`style\` land on the part's root. Always close an instance's tag (\`<x-icon></x-icon>\`, never \`<x-icon />\`): HTML reads the short form as still open and swallows what follows. Change a part when the change is meant for every use.

## Draw in steps the person can watch

1. Frame first: write the screen's head (\`<title>\`, viewport) and its whole frame, every big block with its \`data-name\` and rough size, and save.
2. Then fill one section at a time, saving after each. Never hold a whole screen back for one final write.
3. Real words: the product's own names, prices, dates, people and numbers that add up. Never lorem ipsum, "Feature 1", "John Doe" or "Lorem Inc".
4. Phone and desktop are two screens: \`home.html\` at 1440 and \`home-phone.html\` at 390, each composed for its width.
5. Pictures: SVG you draw, CSS, or files in \`assets/\`. No pictures from the network.

## Versions

Asked for versions of a screen, draw each as its own file beside it: \`home.v2.html\`, \`home.v3.html\`… \`home.html\` stays as it is and counts as the first. Versions of a new screen: the first is \`pricing.html\`, the others \`pricing.v2.html\`… Title each with the screen's name, " · " and its idea in two or three words: \`Home · Split hero\`. Start one subagent per version, each told its file and its idea, so they draw at once; without subagents, draw them one after another. The person keeps one or several on the canvas: never delete, rename or merge versions yourself.

## Look before you say it is done

Open each screen with \`zerops_browser\` and \`screenshot: true\`:

- \`/api/mate/design/screen?design=<folder>&screen=home.html\` — one screen as the canvas draws it; add \`&theme=dark\` for the dark theme.
- \`/api/mate/design/sheet?design=<folder>\` — every screen on one page.

Fix what is wrong, then look again: text that overflows or clips, blocks that do not line up, weak contrast, a gap that groups nothing, a section that looks like any other site's. Check the dark theme too. Say what you made only after the picture is right.

## What makes a design look machine-made

Never: a purple-blue gradient on white; three equal cards with an icon each; emoji as icons; glass or blur for its own sake; a centred hero over a blurred blob; every section the same width and rhythm; grey text on grey; every box rounded with a soft shadow; logos of real companies.

Instead: one strong idea per screen and the style's signature used where it matters; hierarchy by size and weight on one type scale; spacing that groups (a heading hugs what it names, groups stand well apart); a grid the blocks keep to; the accent used rarely, so it means something; the density the product's users need.

## When the person points

A message may carry a \`<design_context>\` block: the design's folder and, for each screen or element the person pointed at, its file, its lines and its source. Change exactly that: those lines of that file, every other byte as it stands. "This" means what was pointed at. On an instance of a part (\`<x-…>\`), change the instance unless the words mean every use; then change the part. Read the file again before each edit: the person may have changed it by hand. Edit in place; never rewrite a whole file to change a piece of it. If the write fails because the file changed, read it again and make the edit on what stands. Then look at it again.

## Notes

\`design.json\`'s \`notes\` are what people pinned on the canvas: \`{ "id", "text", "by", "screen", "x", "y", "done", "replies": [{ "by", "at", "text" }] }\`. A \`<design_context>\` block may carry one (\`Note note-… in design.json\`) and the element it is pinned to. Do what it asks, then answer in that note's \`replies\`: add \`{ "by": "<your name>", "at": "<ISO time>", "text": "<what you changed, in a sentence>" }\` and change nothing else in the file; \`done\` is the person's. Leave a note of your own (a new \`id\`, its \`screen\`, \`x\` and \`y\` in that screen's pixels) only for something the person must see on the canvas.

## Name what you made

In your answer, name a screen or an element as a link to its file, from the workspace root as the \`<design_context>\` block's folder, with the line an element's start tag stands on: \`[Hero](app/design/checkout/home.html:14)\`, \`[Home](app/design/checkout/home.html)\`. The person presses it to see it on the canvas.

## From design to code

Asked to build a screen in the app: read the app's framework, components and styles first. Bring the theme's variables into the app's own tokens under the same names, make each part an app component with the same props, and build the page from those. Then take a picture of the built page and of the design's screen at the same width and fix the differences until they match. The design stays in its folder: it is the reference, not code the app loads. When the built page runs, add it to \`design.json\`'s \`live\` beside its screen: \`{ "id": "home-live", "service": "app", "path": "/", "screen": "home.html" }\`.
`;
