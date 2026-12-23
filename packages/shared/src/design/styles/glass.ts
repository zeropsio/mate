import type { DesignStyleBody } from "../styles.ts";

const theme = `@import url("https://fonts.googleapis.com/css2?family=Manrope:wght@300;500;700&display=swap");
@theme {
  --color-*: initial;
  --color-paper: oklch(0.15 0.03 280);
  --color-surface: oklch(1 0 0 / 0.08);
  --color-ink: oklch(0.97 0.01 280);
  --color-muted: oklch(0.78 0.03 280);
  --color-line: oklch(1 0 0 / 0.16);
  --color-brand: oklch(0.82 0.13 190);
  --color-brand-ink: oklch(0.15 0.03 280);
  --color-orb-a: oklch(0.6 0.22 330);
  --color-orb-b: oklch(0.62 0.18 260);
  --color-orb-c: oklch(0.75 0.15 190);
  --font-display: "Manrope", system-ui, sans-serif;
  --font-body: "Manrope", system-ui, sans-serif;
}
@custom-variant dark (&:where([data-theme="light"], [data-theme="light"] *));
[data-theme="light"] {
  --color-paper: oklch(0.95 0.02 280);
  --color-surface: oklch(1 0 0 / 0.5);
  --color-ink: oklch(0.22 0.04 280);
  --color-muted: oklch(0.45 0.04 280);
  --color-line: oklch(1 0 0 / 0.7);
  --color-brand: oklch(0.5 0.14 200);
  --color-brand-ink: oklch(0.98 0.01 280);
}
`;

const guidance = `Do
- Night-first glass: three large blurred orbs of colour (blur 80 px) float behind the page; everything in front is frosted glass.
- Glass panels: surface tint, background blur 24 px with saturation, a 1 px light edge, a top highlight (inset 0 1px 0 white at 25 %), corners 20 px.
- Type light and airy, large numbers in 300; one cyan for actions.
- Panels overlap the orbs so the blur has something to show; never glass on plain black.
- A shader ground may stand in for the orbs: data-shader with Bokeh or Glow mesh.
Never
- Opaque cards, hard shadows, or text on glass below 14 px.`;

const glass =
  "rounded-[20px] border border-line bg-surface shadow-[inset_0_1px_0_0_oklch(1_0_0/0.25)] backdrop-blur-[24px] [backdrop-filter:blur(24px)_saturate(1.6)]";

const sample = `<!doctype html>
<title>Halo — your home, at a glance</title>
<meta name="viewport" content="width=1440" />
<body class="relative overflow-hidden bg-paper font-body font-light text-ink">
  <div aria-hidden="true"><i class="absolute top-[-10%] left-[5%] size-[520px] rounded-full bg-orb-a blur-[80px]"></i><i class="absolute top-[20%] right-[0%] size-[600px] rounded-full bg-orb-b blur-[80px]"></i><i class="absolute bottom-[-15%] left-[35%] size-[480px] rounded-full bg-orb-c opacity-70 blur-[80px]"></i></div>
  <main class="relative grid gap-6 p-6 lg:grid-cols-12 lg:p-16">
    <header data-name="Greeting" class="lg:col-span-12"><p class="text-[15px] text-muted">Sunday · 21:40</p><h1 class="text-[48px] font-light tracking-[-0.02em] lg:text-[72px]">Good evening, Sam</h1></header>
    <section data-name="Climate" class="${glass} p-8 lg:col-span-5"><p class="text-[14px] text-muted">Living room</p><p class="mt-2 text-[96px] leading-none font-light">21.5°</p><p class="mt-3 text-muted">Heating to 22° until 23:00</p><div class="mt-6 flex gap-3"><a class="rounded-full bg-brand px-5 py-2.5 text-[14px] font-medium text-brand-ink">Warmer</a><a class="rounded-full border border-line px-5 py-2.5 text-[14px]">Cooler</a></div></section>
    <section data-name="Lights" class="${glass} p-8 lg:col-span-4"><p class="text-[14px] text-muted">Lights</p><ul class="mt-4 grid gap-4 text-[17px]"><li class="flex justify-between"><span>Kitchen</span><span class="text-brand">on · 60 %</span></li><li class="flex justify-between"><span>Hall</span><span class="text-muted">off</span></li><li class="flex justify-between"><span>Bedroom</span><span class="text-brand">on · 15 %</span></li></ul></section>
    <section data-name="Energy" class="${glass} p-8 lg:col-span-3"><p class="text-[14px] text-muted">Today</p><p class="mt-2 text-[48px] leading-none font-light">8.4 <span class="text-[18px] text-muted">kWh</span></p><p class="mt-3 text-[15px] text-muted">12 % less than last Sunday</p></section>
  </main>
</body>
`;

export default { theme, guidance, sample } satisfies DesignStyleBody;
