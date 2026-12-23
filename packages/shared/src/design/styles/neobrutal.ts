import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Public+Sans:wght@400;600&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.97 0.03 95);
  --color-surface: oklch(1 0 0);
  --color-ink: oklch(0.13 0 0);
  --color-muted: oklch(0.38 0 0);
  --color-line: oklch(0.13 0 0);
  --color-brand: oklch(0.72 0.17 160);
  --color-brand-ink: oklch(0.13 0 0);
  --color-pink: oklch(0.8 0.14 350);
  --color-yellow: oklch(0.9 0.16 100);
  --color-blue: oklch(0.78 0.11 250);
  --color-coal: oklch(0.13 0 0);
  --color-chalk: oklch(1 0 0);
  --font-display: "Space Grotesk", system-ui, sans-serif;
  --font-body: "Public Sans", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));
[data-theme="dark"] {
  --color-paper: oklch(0.2 0.01 95);
  --color-surface: oklch(0.26 0.01 95);
  --color-ink: oklch(0.97 0.01 95);
  --color-muted: oklch(0.78 0 0);
  --color-line: oklch(0.97 0.01 95);
}
`;

const guidance = `Do
- Neo-brutal product UI: flat bright fills, 2 px black outlines on everything, hard offset shadows (4 px, black, no blur).
- Buttons move into their shadow when pressed (translate 4 px, shadow gone).
- Corners 10 px, never pill-shaped except tags; one fill colour per card from four, with coal type on it in both themes.
- Headlines bold grotesk, tight; body 16 px plain sans.
- Data as chunky bars with outlines; numbers big.
Never
- Gradients, blur, grey shadows, thin lines or subtle hover states.`;

const box = "rounded-[10px] border-2 border-line shadow-[4px_4px_0_0_var(--color-line)]";

const sample = `<!doctype html>
<title>Jarful — save for the things you want</title>
<meta name="viewport" content="width=1440" />
<body class="bg-paper font-body text-ink">
  <header data-name="Header" class="flex items-center justify-between px-6 py-6 lg:px-16"><p class="font-display text-[26px] font-bold">jarful</p><a class="${box} bg-surface px-5 py-2 font-display font-bold">Log in</a></header>
  <section data-name="Hero" class="px-6 py-10 lg:px-16"><h1 class="max-w-4xl font-display text-[56px] leading-[1] font-bold tracking-[-0.02em] lg:text-[88px]">Save for things, <span class="${box} inline-block -rotate-1 bg-yellow px-3 text-coal">not someday</span></h1></section>
  <section data-name="Goals" class="grid gap-6 px-6 pb-20 lg:grid-cols-3 lg:px-16">
    ${[
      ["Bike", "€640", "€420", 66, "bg-brand"],
      ["Tokyo in April", "€2,400", "€950", 40, "bg-pink"],
      ["New laptop", "€1,300", "€1,240", 95, "bg-blue"],
    ]
      .map(
        ([name, goal, saved, pct, tone]) =>
          `<article class="${box} ${tone} p-6 text-coal"><div class="flex items-start justify-between"><h2 class="font-display text-[26px] font-bold">${name}</h2><span class="rounded-full border-2 border-coal bg-chalk px-3 text-[13px] font-semibold">${pct}%</span></div><p class="mt-6 font-display text-[44px] leading-none font-bold">${saved}</p><p class="text-[15px]">of ${goal}</p><div class="mt-5 h-6 rounded-[6px] border-2 border-coal bg-chalk"><div class="h-full rounded-[4px] border-r-2 border-coal bg-coal" style="width:${pct}%"></div></div><button class="${box} mt-6 bg-chalk px-5 py-2.5 font-display font-bold active:translate-x-1 active:translate-y-1 active:shadow-none">Add money</button></article>`,
      )
      .join("\n    ")}
  </section>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
