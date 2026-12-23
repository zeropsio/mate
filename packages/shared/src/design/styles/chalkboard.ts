import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Cabin+Sketch:wght@400;700&family=Patrick+Hand&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.3 0.04 160);
  --color-surface: oklch(0.34 0.045 160);
  --color-ink: oklch(0.95 0.01 100);
  --color-muted: oklch(0.78 0.02 120);
  --color-line: oklch(0.9 0.01 100 / 0.7);
  --color-brand: oklch(0.85 0.12 85);
  --color-brand-ink: oklch(0.3 0.04 160);
  --color-pink: oklch(0.8 0.1 10);
  --color-wood: oklch(0.5 0.07 60);
  --font-display: "Cabin Sketch", "Comic Sans MS", cursive;
  --font-body: "Patrick Hand", "Comic Sans MS", cursive;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.96 0.01 100);
  --color-surface: oklch(0.92 0.015 100);
  --color-ink: oklch(0.28 0.03 160);
  --color-muted: oklch(0.45 0.03 160);
  --color-line: oklch(0.3 0.03 160 / 0.6);
  --color-brand: oklch(0.54 0.13 70);
  --color-brand-ink: oklch(0.96 0.01 100);
  --color-pink: oklch(0.6 0.15 10);
}
`;

const guidance = `Do
- A café blackboard in a wooden frame (a 14 px border in wood): chalk white, chalk yellow and chalk pink on dark green.
- Headings in the sketched face, body in the handwriting at 22 to 26 px; nothing perfectly straight (rotate a heading half a degree).
- Underline with drawn strokes (an SVG path), arrows and stars for specials.
- Prices after a dash, never in a column; little drawings (a cup, a leaf) in thin chalk lines.
- The light theme is a whiteboard: same layout, marker colours.
- Working pages: fields are chalk outlines with a handwritten label; tables are the menu with dashes between name and price; a page heading stays under 56 px; the frame stays around the whole board.
Never
- Typeset fonts, rounded cards, shadows or photographs.`;

const stroke = `<svg viewBox="0 0 200 12" class="mt-1 h-3 w-48" aria-hidden="true"><path d="M2 8 C 40 2, 80 11, 120 6 S 180 4, 198 7" class="fill-none stroke-brand" stroke-width="3" stroke-linecap="round"/></svg>`;

const sample = `<!doctype html>
<title>Little Fern — today's board</title>
<meta name="viewport" content="width=1440" />
<body class="bg-wood p-4 font-body text-[24px] text-ink lg:p-8">
  <main class="min-h-[900px] border-[14px] border-wood bg-paper px-8 py-10 shadow-[inset_0_0_80px_oklch(0_0_0/0.35)] lg:px-16">
    <header data-name="Title" class="text-center"><h1 class="inline-block -rotate-1 font-display text-[64px] leading-none font-bold lg:text-[96px]">Little Fern</h1><p class="text-muted">coffee · cake · soup · open 8 till 5</p></header>
    <div class="mt-12 grid gap-14 lg:grid-cols-2">
      <section data-name="Today"><h2 class="font-display text-[44px]">Today</h2>${stroke}<ul class="mt-4 grid gap-3"><li>Roast squash &amp; sage soup, sourdough — 7.50</li><li>Cheese &amp; chutney toastie — 6.00</li><li>Lentil salad, feta, mint — 8.00</li><li class="text-pink">★ Kids' plate, anything small — 4.00</li></ul></section>
      <section data-name="Cake"><h2 class="font-display text-[44px]">Cake</h2>${stroke}<ul class="mt-4 grid gap-3"><li>Lemon drizzle — 3.20</li><li>Carrot &amp; walnut — 3.50</li><li>Brown butter brownie — 3.00</li></ul><p class="mt-6 rotate-2 text-brand">→ ask about the gluten-free one!</p></section>
      <section data-name="Coffee" class="lg:col-span-2"><h2 class="font-display text-[44px]">Coffee</h2>${stroke}<p class="mt-4">Espresso 2.20 · Flat white 3.20 · Filter, all you like, 2.80 · oat or whole milk, no charge</p>
        <svg viewBox="0 0 120 100" class="mt-6 h-24 w-28" role="img" aria-label="A chalk drawing of a steaming cup"><g class="fill-none stroke-ink" stroke-width="3" stroke-linecap="round"><path d="M20 45 H90 V70 C90 85 75 92 55 92 C35 92 20 85 20 70 Z"/><path d="M90 52 C108 52 108 72 90 72"/><path d="M40 35 C 35 25 48 20 42 8 M60 35 C 55 25 68 20 62 8"/></g></svg>
      </section>
    </div>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
