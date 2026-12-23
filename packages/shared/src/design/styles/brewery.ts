import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Rye&family=Crimson+Pro:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.2 0.015 60);
  --color-surface: oklch(0.25 0.02 60);
  --color-ink: oklch(0.92 0.04 85);
  --color-muted: oklch(0.72 0.04 80);
  --color-line: oklch(0.7 0.1 65);
  --color-brand: oklch(0.7 0.12 60);
  --color-brand-ink: oklch(0.2 0.015 60);
  --color-hop: oklch(0.66 0.1 130);
  --font-display: "Alfa Slab One", Georgia, serif;
  --font-body: "Crimson Pro", Georgia, serif;
  --font-badge: "Rye", Georgia, serif;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.93 0.035 85);
  --color-surface: oklch(0.89 0.04 80);
  --color-ink: oklch(0.24 0.02 60);
  --color-muted: oklch(0.45 0.03 60);
  --color-line: oklch(0.5 0.1 60);
  --color-brand: oklch(0.48 0.12 55);
  --color-brand-ink: oklch(0.95 0.03 85);
  --color-hop: oklch(0.47 0.1 130);
}
`;

const guidance = `Do
- Night-first, like a taproom: dark wood brown, copper and cream; the light theme is the paper label.
- Every beer is a badge: a circle or a shield with a double copper rule, the name in the western display face around a centre mark, the style and strength in small caps.
- Big slab headlines; body in the warm serif at 19 px.
- Strength, bitterness and colour as three short rows of filled and empty squares.
- Hops and wheat drawn as simple line marks in the hop green.
- Working pages: fields are cream boxes with a copper double rule and small-caps labels; tables are the tap list, name in the slab, style and strength in small caps, price right; a page heading stays under 56 px.
Never
- Photos of pints, gradients, gloss, or a second bright colour.`;

const badge = (name: string, style: string, abv: string, mark: string) =>
  `<article class="flex flex-col items-center gap-5 text-center"><div class="grid size-56 place-items-center rounded-full border-[6px] border-double border-line bg-surface"><div class="grid size-44 place-items-center rounded-full border border-line"><div><p class="font-badge text-[13px] tracking-[0.15em] text-brand uppercase">Copperworks</p><p class="mt-1 text-[34px] text-hop">${mark}</p><p class="font-display text-[24px] leading-none">${name}</p></div></div></div><p class="text-[14px] tracking-[0.2em] text-muted uppercase">${style} · ${abv}</p></article>`;
const scale = (label: string, filled: number) =>
  `<div class="flex items-center gap-4"><span class="w-28 text-[15px] tracking-[0.15em] text-muted uppercase">${label}</span><span class="flex gap-1">${Array.from({ length: 5 }, (_, i) => `<i class="size-3.5 ${i < filled ? "bg-brand" : "border border-line"}"></i>`).join("")}</span></div>`;

const sample = `<!doctype html>
<title>Copperworks Brewing — on tap</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-[19px] text-ink">
  <header data-name="Header" class="border-b-4 border-double border-line px-6 py-8 text-center lg:px-16"><p class="font-badge text-[14px] tracking-[0.3em] text-brand uppercase">Est. 2014 · Tannery Yard</p><h1 class="mt-2 font-display text-[56px] leading-none lg:text-[88px]">On tap this week</h1></header>
  <section data-name="Beers" class="grid gap-14 px-6 py-16 sm:grid-cols-2 lg:grid-cols-4 lg:px-16">
    ${badge("Tannery Pale", "Pale ale", "4.6 %", "❦")}${badge("Night Shift", "Oatmeal stout", "5.8 %", "☾")}${badge("Rope Swing", "Wheat beer", "4.2 %", "✷")}${badge("Iron Lung", "Double IPA", "8.1 %", "✠")}
  </section>
  <section data-name="Night Shift" class="mx-6 mb-20 grid gap-10 border-t border-line pt-12 lg:mx-16 lg:grid-cols-2">
    <div><h2 class="font-display text-[40px]">Night Shift</h2><p class="mt-3 max-w-[38ch] text-muted">Brewed for the bakers across the yard who drink it at seven in the morning: oats, roast barley and a cup of their coffee.</p></div>
    <div class="grid content-start gap-3">${scale("Strength", 3)}${scale("Bitterness", 2)}${scale("Colour", 5)}<p class="mt-3 text-[15px] text-muted">£5.20 a pint · £3.10 a half · cans to take away</p></div>
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
