import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@500;800&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.93 0.2 115);
  --color-surface: oklch(0.88 0.2 115);
  --color-ink: oklch(0.15 0 0);
  --color-muted: oklch(0.32 0.02 115);
  --color-line: oklch(0.15 0 0);
  --color-brand: oklch(0.15 0 0);
  --color-brand-ink: oklch(0.93 0.2 115);
  --font-display: "Anton", Impact, sans-serif;
  --font-body: "Inter", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.15 0 0);
  --color-surface: oklch(0.2 0 0);
  --color-ink: oklch(0.93 0.2 115);
  --color-muted: oklch(0.75 0.12 115);
  --color-line: oklch(0.93 0.2 115);
  --color-brand: oklch(0.93 0.2 115);
  --color-brand-ink: oklch(0.15 0 0);
}
`;

const guidance = `Do
- Type is the image: words so large they run off the page edge (overflow hidden), stacked, set in the condensed face at 160 to 320 px, line height 0.82.
- Two colours only: acid yellow and black; the dark theme swaps them.
- One small block of facts (when, where, price) in the sans, 14 to 16 px, bold labels.
- A word may be outlined (text-stroke) to vary the stack; never a third weight.
- Sections are full-width bands that alternate ground and ink.
Never
- Pictures, icons, cards, rounded corners or centred small text.`;

const sample = `<!doctype html>
<title>LOUD — a festival of protest songs</title>
<meta name="viewport" content="width=1440" />
<body class="overflow-hidden bg-paper font-body text-ink">
  <section data-name="Poster" class="relative px-4 pt-6 lg:px-8">
    <div class="flex justify-between text-[14px] font-extrabold uppercase"><span>Volkshaus · Zürich</span><span>12–14 May 2028</span></div>
    <h1 class="-ml-2 font-display text-[150px] leading-[0.86] uppercase lg:text-[300px]">Sing it<br /><span class="text-transparent [-webkit-text-stroke:3px_var(--color-ink)]">loud</span>er.</h1>
  </section>
  <section data-name="Facts" class="grid gap-8 bg-ink px-4 py-10 text-paper lg:grid-cols-4 lg:px-8">
    <p><b class="block text-[13px] uppercase">What</b>Three nights of protest songs, from the 1930s to last week</p>
    <p><b class="block text-[13px] uppercase">Who</b>22 choirs, 9 bands, one brass section of 60</p>
    <p><b class="block text-[13px] uppercase">Price</b>CHF 25 a night · pay what you can on Sunday</p>
    <a class="self-start bg-paper px-6 py-3 text-[16px] font-extrabold text-ink uppercase lg:justify-self-end">Get tickets</a>
  </section>
  <section data-name="Lineup" class="px-4 py-10 lg:px-8"><p class="font-display text-[56px] leading-[0.95] uppercase lg:text-[96px]">Chor der Werktätigen · Brass for Bread · Las Hijas · The Picket Line · Ruth Okafor · Kinderchor Wipkingen</p></section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
